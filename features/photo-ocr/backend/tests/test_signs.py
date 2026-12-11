"""Prepared sign photos: listed from signs.json, read through the same photo path, labelled on the result."""
import json

from fastapi.testclient import TestClient

from app.main import create_app
from app.service import Service
from app.signs import Signs
from conftest import Harness, rejects

JPEG = b'\xff\xd8\xff\xe0' + b'0' * 32


def folder(tmp_path, entries, files=('line4-hoehyeon.jpg', 'bus-02149.png')):
    for name in files:
        (tmp_path / name).write_bytes(JPEG)
    (tmp_path / 'signs.json').write_text(json.dumps(entries, ensure_ascii=False), encoding='utf-8')
    return Signs(tmp_path)


def test_manifest_entries_are_validated_not_guessed(tmp_path):
    (tmp_path / 'outside.jpg').write_bytes(JPEG)
    (tmp_path / 'signs').mkdir()
    signs = folder(tmp_path / 'signs', [
        {'file': 'line4-hoehyeon.jpg', 'label': '4호선 차내 · 다음 역 회현', 'type': 'subway', 'synthetic': True},
        {'file': 'bus-02149.png', 'label': '507 정류장', 'type': 'bus'},
        {'file': '../outside.jpg', 'label': 'escape', 'type': 'subway'},       # outside the folder
        {'file': 'missing.jpg', 'label': 'missing', 'type': 'subway'},         # no file
        {'file': 'line4-hoehyeon.jpg', 'label': 'dup', 'type': 'subway'},      # duplicate id
        {'file': 'bus-02149.png', 'label': 'x', 'type': 'tram'},               # unknown type
        {'file': 'signs.json', 'label': 'not an image', 'type': 'bus'},
    ])
    assert signs.listing() == [
        {'id': 'line4-hoehyeon', 'label': '4호선 차내 · 다음 역 회현', 'type': 'subway', 'synthetic': True},
        {'id': 'bus-02149', 'label': '507 정류장', 'type': 'bus', 'synthetic': False},
    ]
    assert signs.data_url(signs.get('bus-02149')).startswith('data:image/png;base64,')
    assert Signs(tmp_path / 'nowhere').listing() == []


async def test_prepared_photo_uses_the_reader_and_is_labelled(tmp_path):
    seen = []

    async def reader(image, route):
        seen.append((image, route))
        return {'clear': True, 'line': '4호선', 'current': '명동', 'next': '회현', 'stop': None}
    signs = folder(tmp_path, [{'file': 'line4-hoehyeon.jpg', 'label': '회현 전광판', 'type': 'subway', 'synthetic': True},
                              {'file': 'bus-02149.png', 'label': '507 정류장', 'type': 'bus'}])
    h = Harness(read_photo_fn=reader, signs=signs)
    assert [s['id'] for s in (await h.request('/api/signs'))['signs']] == ['line4-hoehyeon', 'bus-02149']
    j = await h.start('명동', '성수', 'ja')
    await j.act('stage', aboard=True)
    result = (await j.act('check', source='photo', sign='line4-hoehyeon'))['result']
    assert seen == [(signs.data_url(signs.get('line4-hoehyeon')), 'subway')]
    assert (result['status'], result['next'], result['source']) == ('reverse', 'alight', 'photo')
    assert result['sign'] == {'id': 'line4-hoehyeon', 'label': '회현 전광판', 'synthetic': True}
    # Unknown ids and photos for another kind of step are refused; a camera photo carries no sign label.
    await rejects(j.act('check', source='photo', sign='nope'), 400, 'input')
    await rejects(j.act('check', source='photo', sign='bus-02149'), 400, 'input')
    camera = (await j.act('check', source='photo', image='data:image/jpeg;base64,/9j/4AAQ'))['result']
    assert 'sign' not in camera


