import assert from 'node:assert/strict';
import test from 'node:test';
import { messagesFor } from './i18n.ts';
import { describeLeg, describeRoute, errorCode, mapLegend, mapLines } from './routeView.ts';
import type { RouteLeg, RoutePlan } from './routeView.ts';

// 직접 만든 가짜 구간 데이터만 사용한다.
const base: RouteLeg = {
  legId: 'l', mode: 'WALK', sectionMinutes: 4, distanceMeters: 312.6, startName: null, endName: null,
  lineName: null, directionLabel: null, stationCount: null, stations: [], geometry: null, geometryStatus: 'UNAVAILABLE',
};
const subway: RouteLeg = { ...base, mode: 'SUBWAY', lineName: '가짜선', directionLabel: '가방', startName: '가역', endName: '나역', stationCount: 3, sectionMinutes: 7 };
const ko = messagesFor('ko');
const en = messagesFor('en');

test('한국어 구간 안내 문구', () => {
  assert.equal(describeLeg(base, ko), '도보 313m · 약 4분');
  assert.equal(describeLeg({ ...base, distanceMeters: 0, sectionMinutes: 3 }, ko), '환승 이동 · 약 3분');
  assert.equal(describeLeg(subway, ko), '가짜선 (가방 방면) 가역 → 나역 · 3개 역 · 약 7분');
  assert.equal(describeLeg({ ...base, mode: 'BUS', lineName: '000', startName: '가', endName: '나', stationCount: 2, sectionMinutes: null }, ko),
    '000번 버스 가 → 나 · 2개 정류장');
  assert.equal(describeLeg({ ...base, mode: 'BUS', sectionMinutes: null, distanceMeters: null }, ko), '버스 출발 정류장 → 도착 정류장');
});

test('다른 언어에서도 공급자 역명·노선명은 그대로 두고 문구만 바뀐다', () => {
  assert.equal(describeLeg(subway, en), '가짜선 (toward 가방) 가역 → 나역 · 3 stations · about 7 min');
  assert.equal(describeLeg(subway, messagesFor('ja')), '가짜선（가방方面） 가역 → 나역 · 3駅 · 約7分');
  assert.equal(describeLeg(subway, messagesFor('zh-CN')), '가짜선（开往가방方向） 가역 → 나역 · 3站 · 约7分钟');
  assert.equal(describeLeg({ ...base, distanceMeters: 0, sectionMinutes: 2 }, en), 'Transfer · about 2 min');
});

test('경로 요약은 언어별 문구와 숫자 형식을 쓴다', () => {
  const plan = { totalMinutes: 25, transfers: 0, totalFare: 1500 } as RoutePlan;
  assert.equal(describeRoute(plan, ko, 'ko'), '약 25분 · 환승 없음 · 1,500원');
  assert.equal(describeRoute({ ...plan, transfers: 2, totalFare: null }, ko, 'ko'), '약 25분 · 환승 2회');
  assert.equal(describeRoute({ ...plan, transfers: 1 }, en, 'en'), 'About 25 min · 1 transfer · ₩1,500');
  assert.equal(describeRoute(plan, messagesFor('ja'), 'ja'), '約25分 · 乗り換えなし · 1,500ウォン');
});

test('서버 오류는 code만 쓰고 문구는 번역표에서 가져온다', () => {
  const body = { code: 'COMPLIANCE_PENDING', message: '서버 한국어 문구', retryable: false, provider: 'ODSAY' };
  assert.equal(errorCode(403, body), 'COMPLIANCE_PENDING');
  assert.match(en.errors[errorCode(403, body)], /virtual place/);
  assert.equal(errorCode(403, { ...body, code: 'UNKNOWN_CODE' }), 'GENERIC');
  assert.equal(errorCode(500, null), 'SERVER_DOWN');
  assert.equal(errorCode(422, { detail: [] }), 'BAD_REQUEST');
});

