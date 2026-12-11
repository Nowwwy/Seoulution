"""Mock Kakao and ODsay for SEOULUTION_MOCK=1 and tests, using the rehearsal fixtures and saved Seoul station directory.

Everything here is sample data, never real guidance.
"""
from __future__ import annotations

import copy
import json
import math
import re
import unicodedata
from pathlib import Path

import httpx

from ..guard import IMAGE_PATTERN, code
from .seoul import DATA_FILE

DATA = json.loads((Path(__file__).resolve().parents[2] / 'fixtures' / 'transit.json').read_text(encoding='utf-8'))


# The 2호선 main loop has numeric station codes 201–243. Hyphenated codes are spurs.
# Keep existing rehearsal coordinates so saved places and photo scenarios stay compatible.
def _load_line2_loop():
    rows = json.loads(DATA_FILE.read_text(encoding='utf-8'))['stations']
    loop = []
    for row in rows:
        if row['line'] != '2호선' or not row['code'].isdigit():
            continue
        loop.append(int(row['code']))
        DATA['stations'].setdefault(row['code'], {
            'line': '2', 'ko': row['name'], 'en': row['en'], 'ja': row['ja'], 'zh': row['zh'],
            'lat': row['lat'], 'lon': row['lon'],
        })
    return sorted(loop)


DATA['lines']['2']['order'] = _load_line2_loop()
LANG_BY_CODE = ['ko', 'en', 'ja', 'zh']
PHOTO_OUTCOMES = list(DATA['photos'].keys())


def _distance(a: dict, b: dict) -> float:
    return math.hypot((a['lat'] - b['lat']) * 111_320, (a['lon'] - b['lon']) * 88_000)


def _near(p: dict, q: dict, meters: float = 700) -> bool:
    return _distance(p, q) <= meters


def _station(sid) -> dict | None:
    return DATA['stations'].get(str(sid))


def _place(alias: str) -> dict:
    return next(entry for entry in DATA['places'] if alias in entry['aliases'])


def _stops_between(line_key: str, from_id: int, to_id: int) -> list[int]:
    order = DATA['lines'][line_key]['order']
    a, b = order.index(from_id), order.index(to_id)
    direct = order[a:b + 1] if a <= b else list(reversed(order[b:a + 1]))
    if line_key != '2' or len(direct) - 1 <= len(order) // 2:
        return direct
    direction = -1 if a < b else 1
    hops = len(order) - abs(a - b)
    return [order[(a + direction * i) % len(order)] for i in range(hops + 1)]


def _subway_leg(line_key: str, from_id: int, to_id: int, lang: str) -> dict:
    ids = _stops_between(line_key, from_id, to_id)
    start, end, line = _station(from_id), _station(to_id), DATA['lines'][line_key]
    return {
        'trafficType': 1, 'startID': from_id, 'endID': to_id,
        'startName': start[lang], 'startNameKor': start['ko'], 'endName': end[lang], 'endNameKor': end['ko'],
        'lane': [{'name': line[lang], 'nameKor': line['ko'], 'subwayCode': int(line_key)}],
        'startX': start['lon'], 'startY': start['lat'], 'sectionTime': (len(ids) - 1) * 2, 'distance': (len(ids) - 1) * 1000,
        'way': end[lang], 'startExitNo': '', 'endExitNo': '',
        'passStopList': {'stations': [{'stationID': i, 'stationName': _station(i)[lang], 'stationNameKor': _station(i)['ko']} for i in ids]},
    }


def _walk_leg(meters: float) -> dict:
    return {'trafficType': 3, 'distance': meters, 'sectionTime': max(1, math.ceil(meters / 70))}


def _bus_leg(lang: str, bus_no: str, bus_id: int, start: dict, end: dict, from_ars: str) -> dict:
    return {
        'trafficType': 2, 'startID': 1001, 'endID': 1009,
        'startName': start[lang], 'startNameKor': start['ko'], 'endName': end[lang], 'endNameKor': end['ko'],
        'lane': [{'busNo': bus_no, 'busID': bus_id, 'busLocalBlID': 'demo-507' if bus_no == '507' else ''}],
        'passStopList': {'stations': ([{'stationID': 1001, 'stationName': start['ko']},
                                       {'stationID': 1002, 'stationName': '다음 정류장(시연)', 'stationNameKor': '다음 정류장(시연)'}]
                                      if bus_no == '507' else [])},
        'startArsID': from_ars, 'startX': start['lon'], 'startY': start['lat'],
        'sectionTime': 15, 'distance': 2600, 'way': end[lang],
    }


def _path(total: int, payment: int, legs: list[dict]) -> dict:
    tokens = [f"{leg['lane'][0]['subwayCode']}:2:{leg['startID']}:{leg['endID']}" if leg['trafficType'] == 1
              else f"{leg['lane'][0]['busID']}:1:{leg['startID']}:{leg['endID']}"
              for leg in legs if leg['trafficType'] != 3]
    return {'info': {'totalTime': total, 'payment': payment, 'mapObj': '126.98:37.56@' + '@'.join(tokens)}, 'subPath': legs}


