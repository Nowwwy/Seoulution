"""ODsay transit provider: routes, station neighbours and route geometry, plus the shared HTTP helper."""
from __future__ import annotations

import re
import sys
import time
from typing import Any, Callable

import httpx

from ..guard import Metrics, code, text, valid_point

LANGUAGE_CODES = {'ko': 0, 'en': 1, 'ja': 2, 'zh': 3}


def _list(value: Any) -> list:
    return value if isinstance(value, list) else []


def _num(value: Any) -> float | None:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def point(lat: Any, lon: Any) -> dict | None:
    if lat in (None, '') or lon in (None, ''):
        return None
    a, b = _num(lat), _num(lon)
    return {'lat': a, 'lon': b} if a is not None and b is not None else None


def ars(value: Any) -> str:
    return text('' if value is None else str(value)).replace('-', '')


def _int(value: Any) -> int | None:
    try:
        number = int(float(value))
        return number or None
    except (TypeError, ValueError):
        return None


def create_query(client: httpx.AsyncClient, metrics: Metrics | None) -> Callable:
    """Generic GET helper shared by every provider: timeout, no redirects, failures become 502."""
    async def query(url: str, key: str | None, params: dict, headers: dict | None = None, stage: str = 'provider'):
        async def run():
            try:
                merged = {k: str(v) for k, v in params.items()}
                if key:
                    merged['apiKey'] = key
                response = await client.get(url, params=merged, headers=headers or {}, timeout=8.0, follow_redirects=False)
                if response.status_code != 200:
                    raise code(502, 'provider')
                return response.json()
            except Exception as error:  # noqa: BLE001 - every provider failure is reported the same way
                raise code(502, 'provider') from error
        if metrics:
            async with metrics.time(stage):
                return await run()
        return await run()
    return query


def normalize_paths(paths: Any) -> list[dict]:
    options = []
    for entry in _list(paths):
        segments = _list((entry or {}).get('subPath'))
        steps = []
        broken = False
        for item in segments:
            if not isinstance(item, dict) or item.get('trafficType') not in (1, 2, 3):
                broken = True
                break
            kind = {1: 'subway', 2: 'bus', 3: 'walk'}[item['trafficType']]
            lane = _list(item.get('lane'))
            start_id = _int(item.get('startID'))
            sequence = [s for s in _list((item.get('passStopList') or {}).get('stations')) if s]
            start = next((i for i, s in enumerate(sequence) if _int(s.get('stationID')) == start_id), -1)
            following = sequence[start + 1] if 0 <= start < len(sequence) - 1 else None
            key = 'busNo' if kind == 'bus' else 'name'
            key_ko = 'busNoKor' if kind == 'bus' else 'nameKor'
            steps.append({
                'type': kind, 'minutes': int(_num(item.get('sectionTime')) or 0),
                'meters': round(_num(item.get('distance')) or 0),
                'from': text(item.get('startName')), 'fromKo': text(item.get('startNameKor') or item.get('startName')),
                'to': text(item.get('endName')), 'toKo': text(item.get('endNameKor') or item.get('endName')),
                'lines': [t for t in (text(str(l.get(key) or '')) for l in lane if isinstance(l, dict)) if t],
                'linesKo': [t for t in (text(str(l.get(key_ko) or l.get(key) or '')) for l in lane if isinstance(l, dict)) if t],
                'busId': _int(lane[0].get('busID')) if kind == 'bus' and len(lane) == 1 and isinstance(lane[0], dict) else None,
                'way': text(item.get('way')), 'entry': text(str(item.get('startExitNo') or '')), 'exit': text(str(item.get('endExitNo') or '')),
                'startId': start_id, 'stop': point(item.get('startY'), item.get('startX')), 'stopCode': ars(item.get('startArsID')),
                'end': point(item.get('endY'), item.get('endX')),
                'routeId': text(str(lane[0].get('busLocalBlID') or '')) if kind == 'bus' and len(lane) == 1 and isinstance(lane[0], dict) else '',
                # Stop-by-stop coordinates, used to draw the route without another provider call.
                'path': [[q['lat'], q['lon']] for q in (point(s.get('y'), s.get('x')) for s in sequence[:200]) if q and valid_point(q)],
                'nextId': _int(following.get('stationID')) if following else None,
                'next': text(following.get('stationName')) if following else '',
                'nextKo': text(following.get('stationNameKor') or following.get('stationName')) if following else '',
            })
            if kind in ('subway', 'bus') and start >= 0 and following:
                stops = []
                for station in sequence[start:]:
                    name = text(station.get('stationName'))
                    ko = text(station.get('stationNameKor')) or name
                    if not (ko or name):
                        break
                    stops.append({'name': name or ko, 'nameKo': ko, 'nameEn': text(station.get('stationNameEng')),
                                  'location': point(station.get('y'), station.get('x'))})
                    if len(stops) > 1 and (ko == steps[-1]['toKo'] or name == steps[-1]['to']):
                        steps[-1]['railStops' if kind == 'subway' else 'busStops'] = stops
                        break
        if broken or any(s['type'] != 'walk' and (not s['from'] or not s['to'] or not s['lines']) for s in steps):
            continue
        active = [s for s in steps if s['type'] != 'walk' or s['minutes'] > 0 or s['meters'] > 0]
        if not active:
            continue
        info = entry.get('info') or {}
        payment = _num(info.get('payment')) or 0
        options.append({
            'steps': active, 'minutes': int(_num(info.get('totalTime')) or 0),
            'fare': int(payment) if payment > 0 else None,
            'walkMeters': sum(s['meters'] for s in active if s['type'] == 'walk'),
            'mapObject': info['mapObj'][:3000] if isinstance(info.get('mapObj'), str) else '',
        })
    return options


