"""Provider adapters and state rules against hand-written provider responses."""
import httpx
from fastapi.testclient import TestClient

from app.main import create_app
from app.providers.odsay import normalize_paths
from app.service import Service
from conftest import rejects

ORIGIN = {'name': '명동', 'lat': 37.561, 'lon': 126.985}
TARGET = {'name': '성수', 'lat': 37.544, 'lon': 127.056}
SUBWAY = {
    'trafficType': 1, 'startID': 1, 'startName': 'Myeongdong', 'startNameKor': '명동', 'endName': 'Chungmuro', 'endNameKor': '충무로',
    'lane': [{'name': 'Line 4', 'nameKor': '4호선'}], 'startY': 37.561, 'startX': 126.985, 'sectionTime': 3,
    'passStopList': {'stations': [{'stationID': 1, 'stationName': 'Myeongdong'}, {'stationID': 2, 'stationName': 'Chungmuro', 'stationNameKor': '충무로'}]},
}
BUS = {'trafficType': 2, 'startID': 20, 'startName': '명동', 'endName': '동대문', 'lane': [{'busNo': '507'}], 'startArsID': '02-150',
       'startY': 37.561, 'startX': 126.985, 'sectionTime': 12}
ENV = {'KAKAO_REST_API_KEY': 'test-kakao', 'ODSAY_API_KEY': 'test-odsay'}


def make(leg=SUBWAY, fail_reroute=False, branch=False):
    calls = []

    def handler(request: httpx.Request):
        calls.append(request.url)
        if request.url.host == 'dapi.kakao.com':
            assert request.headers['Authorization'] == 'KakaoAK test-kakao'
            return httpx.Response(200, json={'documents': [
                {'place_name': '명동', 'x': '126.985', 'y': '37.561', 'road_address_name': '서울 중구'},
                {'place_name': '부산', 'x': '129.1', 'y': '35.2'}]})
        assert request.url.params['apiKey'] == 'test-odsay'
        if request.url.path.endswith('subwayStationInfo'):
            return httpx.Response(200, json={'result': {
                'prevOBJ': {'station': [{'stationID': 3, 'stationName': 'Hoehyeon', 'stationNameKor': '회현', 'x': 126.978, 'y': 37.558},
                                        *([{'stationID': 4, 'stationName': 'Branch'}] if branch else [])]},
                'nextOBJ': {'station': [{'stationID': 2, 'stationName': 'Chungmuro'}]}}})
        if float(request.url.params['SX']) == 126.978 and fail_reroute:
            return httpx.Response(200, json={'error': {'code': 500}})
        return httpx.Response(200, json={'result': {'path': [{'info': {'totalTime': 12}, 'subPath': [leg]}]}})
    service = Service(env=ENV, transport=httpx.MockTransport(handler))

    async def request(path, body=None):
        return await service.request(path, 'POST' if body is not None else 'GET', body, '127.0.0.1')
    return request, calls


async def test_fail_closed_setup_state():
    service = Service(env={'SEOULUTION_CITY':'0'})
    assert await service.request('/api/status', 'GET') == {'configured': False, 'photo': False, 'mock': False}
    await rejects(service.request('/api/journeys', 'POST', {}), 503, 'setup')


async def test_places_restricted_to_seoul_area():
    request, _ = make()
    assert len((await request('/api/places', {'query': '명동'}))['places']) == 1
    await rejects(request('/api/journeys', {'origin': {**ORIGIN, 'lat': 35}, 'destination': TARGET, 'lang': 'ko'}), 400)


async def test_reverse_recovery_uses_provider_coordinates_and_same_destination():
    request, calls = make()
    trip = await request('/api/journeys', {'origin': ORIGIN, 'destination': TARGET, 'lang': 'ja'})
    url = '/api/journeys/' + trip['id']
    trip = await request(url, {'rev': trip['rev'], 'action': 'check', 'source': 'manual', 'value': '충무로', 'aboard': True})
    assert trip['result']['status'] == 'match'
    trip = await request(url, {'rev': trip['rev'], 'action': 'check', 'source': 'manual', 'value': '회현', 'aboard': True})
    assert trip['result']['status'] == 'reverse'
    await rejects(request(url, {'rev': 0, 'action': 'alight'}), 409)
    result = await request(url, {'rev': trip['rev'], 'action': 'alight'})
    assert result['destination'] == trip['destination']
    assert (result['index'], result['result'], result['lang']) == (0, None, 'ja')
    last = calls[-1].params
    assert (last['SX'], last['EX'], last['lang']) == ('126.978', '127.056', '2')


async def test_failed_recovery_preserves_evidence_and_route():
    request, _ = make(fail_reroute=True)
    initial = await request('/api/journeys', {'origin': ORIGIN, 'destination': TARGET, 'lang': 'ko'})
    url = '/api/journeys/' + initial['id']
    checked = await request(url, {'rev': 0, 'action': 'check', 'source': 'manual', 'value': '회현', 'aboard': True})
    await rejects(request(url, {'rev': 1, 'action': 'alight'}), 502)
    assert await request(url) == checked


