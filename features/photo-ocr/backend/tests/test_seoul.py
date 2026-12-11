"""Seoul public data adapters: saved subway neighbours and bus route shapes."""
import json

import httpx

from app.agents.clarify import candidates
from app.agents.verifier import verify
from app.providers.odsay import create_query
from app.providers.seoul import SeoulBus, SubwayIndex
from app.service import Stations, local_lines


def station(line, code, name, lat=37.56, lon=126.98, en='', ja=''):
    return {'line': line, 'code': code, 'name': name, 'en': en, 'ja': ja, 'zh': '', 'lat': lat, 'lon': lon}


def index(tmp_path, stations):
    path = tmp_path / 'seoul_subway.json'
    path.write_text(json.dumps({'stations': stations}, ensure_ascii=False), encoding='utf-8')
    return SubwayIndex(path)


LINE4 = [station('4호선', '423', '충무로', ja='チュンムロ'), station('4호선', '424', '명동', ja='ミョンドン'),
         station('4호선', '425', '회현', 37.5585, 126.9782, en='Hoehyeon', ja='フェヒョン')]
STEP = {'type': 'subway', 'from': '明洞', 'fromKo': '명동', 'next': '忠武路', 'nextKo': '충무로', 'nextId': 423,
        'startId': 424, 'lines': ['4号線'], 'linesKo': ['수도권 4호선']}


class NoOdsay:
    async def neighbours(self, *_):
        raise AssertionError('ODsay must not be called when the saved data covers the station')


async def test_saved_neighbours_replace_odsay(tmp_path):
    stations = Stations(index(tmp_path, LINE4), NoOdsay())
    found = await candidates(STEP, stations, 'ja')
    assert [(c['name'], c['nameKo'], c['side']) for c in found] == [('チュンムロ', '충무로', 'forward'), ('フェヒョン', '회현', 'opposite')]
    reverse = await verify(STEP, 'Hoehyeon', True, stations, 'ja')        # English part of the sign also counts
    assert reverse['status'] == 'reverse' and reverse['location']['nameKo'] == '회현'
    assert (await verify(STEP, '충무로', True, stations, 'ja'))['status'] == 'match'


async def test_saved_data_holds_on_branches_and_disagreement(tmp_path):
    line2 = [station('2호선', '210', '뚝섬'), station('2호선', '211', '성수'), station('2호선', '211-1', '용답'), station('2호선', '212', '건대입구')]
    data = index(tmp_path, LINE4 + line2)
    step = {**STEP, 'fromKo': '성수', 'nextKo': '건대입구', 'linesKo': ['2호선']}
    assert data.sides(step, 'ko') == {'reason': 'branch'}
    assert data.sides({**STEP, 'nextKo': '서울역'}, 'ko') == {'reason': 'noData'}     # route and saved list disagree
    assert data.sides({**STEP, 'fromKo': '없는역'}, 'ko') is None                     # not covered: ODsay fallback


async def test_missing_coordinates_fall_back_to_odsay(tmp_path):
    calls = []

    class Odsay:
        async def neighbours(self, station_id, lang):
            calls.append(station_id)
            return [[{'id': 423, 'name': '충무로', 'nameKo': '충무로', 'location': None}],
                    [{'id': 425, 'name': '회현', 'nameKo': '회현', 'location': {'lat': 37.5585, 'lon': 126.9782}}]]
    no_coords = [*LINE4[:2], {**LINE4[2], 'lat': None, 'lon': None}]
    result = await verify({**STEP, 'from': '명동', 'next': '충무로'}, '회현', True, Stations(index(tmp_path, no_coords), Odsay()), 'ko')
    assert result['status'] == 'reverse' and calls == [424]


async def test_bus_section_takes_the_outbound_pass():
    # Out-and-back route: the stop is passed going out (index 1) and coming back (index 5).
    path = [(37.5600, 126.9800), (37.5606, 126.9849), (37.5620, 126.9950), (37.5650, 127.0077),
            (37.5640, 126.9950), (37.5607, 126.9851), (37.5600, 126.9800)]
    body = {'msgHeader': {'headerCd': '0'}, 'msgBody': {'itemList': [{'gpsY': str(y), 'gpsX': str(x)} for y, x in path]}}
    client = httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, json=body)))
    bus = SeoulBus('k', create_query(client, None))
    section = await bus.section('100100082', {'lat': 37.5606, 'lon': 126.9849}, {'lat': 37.5650, 'lon': 127.0077})
    assert section == [[37.5606, 126.9849], [37.5620, 126.9950], [37.5650, 127.0077]]
    assert await SeoulBus(None, create_query(client, None)).section('1', {'lat': 37.56, 'lon': 126.98}, {'lat': 37.565, 'lon': 127.0}) == []


async def test_blocked_bus_route_service_returns_nothing_so_odsay_is_used():
    # The Seoul bus service is HTTP only; a venue network that blocks it must not turn into an error.
    def blocked(request):
        raise httpx.ConnectError('blocked')
    bus = SeoulBus('k', create_query(httpx.AsyncClient(transport=httpx.MockTransport(blocked)), None))
    assert await bus.section('100100082', {'lat': 37.5606, 'lon': 126.9849}, {'lat': 37.5650, 'lon': 127.0077}) == []


def test_route_lines_come_from_stop_coordinates():
    plan = {'steps': [{'type': 'walk'}, {'type': 'subway', 'path': [[37.56, 126.98], [37.561, 126.99]]}]}
    assert local_lines(plan) == [{'type': 'subway', 'points': [[37.56, 126.98], [37.561, 126.99]]}]
    assert local_lines({'steps': [{'type': 'bus', 'path': []}]}) is None


async def test_live_trains_only_toward_the_planned_next_station(tmp_path):
    from app.providers.seoul import SubwayLive
    rows = [
        {'subwayId': '1004', 'statnNm': '명동', 'statnTid': '1004000423', 'bstatnNm': '불암산', 'arvlMsg2': '전역 도착'},
        {'subwayId': '1004', 'statnNm': '명동', 'statnTid': '1004000425', 'bstatnNm': '안산', 'arvlMsg2': '명동 도착'},
        {'subwayId': '1002', 'statnNm': '명동', 'statnTid': '1002000423', 'bstatnNm': '다른노선', 'arvlMsg2': ''},
    ]
    seen = []

    def handler(request):
        seen.append(request.url.path)
        return httpx.Response(200, json={'realtimeArrivalList': rows})
    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    live = SubwayLive('k', create_query(client, None), index(tmp_path, LINE4))
    step = {'type': 'subway', 'fromKo': '명동', 'nextKo': '충무로', 'linesKo': ['수도권 4호선'], 'lines': ['4号線']}
    assert await live.toward(step) == [{'destination': '불암산', 'message': '전역 도착', 'toward': '충무로'}]
    assert await live.toward(step) and len(seen) == 1                       # cached for a short time
    assert await live.toward({**step, 'type': 'bus'}) == []
    failing = SubwayLive('k', create_query(httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(500))), None), index(tmp_path, LINE4))
    assert await failing.toward(step) == []                                 # optional data never raises


async def test_arrivals_action_in_mock_mode_is_labelled():
    from tests.conftest import Harness
    j = await Harness().start('명동', '성수', 'ko')
    await j.act('select', option=0)
    while j.current['route']['steps'][j.current['index']]['type'] == 'walk':
        await j.act('advance')
    reply = await j.read('arrivals')
    assert reply['mock'] is True and reply['trains'][0]['toward'] == '충무로'
