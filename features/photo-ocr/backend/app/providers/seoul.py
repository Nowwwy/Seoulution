"""Seoul public data, used to spend fewer ODsay calls.

- SubwayIndex: neighbouring stations from a saved copy of the Seoul station lists
  (data/seoul_subway.json, built by tools/build_subway_data.py). No network call at runtime.
- SeoulBus: bus route shape for the off-route check, from the data.go.kr Seoul bus route service.

Both fail closed: when the saved data does not clearly cover a station, the caller falls back to ODsay or
holds the decision. The data is never used to guess.
"""
from __future__ import annotations

import json
import math
import re
import time
from pathlib import Path
from typing import Any, Callable

from ..guard import valid_point

DATA_FILE = Path(__file__).resolve().parents[2] / 'data' / 'seoul_subway.json'

# Lines whose station codes run in travel order (one number per station). Other lines use ODsay.
ORDERED_LINES = {'2호선', '3호선', '4호선', '5호선', '6호선', '7호선', '8호선', '9호선'}
# Stations where numeric order does not describe the track: loop ends, the Gangdong fork and the Eungam loop.
IRREGULAR = {('2호선', '201'), ('2호선', '243'), ('5호선', '548'), *(('6호선', str(c)) for c in range(610, 616))}
LANG_FIELD = {'ko': 'name', 'en': 'en', 'ja': 'ja', 'zh': 'zh'}


def line_label(value: Any) -> str:
    s = re.sub(r'^(?:수도권|서울)\s*', '', (value if isinstance(value, str) else '').strip())
    return re.sub(r'^0+(\d)', r'\1', s)


def bare(name: Any) -> str:
    return re.sub(r'\(.*?\)|\s+|역$', '', name if isinstance(name, str) else '')


class SubwayIndex:
    def __init__(self, path: Path = DATA_FILE):
        stations = json.loads(path.read_text(encoding='utf-8'))['stations'] if path.exists() else []
        self.by_name = {(s['line'], bare(s['name'])): s for s in stations}
        self.by_code = {(s['line'], s['code']): s for s in stations}

    def __bool__(self) -> bool:
        return bool(self.by_code)

    def _entry(self, station: dict, lang: str, ident: int | None) -> dict:
        location = {'lat': station['lat'], 'lon': station['lon']} if station.get('lat') is not None else None
        return {'id': ident, 'name': station.get(LANG_FIELD.get(lang, 'name')) or station['name'],
                'nameKo': station['name'], 'nameEn': station.get('en') or '', 'location': location}

    def sides(self, step: dict, lang: str) -> list[list[dict]] | dict | None:
        """[[forward], [opposite]], {'reason': ...} to hold, or None when this data does not cover the station."""
        lines = [line_label(l) for l in [*(step.get('linesKo') or []), *(step.get('lines') or [])]]
        line = next((l for l in lines if l in ORDERED_LINES), None)
        station = line and self.by_name.get((line, bare(step.get('fromKo') or step.get('from'))))
        if not station or not station['code'].isdigit():
            return None
        code = station['code']
        if (line, code) in IRREGULAR or any(l == line and c.startswith(code + '-') for l, c in self.by_code):
            return {'reason': 'branch'}
        before = self.by_code.get((line, str(int(code) - 1)))
        after = self.by_code.get((line, str(int(code) + 1)))
        if not before or not after:
            return {'reason': 'noData'}
        target = bare(step.get('nextKo') or step.get('next'))
        if bare(after['name']) == target:
            forward, opposite = after, before
        elif bare(before['name']) == target:
            forward, opposite = before, after
        else:
            # The saved list and the planned route disagree: hold instead of guessing.
            return {'reason': 'noData'}
        if opposite.get('lat') is None or not valid_point(opposite):
            return None
        return [[self._entry(forward, lang, step.get('nextId'))], [self._entry(opposite, lang, None)]]


def _meters(a: list[float], b: list[float]) -> float:
    rad = math.pi / 180
    x = (b[1] - a[1]) * rad * math.cos((a[0] + b[0]) / 2 * rad)
    return math.hypot(x, (b[0] - a[0]) * rad) * 6_371_000


