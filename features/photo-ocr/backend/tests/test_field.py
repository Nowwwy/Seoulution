import json
import os
import subprocess
import sys
from pathlib import Path

from app.facility_path import ahead_places
from app.providers.seoul import SeoulBus


async def test_bus_direction_requires_one_boarding_stop_and_matching_next():
    rows = [{'seq':'4','busRouteId':'91','stationNo':'02150','stationNm':'승차'},
            {'seq':'5','busRouteId':'91','stationNo':'02151','stationNm':'다음(동쪽)'}]
    async def query(*args):
        return {'msgHeader': {'headerCd':'0'}, 'msgBody': {'itemList':rows}}
    bus = SeoulBus('testing',query)
    step = {'routeId':'91','stopCode':'02150','nextKo':'다음(동쪽)','lines':['507']}
    assert (await bus.stop_direction(step))['nextKo'] == '다음(동쪽)'
    assert await bus.stop_direction({**step, 'nextKo':'다음(서쪽)'}) is None
    rows.append({**rows[0], 'seq':'12'})
    assert await bus.stop_direction(step) is None


def test_forward_places_and_unavailable_direction():
    origin = {'lat':37.56,'lon':126.99}
    behind = {**origin,'lon':126.986}
    ahead = {**origin,'lon':126.994}
    line = [[37.56,126.98],[37.56,127.0]]
    assert ahead_places([behind,ahead],origin,line) == [ahead]
    assert ahead_places([ahead],origin,[]) is None
    assert ahead_places([ahead],{**origin,'lat':37.57},line) is None


def test_mcp_stdio_handshake_and_search():
    messages = [
        {'id':1,'method':'initialize','params':{'protocolVersion':'2025-06-18','capabilities':{},'clientInfo':{'name':'smoke','version':'1'}}},
        {'method':'notifications/initialized'},
        {'id':2,'method':'tools/list'},
        {'id':3,'method':'tools/call','params':{'name':'search_place','arguments':{'query':'명동'}}},
    ]
    run = subprocess.run([sys.executable,'-m','app.mcp_server','--mock'],
                         cwd=Path(__file__).resolve().parents[1], text=True, encoding='utf-8',
                         env={**os.environ,'PYTHONUTF8':'1'},
                         input=''.join(json.dumps({'jsonrpc':'2.0',**m})+'\n' for m in messages),
                         capture_output=True,timeout=15,check=True)
    answers = {row['id']:row['result'] for row in map(json.loads,run.stdout.splitlines())}
    assert answers[1]['protocolVersion'] == '2025-06-18'
    assert 'search_place' in [t['name'] for t in answers[2]['tools']]
    response = json.loads(answers[3]['content'][0]['text'])
    assert '명동' in response['places'][0]['name']


async def test_demo_station_search_and_routes(harness):
    h = harness()
    for query in ['왕십리', '왕십리역', 'Wangsimni Station', '往十里駅', '往十里站']:
        assert (await h.place(query))['name'] == '왕십리역'
    assert not (await h.request('/api/places', {'query': '목록에없는곳'}))['places']

    def subway_stops(journey):
        return [(s['fromKo'], s['nextKo'], s['toKo']) for s in journey.trip['route']['steps'] if s['type'] == 'subway']

    j = await h.start('왕십리', '성수', 'ko')
    assert subway_stops(j) == [('왕십리', '한양대', '성수')]
    await j.act('select', option=0)
    assert (await j.act('check', source='manual', value='한양대'))['result']['status'] == 'match'
    assert subway_stops(await h.start('성수', '왕십리', 'en')) == [('성수', '뚝섬', '왕십리')]
    assert subway_stops(await h.start('왕십리', '명동', 'ja')) == [
        ('왕십리', '상왕십리', '동대문역사문화공원'), ('동대문역사문화공원', '충무로', '명동')]


async def test_hongdae_search_and_short_way_across_line2_loop(harness):
    h = harness()
    for query in ['홍대', '홍대입구역', 'Hongdae Station', 'Hongik University', '弘大', 'ホンデ']:
        assert (await h.place(query))['name'] == '홍대입구역'

    for origin, target, following, hops in [
        ('상왕십리역', '홍대', '신당', 11), ('홍대', '상왕십리역', '신촌', 11),
        ('시청', '충정로', '충정로', 1), ('충정로', '시청', '시청', 1),
    ]:
        j = await h.start(origin, target, 'ko')
        step, = j.trip['route']['steps']
        assert step['nextKo'] == following
        lines = (await j.read('overview', option=0))['lines']
        assert len(lines[0]['points']) == hops + 1
        await j.act('select', option=0)
        assert (await j.act('check', source='manual', value=following))['result']['status'] == 'match'