STATION_IDS = [sid for line in DATA['lines'].values() for sid in line['order']]
TRANSFER_STOPS = {'2': 205, '4': 422}


def _nearest_stop(point):
    return min(STATION_IDS, key=lambda sid: _distance(point, _station(sid)))


def _rail_path(origin, target, start, end, lang):
    """Use station order in the rehearsal data for both directions and the DDP interchange."""
    first, last = _station(start), _station(end)
    start_line, end_line = first['line'], last['line']
    legs = []
    access = round(_distance(origin, first))
    if access > 30:
        legs.append(_walk_leg(access))
    rides = [(start_line, start, end)] if start_line == end_line else [
        (start_line, start, TRANSFER_STOPS[start_line]),
        (end_line, TRANSFER_STOPS[end_line], end),
    ]
    for line, a, b in rides:
        if a == b:
            continue
        if legs and legs[-1]['trafficType'] == 1:
            legs.append(_walk_leg(120))
        legs.append(_subway_leg(line, a, b, lang))
    egress = round(_distance(last, target))
    if egress > 30:
        legs.append(_walk_leg(egress))
    if not legs:
        return None
    fare = 1550 if any(leg['trafficType'] == 1 for leg in legs) else 0
    return _path(sum(leg['sectionTime'] for leg in legs), fare, legs)


def _routes(origin: dict, target: dict, lang: str) -> dict:
    failure = _place('fail')
    if _near(origin, failure) or _near(target, failure):
        return {'error': {'code': 500, 'msg': 'mock provider failure'}}
    seongsu, ddp, hoehyeon, myeongdong = _station(211), _place('ddp'), _station(425), _station(424)
    start, end = _nearest_stop(origin), _nearest_stop(target)
    # Preserve the dedicated bus / wrong-direction demos from Myeongdong and Hoehyeon.
    # Match the DDP landmark separately from the interchange station.
    dedicated = ((_near(target, seongsu, 100) and start in (424, 425)) or
                 (_near(target, ddp, 60) and start == 424))
    if _distance(origin, target) < 30 or not _near(origin, _station(start), 1200) or not _near(target, _station(end), 1200):
        return {'error': {'code': -98, 'msg': 'mock: no route for this pair'}}
    if not dedicated:
        path = _rail_path(origin, target, start, end, lang)
        return {'result': {'path': [path]}} if path else {'error': {'code': -98, 'msg': 'mock: no route'}}
    lead = [] if _near(origin, myeongdong, 300) or _near(origin, hoehyeon, 300) else [_walk_leg(round(_distance(origin, myeongdong)))]
    if _near(target, seongsu):
        def via_line4(start):
            return _path(24, 1550, [*(lead if start == 424 else []), _subway_leg('4', start, 422, lang), _walk_leg(120),
                                    _subway_leg('2', 205, 211, lang), _walk_leg(150)])
        if _near(origin, hoehyeon, 300):
            # The first recommendation from Hoehyeon is a bus, so the same-line preference is exercised.
            bus = _bus_leg(lang, '142', 142001,
                           {**hoehyeon, 'ko': '회현역', 'en': 'Hoehyeon Stn.', 'ja': '会賢駅', 'zh': '会贤站'},
                           {**seongsu, 'ko': '성수역', 'en': 'Seongsu Stn.', 'ja': '聖水駅', 'zh': '圣水站'}, '02-131')
            return {'result': {'path': [_path(32, 1500, [_walk_leg(80), bus, _walk_leg(90)]), via_line4(425)]}}
        return {'result': {'path': [via_line4(424)]}}
    if _near(target, ddp):
        bus = _bus_leg(lang, '507', DATA['bus507']['busID'], DATA['busStops']['02150'], DATA['busStops']['02221'], '02-150')
        return {'result': {'path': [
            _path(22, 1500, [_walk_leg(250), bus, _walk_leg(300)]),
            _path(14, 1400, [*lead, _subway_leg('4', 424, 422, lang), _walk_leg(200)]),
        ]}}
    return {'error': {'code': -98, 'msg': 'mock: no route for this pair'}}


def _neighbours(station_id: str, lang: str) -> dict:
    current = _station(station_id)
    if not current:
        return {'error': {'code': -8, 'msg': 'mock: unknown station'}}
    order = DATA['lines'][current['line']]['order']
    index = order.index(int(station_id))

    def entry(sid):
        s = _station(sid)
        # Like the provider in foreign languages, only the localized name is returned.
        return {'stationID': sid, 'stationName': s[lang], 'x': s['lon'], 'y': s['lat']}
    circular = current['line'] == '2'
    prev = [entry(order[index - 1])] if circular or index > 0 else []
    nxt = [order[(index + 1) % len(order)]] if circular or index < len(order) - 1 else []
    nxt.extend(DATA['branches'].get(str(station_id), []))
    return {'result': {'stationName': current[lang], 'prevOBJ': {'station': prev}, 'nextOBJ': {'station': [entry(s) for s in nxt]}}}