def test_sign_images_are_served_only_from_the_manifest(tmp_path):
    signs = folder(tmp_path, [{'file': 'line4-hoehyeon.jpg', 'label': '회현', 'type': 'subway'}])
    client = TestClient(create_app(Harness(signs=signs).service))
    ok = client.get('/api/signs/line4-hoehyeon')
    assert ok.status_code == 200 and ok.headers['content-type'] == 'image/jpeg' and ok.content == JPEG
    assert client.get('/api/signs/bus-02149').status_code == 404
    assert client.get('/api/signs/..%2Fsigns').status_code == 404
    no_photo = TestClient(create_app(Service(env={'SEOULUTION_CITY': '0'}, signs=signs)))
    assert no_photo.get('/api/signs').json() == {'signs': []}
    assert no_photo.get('/api/signs/line4-hoehyeon').status_code == 404


async def test_photo_cards_follow_evidence_and_boarding_stage():
    from app.providers.city import CityTransit
    evidence = {}
    async def reader(image, kind):
        return evidence
    h = Harness(read_photo_fn=reader)
    j = await h.start('명동', '성수', 'en')
    h.service.city = CityTransit()
    async def photo(**fields):
        evidence.clear()
        evidence.update(fields)
        return (await j.act('check', source='photo', image='data:image/jpeg;base64,/9j/4AAQ'))['result']

    bare = await photo(clear=False, unlabelledLines=['충무로역'])
    assert bare['reason'] == 'unlabelled' and '지금 역 이름인가요' in bare['card']['ko']
    multiple = await photo(clear=False, unlabelledLines=['충무로', '회현'])
    assert multiple['reason'] == 'severalNames' and '어느 쪽' in multiple['card']['ko']
    current = await photo(clear=False, current='명동')
    assert current['reason'] == 'currentOnly' and '명동' in current['card']['ko']
    right = await photo(clear=True, next='충무로')
    assert right['status'] == 'match' and '여기서' in right['card']['ko']
    wrong = await photo(clear=True, next='회현')
    assert wrong['status'] == 'reverse' and '충무로 방면 승강장' in wrong['card']['ko']
    await j.act('stage', aboard=True)
    riding = await photo(clear=True, next='회현')
    assert riding['next'] == 'alight' and '거기서 내려' in riding['card']['ko']
    assert len({r['card']['ko'] for r in (bare, multiple, current, right, wrong, riding)}) == 6


def test_local_bus_reading_keeps_printed_route_and_ars():
    from app.providers.device_ocr import literal_evidence
    ev = literal_evidence('정류장 번호 02-149\n버스 507', 'bus')
    assert (ev['stop'], ev['line'], ev['clear']) == ('02149', '507', True)


async def test_photo_previews_once_from_verified_stop_and_reuses_route_on_confirmation():
    h = Harness()
    j = await h.start('명동', '성수', 'ko')
    dest = j.trip['destination']
    await h.photo('reverse')
    await j.act('stage', aboard=True)
    original = h.service.routes
    calls = []
    async def routes(a, b, lang):
        calls.append((a, b, lang))
        return await original(a, b, lang)
    h.service.routes = routes
    checked = await j.act('check', source='photo', image='data:image/jpeg;base64,/9j/4AAQ')
    recovery = checked['result']['recovery']
    assert len(calls) == 1 and recovery['origin']['name'] == '회현'
    assert dest == calls[0][1] and checked['origin'] == j.trip['origin']
    resumed = await j.act('alight')
    assert len(calls) == 1 and resumed['route'] == recovery['route']
    assert resumed['destination'] == dest and resumed['origin'] == recovery['origin']


async def test_failed_preview_retains_direction_and_can_retry():
    from app.guard import code
    h = Harness()
    j = await h.start('명동', '성수', 'ko')
    await h.photo('reverse')
    original = h.service.routes
    async def no_route(*args):
        raise code(422, 'noRoute')
    h.service.routes = no_route
    checked = await j.act('check', source='photo', image='data:image/jpeg;base64,/9j/4AAQ')
    r = checked['result']
    assert r['status'] == 'reverse' and 'route' not in r['recovery']
    assert r['recovery']['origin']['name'] == '명동'
    h.service.routes = original
    resumed = await j.act('reroute', origin=r['recovery']['origin'])
    assert resumed['destination'] == j.trip['destination'] and resumed['route']['steps']
