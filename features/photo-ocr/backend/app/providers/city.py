"""Directed public-transit paths from Seoul's published stop sequences (no API key)."""

from __future__ import annotations

import gzip
import heapq
import json
import math
import re
import unicodedata
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from itertools import groupby
from pathlib import Path

from ..agents.sign_reader import line_matches, name_parts
from ..guard import code
from .odsay import normalize_paths

CITY_FILE = Path(__file__).resolve().parents[2] / "data/city-transit.json.gz"
LANG = {"en": 0, "ja": 1, "zh": 2}
ALIASES = {
    "홍대입구": ["홍대", "Hongdae", "Hongik University", "ホンデ", "弘大"],
    "건대입구": ["건대", "Kondae"],
    "디지털미디어시티": ["DMC"],
    "동대문역사문화공원": ["DDP역"],
}
CELL = 400


def term(value):
    text = "".join(unicodedata.normalize("NFKC", value or "").casefold().split())
    return re.sub(r"(?:station|[역駅站])$", "", text) or text


def xy(point):
    return point["lat"] * 111195, point["lon"] * 88170


class CityTransit:
    def __init__(self, path=CITY_FILE, clock=None):
        self.clock = clock or (
            lambda: datetime.now(timezone(timedelta(hours=9))).strftime("%H:%M")
        )
        with gzip.open(path, "rt", encoding="utf8") as f:
            data = json.load(f)
        self.version = data["version"]
        self.hours = data["hours"]
        self.stops = data["stops"]
        self.patterns = data["patterns"]
        self.board = defaultdict(list)
        self.grid = defaultdict(list)
        self.labels = defaultdict(set)
        self.neighbours = defaultdict(set)
        for p, (mode, line, label, seq) in enumerate(self.patterns):
            for i, s in enumerate(seq):
                self.labels[s].add(label)
                if i + 1 < len(seq):
                    self.board[s].append((p, i))
                    self.neighbours[line, s].add(seq[i + 1])
        self.ars_ids = defaultdict(list)
        self.coords = {}
        self.terms = {}
        self.edge_cost = []
        for mode, _, _, seq in self.patterns:
            coords = [xy(self.point(s)) for s in seq]
            self.edge_cost.append(
                [
                    0.45 + math.dist(a, b) / (275 if mode == "bus" else 540)
                    for a, b in zip(coords, coords[1:])
                ]
            )
        for s, (name, lat, lon, ars, names) in self.stops.items():
            y, x = xy({"lat": lat, "lon": lon})
            self.grid[math.floor(y / CELL), math.floor(x / CELL)].append(s)
            self.coords[s] = (y, x)
            if ars and s.startswith("b"):
                self.ars_ids[ars].append(s)
            aliases = [name, ars, *names]
            if not s.startswith("b"):
                aliases.extend(ALIASES.get(name, []))
            self.terms[s] = {term(a) for a in aliases if a}
        self.rail_names = {alias: self.name(s) for s, names in self.terms.items()
                           if not s.startswith("b") for alias in names}
        spellings = defaultdict(set)
        for alias, station in self.rail_names.items():
            if re.fullmatch(r"[a-z0-9()'-]+", alias):
                spellings[re.sub(r"[-']", "", alias)].add(station)
        for alias, stations in spellings.items():
            if len(stations) == 1:
                self.rail_names.setdefault(alias, next(iter(stations)))
        self.rail_code_ids = defaultdict(list)
        self.rail_by_name = defaultdict(list)
        for s in self.stops:
            if not s.startswith("b") and "/" in s:
                self.rail_by_name[term(self.name(s))].append(s)
                self.rail_code_ids[s.partition("/")[2]].append(s)
        self.ids = {s: i + 1 for i, s in enumerate(self.stops)}

    def point(self, s):
        row = self.stops[s]
        return {"lat": row[1], "lon": row[2]}

    def name(self, s, lang="ko"):
        name, _, _, _, names = self.stops[s]
        return (names[LANG[lang]] or name) if lang in LANG and len(names) == 3 else name

    def search(self, query):
        key = term(query)
        if not key:
            return [], False
        ranked = []
        for s, names in self.terms.items():
            exact = key in names
            if exact or any(key in n for n in names):
                name = self.name(s)
                ranked.append(((not exact, s.startswith("b"), len(name), name, s), s))
        answers = []
        for _, s in sorted(ranked):
            name, _, _, ars, _ = self.stops[s]
            rail = not s.startswith("b")
            display = name + "역" if rail and not name.endswith("역") else name
            point = self.point(s)
            if rail and any(
                a["name"] == display and math.dist(xy(a), xy(point)) < 240
                for a in answers
            ):
                continue
            labels = sorted(self.labels[s])
            address = " · ".join(labels[:6]) + (" · " + ars if ars else "")
            answers.append({"name": display, "address": address, **point})
            if len(answers) == 8:
                break
        return answers, any(not score[0] for score, _ in ranked)

    def sign_station_names(self, lines):
        """Return official station names visible as complete words, including spaced bilingual boards."""
        found = set()
        for line in lines[:40]:
            # Printed station codes and adjacent scripts often share an OCR line.
            chunks = re.findall(r"[가-힣]+(?:[ \t]+[가-힣]+)*|[A-Za-z]+(?:[ .'-]+[A-Za-z]+)*|[\u3400-\u9fffぁ-ヿ]+", line[:200])
            for chunk in chunks:
                words = chunk.split()
                # A place mentioned inside an advertisement is not a station label.
                # Accept a complete name, or a row made entirely of station names.
                labels = {len(words): set()}
                for i in reversed(range(len(words))):
                    for j in range(len(words), i, -1):
                        if j not in labels:continue
                        name = self.rail_names.get(term(' '.join(words[i:j])))
                        if name:
                            labels[i] = {name} | labels[j]
                            break
                found.update(labels.get(0, ()))
        return sorted(found)

    def nearby(self, y, x, radius):
        hits = []
        for a in range(
            math.floor((y - radius) / CELL), math.floor((y + radius) / CELL) + 1
        ):
            for b in range(
                math.floor((x - radius) / CELL), math.floor((x + radius) / CELL) + 1
            ):
                for s in self.grid.get((a, b), []):
                    gap = math.dist((y, x), self.coords[s])
                    if gap <= radius:
                        hits.append((gap, s))
        return sorted(hits)

    @lru_cache(maxsize=18000)
    def transfers(self, s):
        return self.nearby(*self.coords[s], 220)

    def access(self, point, modes):
        near = self.nearby(*xy(point), 1500)
        # Include each mode independently; dense city-centre bus stops must not hide a subway entrance.
        out = []
        for mode in modes:
            hits = [(d, s) for d, s in near if s.startswith("b") == (mode == "bus")]
            if hits:
                out.extend(
                    (d, s) for d, s in hits[:12] if d <= max(hits[0][0] + 280, 600)
                )
        return out

    def active_patterns(self, clock):
        active = set()
        for p, (mode, _, name, _) in enumerate(self.patterns):
            windows = self.hours.get(name, [])
            if mode == "subway" or (
                not windows and not re.search(r"^N|출근|퇴근|새벽|심야", name)
            ):
                active.add(p)
            elif any(
                (a <= clock <= b if a <= b else clock >= a or clock <= b)
                for a, b in windows
            ):
                active.add(p)
        return active

    def path(self, origin, destination, modes, lang, active):
        starts = self.access(origin, modes)
        ends = {s: d for d, s in self.access(destination, modes)}
        if not starts or not ends:
            return None
        heap = []
        best = {}
        parent = {}

        def offer(state, cost, prev):
            if cost < best.get(state, math.inf):
                best[state] = cost
                parent[state] = prev
                heapq.heappush(heap, (cost, state))

        for d, s in starts:
            offer(("ready", s), d / 70, None)
        finish = ("finish",)
        while heap:
            cost, state = heapq.heappop(heap)
            if cost != best[state]:
                continue
            kind = state[0]
            if state == finish:
                break
            if kind == "ready":
                for p, i in self.board[state[1]]:
                    mode = self.patterns[p][0]
                    if mode in modes and p in active:
                        offer(
                            ("ride", p, i + 1),
                            cost + (4 if mode == "bus" else 3) + self.edge_cost[p][i],
                            state,
                        )
            elif kind == "ride":
                _, p, i = state
                mode, _, _, seq = self.patterns[p]
                offer(("off", seq[i]), cost, state)
                if i + 1 < len(seq):
                    offer(("ride", p, i + 1), cost + self.edge_cost[p][i], state)
            else:
                s = state[1]
                if s in ends:
                    offer(finish, cost + ends[s] / 70, state)
                for gap, other in self.transfers(s):
                    offer(("ready", other), cost + 1.6 + gap / 70, state)
        if finish not in parent:
            return None
        chain = []
        cur = parent[finish]
        while cur is not None:
            chain.append(cur)
            cur = parent[cur]
        legs = []
        prev_point = origin
        identity = []

        def walk(a, b):
            gap = round(math.dist(xy(a), xy(b)))
            if gap > 25:
                legs.append(
                    {
                        "trafficType": 3,
                        "distance": gap,
                        "sectionTime": math.ceil(gap / 70),
                    }
                )

        for p, items in groupby(
            reversed(chain), key=lambda st: st[1] if st[0] == "ride" else None
        ):
            if p is None:
                continue
            visit = list(items)
            mode, line, label, seq = self.patterns[p]
            stops = seq[visit[0][2] - 1 : visit[-1][2] + 1]
            if len(stops) < 2:
                continue
            start, end = stops[0], stops[-1]
            a, b = self.point(start), self.point(end)
            walk(prev_point, a)
            length = sum(
                math.dist(self.coords[s], self.coords[t])
                for s, t in zip(stops, stops[1:])
            )
            lane = (
                {"busNo": label, "busID": int(line), "busLocalBlID": line}
                if mode == "bus"
                else {"name": label, "nameKor": label}
            )
            stations = [
                {
                    "stationID": self.ids[s],
                    "stationName": self.name(s, lang),
                    "stationNameKor": self.name(s),
                    "stationNameEng": self.name(s, "en"),
                    "x": self.stops[s][2],
                    "y": self.stops[s][1],
                }
                for s in stops
            ]
            legs.append(
                {
                    "trafficType": 2 if mode == "bus" else 1,
                    "lane": [lane],
                    "startID": self.ids[start],
                    "startName": self.name(start, lang),
                    "startNameKor": self.name(start),
                    "endName": self.name(end, lang),
                    "endNameKor": self.name(end),
                    "startArsID": self.stops[start][3],
                    "startX": a["lon"],
                    "startY": a["lat"],
                    "endX": b["lon"],
                    "endY": b["lat"],
                    "sectionTime": max(
                        1,
                        round(
                            0.45 * (len(stops) - 1)
                            + length / (275 if mode == "bus" else 540)
                        ),
                    ),
                    "distance": round(length),
                    "way": self.name(stops[1], lang),
                    "passStopList": {"stations": stations},
                }
            )
            identity.append((p, start, stops[1], end))
            prev_point = b
        if not identity:
            return None
        walk(prev_point, destination)
        plan = normalize_paths(
            [{"info": {"totalTime": math.ceil(best[finish])}, "subPath": legs}]
        )[0]
        plan["source"] = "city"
        plan["mapObject"] = "city:" + ",".join(
            str(p) + "/" + a + "/" + b for p, a, _, b in identity
        )
        for step, (p, start, nxt, end_stop) in zip(
            (s for s in plan["steps"] if s["type"] != "walk"), identity
        ):
            step["nextEn"] = self.name(nxt, "en")
            step["fromEn"] = self.name(start, "en")
            step["cityEnd"] = end_stop
            step["cityBoard"] = start
            step["cityNext"] = nxt
            step["cityLine"] = self.patterns[p][1]
        return plan

    def routes(self, origin, destination, lang):
        if math.dist(xy(origin), xy(destination)) < 20:
            raise code(422, "noRoute")
        active = self.active_patterns(self.clock())
        options = []
        seen = set()
        for modes in [("subway", "bus"), ("subway",), ("bus",)]:
            plan = self.path(origin, destination, modes, lang, active)
            if plan and plan["mapObject"] not in seen:
                options.append(plan)
                seen.add(plan["mapObject"])
        if not options:
            raise code(422, "noRoute")
        return sorted(options, key=lambda o: o["minutes"])

    def sides(self, step, lang):
        adjacent = self.neighbours[step["cityLine"], step["cityBoard"]]
        nxt = step["cityNext"]
        if len(adjacent) != 2 or nxt not in adjacent:
            return {"reason": "branch"}

        def entry(s):
            return {
                "id": self.ids[s],
                "name": self.name(s, lang),
                "nameKo": self.name(s),
                "nameEn": self.name(s, "en"),
                "location": self.point(s),
            }

        return [[entry(nxt)], [entry(next(s for s in adjacent if s != nxt))]]

    def observed_stop(self, ars):
        ids = self.ars_ids.get(ars, [])
        if len(ids) == 1:
            return {**self.point(ids[0]), "name": self.name(ids[0]), "ars": ars}
        return None

    def platform_neighbour(self, step, destination):
        """Resolve a signed destination to the first hop only when every matching pattern agrees."""
        names = name_parts(destination)
        board = step["cityBoard"]
        hops = set()
        for p, pos in self.board[board]:
            mode, line, _, seq = self.patterns[p]
            if mode != "subway" or line != step["cityLine"]:
                continue
            for stop in seq[pos + 1:]:
                if stop == board:
                    break
                if self.terms[stop].intersection(names):
                    hops.add(seq[pos + 1])
                    break
        return self.name(hops.pop(), "ko") if len(hops) == 1 else None

    def onboard_pair(self, step, evidence, lang):
        """Compare a labelled current/next pair to the ordered leg, including opposite bus poles."""
        current, following = name_parts(evidence.get("current")), name_parts(evidence.get("next"))
        if not current or not following or not evidence["clear"] or evidence["unreadable"]:
            return None
        if not any(line_matches(line, evidence.get("line")) for line in step["linesKo"]):
            return None
        line_id = step["cityLine"]
        planned = set()
        real_pairs = set()
        for mode, line, _, sequence in self.patterns:
            if line != line_id or mode != step["type"]:
                continue
            for i, (a, b) in enumerate(zip(sequence, sequence[1:])):
                if a == step["cityBoard"] and b == step["cityNext"] and step.get("cityEnd") in sequence[i + 1:]:
                    end = sequence.index(step["cityEnd"], i + 1)
                    for j in range(i, end):
                        planned.add((sequence[j-1] if j else None, sequence[j], sequence[j+1]))
                if self.terms[a] & current and self.terms[b] & following:
                    real_pairs.add((a, b))
        if len(real_pairs) != 1:
            return None
        a, b = real_pairs.pop()
        if any((a, b) == (board, nxt) for _, board, nxt in planned):
            return {"status": "match", "expected": {"name": self.name(b, lang), "nameKo": self.name(b)}}
        # Opposite bus poles can have different IDs/names. Require two distinct nearby poles in reverse order.
        def near(x, y):
            return bool(y) and math.dist(self.coords[x], self.coords[y]) <= 90
        opposite = [(prev, board) for prev, board, nxt in planned
                    if near(a, board) and near(b, prev) and not near(b, nxt) and not near(b, board)]
        if len(opposite) == 1:
            return {"status": "reverse", "location": {**self.point(b), "name": self.name(b, lang), "nameKo": self.name(b)}}
        return None

    def bus_direction(self, step):
        if self.neighbours[step["cityLine"], step["cityBoard"]] == {step["cityNext"]}:
            return {
                "line": step["linesKo"][0],
                "nextKo": step["nextKo"],
                "source": "routeStopOrder",
            }
        return None