def _lanes(map_object: str) -> dict:
    lanes = []
    for token in map_object.split('@')[1:]:
        sid, kind, start, end = (int(x) for x in token.split(':'))
        if kind == 2:
            ids = _stops_between(str(sid), start, end)
            lanes.append({'class': 2, 'section': [{'graphPos': [{'x': _station(s)['lon'], 'y': _station(s)['lat']} for s in ids]}]})
        else:
            pts = DATA['bus507']['path'] if sid == DATA['bus507']['busID'] else [[37.5585, 126.9782], [37.5520, 127.0200], [37.5446, 127.0559]]
            lanes.append({'class': 1, 'section': [{'graphPos': [{'x': x, 'y': y} for y, x in pts]}]})
    return {'result': {'lane': lanes}}


def _search_term(value: str) -> str:
    value = ''.join(unicodedata.normalize('NFKC', value).casefold().split())
    return re.sub(r'(?:station|[역駅站])$', '', value) or value


def _station_places():
    places = [dict(p, aliases=list(p['aliases'])) for p in DATA['places']]
    named = {}
    for sid in STATION_IDS:
        station = _station(sid)
        name = station['ko']
        if name not in named:
            place = next((p for p in places if name in p['aliases']), None)
            if place is None:
                place = {'name': name if name.endswith('역') else name + '역', 'address': '',
                         'aliases': [], 'lat': station['lat'], 'lon': station['lon']}
                places.append(place)
            named[name] = place
        named[name]['aliases'].extend(station[language] for language in LANG_BY_CODE)
    named['홍대입구']['aliases'].extend(['홍대', 'Hongdae', 'Hongik University', 'ホンデ', '弘大'])
    return places


SEARCH_PLACES = _station_places()


def _places(query: str) -> dict:
    key = _search_term(query or '')
    found = DATA['facilities'].get(query)
    if found is None:
        matches = []
        for place in SEARCH_PLACES:
            names = [_search_term(alias) for alias in [place['name'], *place['aliases']]]
            if key and (key in names or any(key in alias for alias in names) or
                        (place.get('address') and key in _search_term(place['address']))):
                matches.append((key not in names, place))
        found = [place for _, place in sorted(matches, key=lambda item: item[0])]
    return {'documents': [{'place_name': e['name'], 'x': str(e['lon']), 'y': str(e['lat']), 'road_address_name': e['address']} for e in found]}


def mock_handler(request: httpx.Request) -> httpx.Response:
    """httpx transport handler that answers like Kakao and ODsay."""
    params = request.url.params
    try:
        lang = LANG_BY_CODE[int(params.get('lang', '0'))]
    except (ValueError, IndexError):
        lang = 'ko'
    if request.url.host == 'ws.bus.go.kr' and request.url.path.endswith('/getStaionByRoute') and params.get('busRouteId') == 'demo-507':
        return httpx.Response(200, json={'msgHeader': {'headerCd': '0'}, 'msgBody': {'itemList': [
            {'busRouteId': 'demo-507', 'seq': '1', 'stationNo': '02150', 'stationNm': '명동입구'},
            {'busRouteId': 'demo-507', 'seq': '2', 'stationNo': '00000', 'stationNm': '다음 정류장(시연)'},
        ]}})
    if request.url.host == 'dapi.kakao.com':
        return httpx.Response(200, json=_places(params.get('query')))
    if request.url.host != 'api.odsay.com':
        return httpx.Response(500, text='mock: unexpected host')
    api = request.url.path.rsplit('/', 1)[-1]
    if api == 'searchPubTransPathT':
        at = lambda y, x: {'lat': float(params[y]), 'lon': float(params[x])}  # noqa: E731
        return httpx.Response(200, json=_routes(at('SY', 'SX'), at('EY', 'EX'), lang))
    if api == 'subwayStationInfo':
        return httpx.Response(200, json=_neighbours(params.get('stationID'), lang))
    if api == 'loadLane':
        return httpx.Response(200, json=_lanes(params.get('mapObject')))
    return httpx.Response(404, text='mock: unknown api')


class MockPhoto:
    """Mock sign reading. The outcome is chosen by SEOULUTION_MOCK_PHOTO or at runtime, not by the image."""

    def __init__(self, initial: str | None = 'reverse'):
        self.outcome = initial if initial in PHOTO_OUTCOMES else 'reverse'

    def set(self, value):
        if value not in PHOTO_OUTCOMES:
            raise code(400, 'input')
        self.outcome = value

    async def read(self, image, route, *_):
        if not isinstance(image, str) or not IMAGE_PATTERN.match(image):
            raise code(400, 'input')
        return copy.deepcopy(DATA['photos'][self.outcome]['bus' if route == 'bus' else 'subway'])