def provider_error(data: Any) -> tuple[int | None, str] | None:
    """ODsay errors come as {"error": {...}} or {"error": [{...}]}. Returns (code, message) or None."""
    if not isinstance(data, dict) or not data.get('error'):
        return None
    error = data['error']
    first = error[0] if isinstance(error, list) and error else error
    first = first if isinstance(first, dict) else {}
    return _int(first.get('code')), str(first.get('message') or first.get('msg') or '')


# How long successful answers are reused. Station neighbours and lane shapes do not change during an event;
# route answers are kept briefly so rehearsals and refreshes do not spend the daily quota.
CACHE_SECONDS = {'subwayStationInfo': 24 * 3600, 'loadLane': 24 * 3600, 'searchPubTransPathT': 600}
CACHE_LIMIT = 500


class Odsay:
    def __init__(self, key: str | None, query: Callable):
        self.key = key
        self.query = query
        self.cache: dict[tuple, tuple[float, Any]] = {}

    async def call(self, api: str, params: dict):
        key = (api, tuple(sorted((k, str(v)) for k, v in params.items())))
        hit = self.cache.get(key)
        if hit and hit[0] > time.monotonic():
            return hit[1]
        data = await self.query('https://api.odsay.com/v1/api/' + api, self.key, {'output': 'json', **params}, {}, 'odsay')
        failure = provider_error(data)
        # Operator hints only: no key, coordinates or request details are written.
        if failure and 'ApiKeyAuthFailed' in failure[1]:
            print('ODsay rejected the API key (check the Server platform and the registered public IP).', file=sys.stderr)
            raise code(502, 'provider')
        if failure and failure[0] == 429:
            print('ODsay daily quota exceeded; it resets the next day.', file=sys.stderr)
            raise code(502, 'provider')
        if not failure and api in CACHE_SECONDS:
            if len(self.cache) >= CACHE_LIMIT:
                self.cache.pop(next(iter(self.cache)))
            self.cache[key] = (time.monotonic() + CACHE_SECONDS[api], data)
        return data

    async def route(self, origin: dict, target: dict, lang: str) -> list[dict]:
        data = await self.call('searchPubTransPathT', {
            'SX': origin['lon'], 'SY': origin['lat'], 'EX': target['lon'], 'EY': target['lat'],
            'lang': LANGUAGE_CODES[lang], 'SearchType': 0,
        })
        failure = provider_error(data)
        if failure:
            if failure[0] in (3, 4, 5, 6, -98, -99):
                raise code(422, 'noRoute')
            raise code(502, 'provider')
        result = (data or {}).get('result') if isinstance(data, dict) else None
        if not isinstance(result, dict) or not isinstance(result.get('path'), list):
            raise code(502, 'provider')
        options = normalize_paths(result['path'])[:5]
        if not options:
            raise code(422, 'noRoute')
        return options

    async def neighbours(self, station_id: int, lang: str) -> list[list[dict]]:
        """Neighbouring stations on both sides of a subway station."""
        data = await self.call('subwayStationInfo', {'stationID': station_id, 'lang': LANGUAGE_CODES[lang]})
        info = data.get('result') if isinstance(data, dict) else None
        if not info:
            raise code(502, 'provider')

        def side(value):
            return [{
                'id': _int(s.get('stationID')), 'name': text(s.get('stationName')),
                'nameKo': text(s.get('stationNameKor') or (s.get('stationName') if lang == 'ko' else '')),
                'location': point(s.get('y'), s.get('x')),
            } for s in _list((value or {}).get('station')) if isinstance(s, dict)]
        return [side(info.get('prevOBJ')), side(info.get('nextOBJ'))]

    async def lanes(self, segments: list[str]) -> list[dict]:
        # Zero offsets make ODsay return absolute WGS84 coordinates.
        data = await self.call('loadLane', {'mapObject': '0:0@' + '@'.join(segments)})
        lanes = _list(((data or {}).get('result') or {}).get('lane'))
        if len(lanes) != len(segments):
            return []
        lines, length = [], 0
        for index, lane in enumerate(lanes):
            kind = {1: 'bus', 2: 'subway'}.get(_int((lane or {}).get('class')))
            if not kind or _int(lane.get('class')) != int(segments[index].split(':')[1]):
                return []
            for section in _list(lane.get('section')):
                points = [point(v.get('y'), v.get('x')) for v in _list((section or {}).get('graphPos'))]
                length += len(points)
                if len(points) < 2 or length > 15000 or any(not valid_point(p) for p in points):
                    return []
                lines.append({'type': kind, 'points': [[p['lat'], p['lon']] for p in points]})
        return lines


MAP_BASE = re.compile(r'^\d+(?:\.\d+)?:\d+(?:\.\d+)?$')