test('임시 접속 오류 후 서버 복구를 확인하고 같은 요청을 한 번 재전송한다', async (t) => {
  const { navigationRequest } = await import('./navigationApi.ts');
  const payload = JSON.stringify({eventId: 'same-event', destination: 'test station'});
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    calls.push(path);
    if (path === '/api/health') return Response.json({status: 'ok'});
    assert.equal(init.body, payload);
    return calls.length === 1 ? new Response('Bad Gateway', {status: 502}) : Response.json({routes: [{}]});
  });
  const result = await navigationRequest('/api/routes/reroute', {method: 'POST', body: payload}, new AbortController().signal);
  assert.equal(result.status, 200);
  assert.deepEqual(calls, ['/api/routes/reroute', '/api/health', '/api/routes/reroute']);
});

test('재탐색 취소와 공급자 한도 오류는 다시 요청하지 않는다', async (t) => {
  const { navigationRequest } = await import('./navigationApi.ts');
  const unavailable = t.mock.method(globalThis, 'fetch', async () => new Response('', {status: 502}));
  const controller = new AbortController();
  await assert.rejects(navigationRequest('/api/routes/reroute', {}, controller.signal, () => controller.abort()), {name: 'AbortError'});
  assert.equal(unavailable.mock.callCount(), 1);
  unavailable.mock.restore();
  const quota = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({code: 'QUOTA_EXCEEDED', message: 'test'}, {status: 429}));
  const result = await navigationRequest('/api/routes/reroute', {}, new AbortController().signal);
  assert.equal(errorCode(result.status, result.body), 'QUOTA_EXCEEDED');
  assert.equal(quota.mock.callCount(), 1);
});

test('환승하는 호선별 색상과 버스 종류, 도보를 지도와 범례에 같은 순서로 반영한다', () => {
  const shape: RouteLeg = {...base, geometryStatus: 'VERIFIED', geometry: {type: 'MultiLineString',
    coordinates: [[[127,37],[127.01,37.01]], [[127.01,37.01],[127.02,37.02]]]}};
  const rail = (name: string, type?: number): RouteLeg => ({...shape, mode: 'SUBWAY', lineName: name,
    lineOptions: type ? [{name, type}] : undefined});
  const bus = (name: string, type: number): RouteLeg => ({...shape, mode: 'BUS', lineOptions: [{name, type}]});
  const legs = [rail('수도권 5호선', 5), shape, rail('수도권 2호선'), rail('9호선', 9), rail('인천 2호선'),
    rail('신분당선'), bus('463',11), bus('2016',12), bus('마포01',3), bus('9401',14), bus('01A',13)];
  const colors = ['#996CAC','#576879','#00A84D','#BDB092','#ED8B00','#D4003B',
    '#2864C8','#369937','#369937','#D63D3C','#E5B520'];
  const lines = mapLines({legs} as RoutePlan);
  assert.deepEqual(lines.map(line => line.color), colors.flatMap(color => [color, color]));
  assert.deepEqual(Array.from(mapLegend(lines).values(), line => line.color), colors);
});

test('여러 버스 후보 중 지도 노선 종류로 색을 정하고 도식화한 구간에서도 유지한다', () => {
  const leg: RouteLeg = {...base, mode: 'BUS', lineName: '2016 / 463', geometryLineType: 11,
    lineOptions: [{name:'2016', type:12}, {name:'463', type:11}],
    stations: [{name:'가', coordinate:{lng:127,lat:37}}, {name:'나',coordinate:{lng:127.1,lat:37.1}}]};
  const line = (leg: RouteLeg) => mapLines({legs:[leg]} as RoutePlan)[0];
  assert.equal(line(leg).label, '463');
  assert.equal(line(leg).color, '#2864C8');
  assert.ok(line(leg).approximate);
  assert.equal(line({...leg, geometryLineType:null}).color, '#369937');
  assert.equal(line({...leg, lineOptions:[{name:'공항버스', type:5, color:'#135173'}]}).color, '#135173');
  assert.equal(line({...leg, lineOptions:[], geometryLineType:null}).color, '#474253');
});