async def test_branches_and_unassigned_ids_cannot_confirm_direction():
    request, _ = make(branch=True)
    initial = await request('/api/journeys', {'origin': ORIGIN, 'destination': TARGET, 'lang': 'en'})
    checked = await request('/api/journeys/' + initial['id'], {'rev': 0, 'action': 'check', 'source': 'manual', 'value': '회현', 'aboard': True})
    assert checked['result']['status'] == 'unknown'
    assert normalize_paths([{'subPath': [SUBWAY, {'trafficType': 4}]}]) == []


async def test_bus_stop_code_checks_boarding_place_not_vehicle():
    request, _ = make(leg=BUS)
    initial = await request('/api/journeys', {'origin': ORIGIN, 'destination': TARGET, 'lang': 'ko'})
    url = '/api/journeys/' + initial['id']

    async def check(rev, value, aboard=False):
        return (await request(url, {'rev': rev, 'action': 'check', 'source': 'manual', 'value': value, 'aboard': aboard}))['result']['status']
    assert await check(0, '02151') == 'stopMismatch'
    assert await check(1, '02-150') == 'stopMatch'
    assert await check(2, '02150', True) == 'unknown'


async def test_concurrent_edits_cannot_overwrite_newer_revision():
    request, _ = make()
    trip = await request('/api/journeys', {'origin': ORIGIN, 'destination': TARGET, 'lang': 'ko'})
    url = '/api/journeys/' + trip['id']
    await request(url, {'rev': 0, 'action': 'advance'})
    await rejects(request(url, {'rev': 0, 'action': 'advance'}), 409)
    assert (await request(url))['index'] == 1


async def test_route_choice_persists_and_requests_only_selected_bus_geometry():
    requests = []

    def handler(request):
        requests.append(request.url)
        if request.url.path.endswith('loadLane'):
            return httpx.Response(200, json={'result': {'lane': [{'class': 1, 'section': [
                {'graphPos': [{'x': 126.985, 'y': 37.561}, {'x': 126.99, 'y': 37.561}]},
                {'graphPos': [{'x': 127.001, 'y': 37.562}, {'x': 127.005, 'y': 37.565}]}]}]}})
        return httpx.Response(200, json={'result': {'path': [
            {'info': {'totalTime': 20}, 'subPath': [SUBWAY]},
            {'info': {'totalTime': 25, 'payment': 1500, 'mapObj': '126:37@27:1:3:10'}, 'subPath': [{**BUS, 'lane': [{'busNo': '507', 'busID': 27}]}]}]}})
    service = Service(env=ENV, transport=httpx.MockTransport(handler))

    async def request(path, body=None):
        return await service.request(path, 'POST' if body is not None else 'GET', body)
    trip = await request('/api/journeys', {'origin': ORIGIN, 'destination': TARGET, 'lang': 'ko'})
    url = '/api/journeys/' + trip['id']
    assert len(trip['options']) == 2 and trip['options'][1]['fare'] == 1500
    assert await request(url, {'action': 'overview', 'option': 0, 'rev': 0}) == {'lines': []}
    assert await request(url, {'action': 'overview', 'option': 1, 'rev': 0}) == {'lines': [
        {'type': 'bus', 'points': [[37.561, 126.985], [37.561, 126.99]]},
        {'type': 'bus', 'points': [[37.562, 127.001], [37.565, 127.005]]}]}
    assert await request(url, {'action': 'geometry', 'rev': 0}) == {'sections': []}
    await rejects(request(url, {'action': 'select', 'option': 2, 'rev': 0}), 409)
    choice = await request(url, {'action': 'select', 'option': 1, 'rev': 0})
    assert choice['options'] is None
    assert (await request(url))['route']['steps'][0]['type'] == 'bus'
    await rejects(request(url, {'action': 'geometry', 'rev': 0}), 409)
    assert await request(url, {'action': 'geometry', 'rev': 1}) == {'sections': [
        [[37.561, 126.985], [37.561, 126.99]], [[37.562, 127.001], [37.565, 127.005]]]}
    assert requests[-1].params['mapObject'] == '0:0@27:1:3:10'


def test_http_layer_errors_headers_and_body_rules():
    client = TestClient(create_app(Service(env={'SEOULUTION_MOCK': '1'})))
    assert client.get('/healthz').json() == {'status': 'ok'}
    status = client.get('/api/status')
    assert status.json()['mock'] is True and status.headers['cache-control'] == 'no-store'
    assert 'frame-ancestors' in status.headers['content-security-policy']
    assert client.post('/api/places', content='query=x', headers={'content-type': 'text/plain'}).status_code == 415
    assert client.post('/api/places', content='{bad', headers={'content-type': 'application/json'}).json() == {'error': 400, 'reason': 'input'}
    assert client.get('/api/journeys/00000000-0000-0000-0000-000000000000').json() == {'error': 404, 'reason': 'expired'}
    big = '{"query":"' + 'a' * (8 * 1024 * 1024) + '"}'
    assert client.post('/api/places', content=big, headers={'content-type': 'application/json'}).status_code == 413