class SeoulBus:
    """data.go.kr 서울특별시 노선정보조회. The service is HTTP only, as published."""
    URL = 'http://ws.bus.go.kr/api/rest/busRouteInfo/getRoutePath'

    def __init__(self, key: str | None, query: Callable):
        self.key = key
        self.query = query
        self.cache: dict[str, tuple[float, list]] = {}

    async def route_path(self, route_id: str) -> list[list[float]]:
        hit = self.cache.get(route_id)
        if hit and hit[0] > time.monotonic():
            return hit[1]
        try:
            data = await self.query(self.URL, None, {'serviceKey': self.key, 'busRouteId': route_id, 'resultType': 'json'}, {}, 'seoulbus')
        except Exception:  # noqa: BLE001 - e.g. HTTP blocked on the venue network: the caller falls back to ODsay
            return []
        header = (data or {}).get('msgHeader') or {}
        items = ((data or {}).get('msgBody') or {}).get('itemList')
        if str(header.get('headerCd')) != '0' or not isinstance(items, list):
            return []
        points = []
        for item in items:
            try:
                p = [float(item['gpsY']), float(item['gpsX'])]
            except (KeyError, TypeError, ValueError):
                return []
            if not valid_point({'lat': p[0], 'lon': p[1]}):
                return []
            points.append(p)
        self.cache[route_id] = (time.monotonic() + 24 * 3600, points)
        return points

    async def stop_direction(self, step: dict) -> dict | None:
        """Confirm a service from two independent fields on the official stop response."""
        route = step.get('routeId')
        expected = step.get('nextKo')
        lines = step.get('lines') or []
        if not self.key or not route or len(lines) != 1 or not expected:
            return None
        try:
            # The city API spells this operation "getStaionByRoute".
            data = await self.query('http://ws.bus.go.kr/api/rest/busRouteInfo/getStaionByRoute', None,
                                    {'serviceKey': self.key, 'busRouteId': route, 'resultType': 'json'}, {}, 'seoulbus')
        except Exception:
            return None
        if not isinstance(data, dict) or str((data.get('msgHeader') or {}).get('headerCd')) != '0':
            return None
        rows = (data.get('msgBody') or {}).get('itemList')
        if not isinstance(rows, list):
            return None
        stops = {}
        for row in rows:
            if not isinstance(row, dict) or str(row.get('busRouteId')) != route:
                return None
            sequence = str(row.get('seq', ''))
            if not sequence.isdigit() or int(sequence) in stops:
                return None
            stops[int(sequence)] = row
        starts = [n for n, stop in stops.items() if stop.get('stationNo') == step.get('stopCode')]
        if len(starts) != 1:
            return None
        following = stops.get(starts[0] + 1, {}).get('stationNm')
        if not following or ''.join(following.split()) != ''.join(expected.split()):
            return None
        return {'line': lines[0], 'nextKo': expected, 'source': 'routeStopOrder'}

    async def section(self, route_id: str, start: dict, end: dict) -> list[list[float]]:
        """Route shape between the boarding and alighting stops, or [] when they cannot be placed on it."""
        if not self.key or not route_id or not valid_point(start) or not valid_point(end):
            return []
        points = await self.route_path(route_id)
        if len(points) < 2:
            return []
        a, b = [start['lat'], start['lon']], [end['lat'], end['lon']]
        # Out-and-back routes pass both stops twice (once per side of the road). Take the shortest stretch
        # that leaves near the boarding stop and later reaches near the alighting stop.
        near_a = [k for k, p in enumerate(points) if _meters(p, a) <= 120]
        near_b = [k for k, p in enumerate(points) if _meters(p, b) <= 120]
        best = None
        for i in near_a:
            j = next((k for k in near_b if k > i), None)
            if j is not None and (best is None or j - i < best[1] - best[0]):
                best = (i, j)
        if not best or best[1] - best[0] > 5000:
            return []
        return points[best[0]:best[1] + 1]


class SubwayLive:
    """Seoul real-time subway arrivals (data.seoul.go.kr). Used only to add the train destination and arrival
    time to platform guidance; direction itself is still decided from stop order. HTTP only, as published."""
    URL = 'http://swopenapi.seoul.go.kr/api/subway/{key}/json/realtimeStationArrival/0/20/{station}'

    def __init__(self, key: str | None, query: Callable, index: SubwayIndex):
        self.key = key
        self.query = query
        self.index = index
        self.cache: dict[str, tuple[float, list]] = {}

    async def _station(self, name: str) -> list[dict]:
        hit = self.cache.get(name)
        if hit and hit[0] > time.monotonic():
            return hit[1]
        from urllib.parse import quote
        try:
            data = await self.query(self.URL.format(key=quote(self.key, safe=''), station=quote(name, safe='')), None, {}, {}, 'subwaylive')
        except Exception:  # noqa: BLE001 - live data is optional; failure only hides the extra line
            return []
        rows = data.get('realtimeArrivalList') if isinstance(data, dict) else None
        rows = rows if isinstance(rows, list) else []
        self.cache[name] = (time.monotonic() + 20, rows)
        return rows

    async def toward(self, step: dict) -> list[dict]:
        """Trains arriving at the boarding station that head to the planned next station (max 2)."""
        if not self.key or not self.index or step.get('type') != 'subway':
            return []
        lines = [line_label(l) for l in [*(step.get('linesKo') or []), *(step.get('lines') or [])]]
        line = next((l for l in lines if l in ORDERED_LINES), None)
        here = line and self.index.by_name.get((line, bare(step.get('fromKo'))))
        ahead = line and self.index.by_name.get((line, bare(step.get('nextKo'))))
        if not here or not ahead or not ahead['code'].isdigit():
            return []
        subway_id = str(1000 + int(line.removesuffix('호선')))
        trains = []
        for row in await self._station(here['name']):
            if not isinstance(row, dict) or str(row.get('subwayId')) != subway_id or bare(row.get('statnNm')) != bare(here['name']):
                continue
            following = str(row.get('statnTid') or '')
            if not following.isdigit() or int(following[-4:]) != int(ahead['code']):
                continue
            destination = re.sub(r'\s+', ' ', str(row.get('bstatnNm') or '')).strip()[:20]
            message = re.sub(r'\s+', ' ', str(row.get('arvlMsg2') or '')).strip()[:30]
            if destination:
                trains.append({'destination': destination, 'message': message, 'toward': ahead['name']})
            if len(trains) == 2:
                break
        return trains
