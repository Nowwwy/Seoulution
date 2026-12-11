"""Read-only station lexicon and adjacency for interpreting photos. No route search."""
import gzip
import json
import re
import unicodedata
from collections import defaultdict
from functools import lru_cache
from pathlib import Path

from ..agents.sign_reader import line_matches


def term(value):
    value = ''.join(unicodedata.normalize('NFKC', value or '').casefold().split())
    return re.sub(r'(?:station|[역駅站])$', '', value) or value


class RailIndex:
    def __init__(self):
        path = Path(__file__).resolve().parents[1] / 'assets' / 'rail-stations.json.gz'
        with gzip.open(path, 'rt', encoding='utf-8') as stream:
            data = json.load(stream)
        self.stops = data['stops']
        self.neighbours = {(sid.split('/')[0], sid): set(ids) for sid, ids in data['neighbours'].items()}
        self.rail_by_name = defaultdict(list)
        self.rail_code_ids = defaultdict(list)
        self.terms = {}
        spellings = defaultdict(set)
        for sid, (name, _, _, _, translations) in self.stops.items():
            self.rail_by_name[term(name)].append(sid)
            self.rail_code_ids[sid.split('/')[1]].append(sid)
            aliases = {term(label) for label in [name, *translations] if label}
            # OCR can join the Korean name to its translation on the same display row.
            # Only register complete pairs which the station dataset assigns to the same stop.
            korean = term(name)
            for label in translations:
                translated = term(label)
                if translated and translated != korean:
                    for variant in {translated, re.sub("[-']", "", translated)}:
                        aliases.update((korean + variant, variant + korean))
            self.terms[sid] = aliases
            for alias in aliases:
                spellings[alias].add(name)
                if re.fullmatch(r"[a-z0-9()'-]+", alias):
                    spellings[re.sub("[-']", '', alias)].add(name)
        self.rail_names = {word: next(iter(names)) for word, names in spellings.items() if len(names) == 1}

    def name(self, sid, lang='ko'):
        row = self.stops[sid]
        index = {'en': 0, 'ja': 1, 'zh': 2}.get(lang)
        if index is not None and index < len(row[4]):
            return row[4][index] or row[0]
        return row[0]

    def point(self, sid):
        _, lat, lon, _, _ = self.stops[sid]
        return {'lat': lat, 'lon': lon}

    def station_id(self, name, line):
        normalized = term(self.rail_names.get(term(name), name))
        ids = [s for s in self.rail_by_name.get(normalized, ()) if line_matches(line, s.partition('/')[0])]
        return ids[0] if len(ids) == 1 else None

    def sides(self, step, lang):
        board = step.get('startId')
        if board not in self.stops:
            return {'reason': 'noData'}
        adjacent = self.neighbours.get((board.partition('/')[0], board), set())
        if len(adjacent) != 2:
            return {'reason': 'branch'}
        return [[{'id': sid, 'name': self.name(sid, lang), 'nameKo': self.name(sid),
                  'location': self.point(sid)}] for sid in sorted(adjacent)]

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


@lru_cache(maxsize=1)
def station_index():
    return RailIndex()
