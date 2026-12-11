// 경로 담당 테스트: 70m 이탈 상태 머신, ODsay 어댑터. 모두 직접 만든 가상 데이터만 사용한다(실제 공급자 응답 없음).
import test from 'node:test';
import assert from 'node:assert/strict';
import { measureDeviation, initialDeviation, distanceToRoute, DEVIATION } from '../src/features/navigation/gps.js';
import { validateRoute } from '../src/shared/contracts.js';
import { createOdsayClient, createOdsayRouteProvider, normalizePath, attachLaneGeometry, retryAfterSeconds } from '../server/providers/odsay.mjs';

// 위도 37.5에서 동서로 뻗은 가상 직선 구간. 북쪽으로 d m 떨어진 점을 만든다.
const LAT = 37.5, M_PER_DEG = 111320;
const step = { id: 's', kind: 'walk', geometryStatus: 'VERIFIED', geometry: [[127.0, LAT], [127.01, LAT]] };
const at = meters => [127.005, LAT + meters / M_PER_DEG];
const T0 = 1_800_000_000_000;
function run(distances, { accuracy = 10, interval = 2000, startPhase } = {}) {
  let state = startPhase ? { ...initialDeviation, phase: startPhase } : initialDeviation;
  const phases = [];
  distances.forEach((d, i) => {
    const timestamp = T0 + i * interval;
    state = measureDeviation(state, { coordinates: at(d), accuracy, timestamp }, step, timestamp);
    phases.push(state.phase);
  });
  return { state, phases };
}

test('distance is the shortest distance to any segment, in meters', () => {
  assert.ok(Math.abs(distanceToRoute(at(70), step.geometry) - 70) < 0.5);
  assert.equal(distanceToRoute(at(10), [[127, LAT]]), null);
  assert.equal(distanceToRoute(at(10), [[127, LAT], [127, LAT]]), null); // 중복점만 있는 형상
});

test('NAV01-03: below 70m no alert, first 70m+ SUSPECT, three readings 2s apart OFF_ROUTE', () => {
  assert.deepEqual(run([0, 69, 69.4]).phases, ['ON_ROUTE', 'ON_ROUTE', 'ON_ROUTE']);
  assert.deepEqual(run([70.2]).phases, ['SUSPECT']);
  assert.deepEqual(run([71, 80, 90]).phases, ['SUSPECT', 'SUSPECT', 'OFF_ROUTE']);
});

test('NAV04: weak accuracy never confirms', () => {
  const { phases, state } = run([120, 120, 120, 120], { accuracy: 80 });
  assert.ok(phases.every(p => p === 'ON_ROUTE'));
  assert.equal(state.uncertain, true);
  assert.equal(DEVIATION.maxAccuracyMeters, 30);
});

test('NAV05: a normal reading resets the counter; readings under 2s apart are not counted', () => {
  assert.deepEqual(run([100, 10, 100, 100]).phases, ['SUSPECT', 'ON_ROUTE', 'SUSPECT', 'SUSPECT']);
  assert.equal(run([100, 100, 100, 100], { interval: 1000 }).state.phase, 'SUSPECT'); // 0s,2s만 인정
  assert.equal(run([100, 100, 100, 100, 100], { interval: 1000 }).state.phase, 'OFF_ROUTE'); // 0s,2s,4s
});

test('NAV06: duplicate, reversed, stale and future timestamps are invalid', () => {
  let state = initialDeviation;
  state = measureDeviation(state, { coordinates: at(100), accuracy: 10, timestamp: T0 }, step, T0);
  const same = measureDeviation(state, { coordinates: at(100), accuracy: 10, timestamp: T0 }, step, T0 + 2000);
  assert.equal(same.count, 0);
  const reversed = measureDeviation(state, { coordinates: at(100), accuracy: 10, timestamp: T0 - 5000 }, step, T0 + 2000);
  assert.equal(reversed.uncertain, true);
  const stale = measureDeviation(state, { coordinates: at(100), accuracy: 10, timestamp: T0 + 2000 }, step, T0 + 13000);
  assert.equal(stale.uncertain, true);
  const future = measureDeviation(state, { coordinates: at(100), accuracy: 10, timestamp: T0 + 60000 }, step, T0 + 2000);
  assert.equal(future.uncertain, true);
  // 10초 넘는 공백 뒤에는 처음부터 다시 센다
  let s = run([100, 100]).state;
  s = measureDeviation(s, { coordinates: at(100), accuracy: 10, timestamp: T0 + 2000 + 11000 }, step, T0 + 2000 + 11000);
  assert.equal(s.phase, 'SUSPECT');
  assert.equal(s.count, 1);
});

test('NAV07-08: confirmed state holds above 45m and returns after two readings at 45m or less', () => {
  assert.deepEqual(run([50, 50]).phases.length, 2);
  assert.deepEqual(run([50, 60], { startPhase: 'OFF_ROUTE' }).phases, ['OFF_ROUTE', 'OFF_ROUTE']);
  assert.deepEqual(run([44, 45], { startPhase: 'OFF_ROUTE' }).phases, ['OFF_ROUTE', 'ON_ROUTE']);
  // 확정 상태에서 위치가 불확실해져도 자동 해제하지 않는다
  assert.equal(run([200], { startPhase: 'OFF_ROUTE', accuracy: 200 }).state.phase, 'OFF_ROUTE');
});

test('NAV09: steps without verified geometry are never judged', () => {
  for (const bad of [{ geometryStatus: 'UNAVAILABLE', geometry: null }, { geometryStatus: 'UNMATCHED', geometry: null }, { geometryStatus: 'VERIFIED', geometry: [[127, LAT]] }]) {
    const s = measureDeviation(initialDeviation, { coordinates: at(500), accuracy: 5, timestamp: T0 }, { ...step, ...bad }, T0);
    assert.equal(s.phase, 'ON_ROUTE');
    assert.equal(s.distance, null);
  }
});

test('contract accepts steps without geometry only when marked as such', () => {
  const base = { id: 'r', steps: [{ id: 'a', kind: 'walk', from: { name: n('A'), coordinates: [127, LAT] }, to: { name: n('B'), coordinates: [127.01, LAT] }, title: n('t'), instruction: n('i'), geometry: null, geometryStatus: 'UNAVAILABLE' }] };
  assert.equal(validateRoute(base), base);
  assert.throws(() => validateRoute({ ...base, steps: [{ ...base.steps[0], geometryStatus: undefined }] }));
  assert.throws(() => validateRoute({ ...base, steps: [{ ...base.steps[0], geometryStatus: 'GUESSED' }] }));
});

// ---------- ODsay 어댑터 (가상 응답) ----------
const n = s => ({ ko: s, en: s, ja: s, zh: s });
const input = { origin: '가상 출발', destination: '가상 도착', language: 'en', originCoordinates: [127.0, 37.5], originSource: 'google', destinationCoordinates: [127.05, 37.52], destinationSource: 'google' };
const stations = (names, x0) => ({ stations: names.map((stationName, i) => ({ stationName, x: String(x0 + i * 0.005), y: '37.51' })) });
const syntheticPath = (totalTime, extra = {}) => ({
  pathType: 1, info: { totalTime, payment: 1500, mapObj: '1:2:3:4', ...extra.info },
  subPath: [
    { trafficType: 3, distance: 300, sectionTime: 5 },
    { trafficType: 1, sectionTime: 10, stationCount: 2, way: '가상동', startName: '가상A', endName: '가상C', startX: 127.0, startY: 37.51, endX: 127.01, endY: 37.51, lane: [{ name: '가상1호선' }], passStopList: stations(['가상A', '가상B', '가상C'], 127.0) },
    { trafficType: 3, distance: 0, sectionTime: 0 },
    { trafficType: 2, sectionTime: 8, stationCount: 1, startName: '가상C정류장', endName: '가상D정류장', startX: 127.01, startY: 37.51, endX: 127.02, endY: 37.51, lane: [{ busNo: '999' }], passStopList: stations(['가상C정류장', '가상D정류장'], 127.01) },
    { trafficType: 3, distance: 200, sectionTime: 3 },
  ],
});

test('ODsay path normalizes to the team Route contract without inventing geometry or opposite stations', () => {
  const result = normalizePath(syntheticPath(30), input);
  assert.deepEqual(result.steps.map(s => s.kind), ['walk', 'ride', 'transfer', 'ride', 'walk', 'arrive']);
  const ride = result.steps[1];
  assert.equal(ride.mode, 'SUBWAY');
  assert.deepEqual(ride.expectedNext, [n('가상B')]);
  assert.deepEqual(ride.oppositeNext, []);
  assert.ok(result.steps.every(s => s.geometry === null && s.geometryStatus === 'UNAVAILABLE'));
  assert.equal(result.steps[3].mode, 'BUS');
  assert.equal(result.transfers, 1);
  validateRoute({ id: 'x', steps: result.steps });
  assert.equal(normalizePath({ ...syntheticPath(30), subPath: [{ trafficType: 9 }] }, input), null); // 정의되지 않은 교통 유형
});

test('loadLane geometry attaches only when lanes match rides and sections are continuous', () => {
  const steps = normalizePath(syntheticPath(30), input).steps;
  attachLaneGeometry(steps, [{ section: [{ graphPos: [{ x: 127.0, y: 37.51 }, { x: 127.01, y: 37.51 }] }] }, { section: [{ graphPos: [{ x: 127.01, y: 37.51 }, { x: 127.02, y: 37.51 }] }] }]);
  assert.deepEqual(steps.filter(s => s.kind === 'ride').map(s => s.geometryStatus), ['VERIFIED', 'VERIFIED']);
  const mismatched = normalizePath(syntheticPath(30), input).steps;
  attachLaneGeometry(mismatched, [{ section: [] }]);
  assert.ok(mismatched.filter(s => s.kind === 'ride').every(s => s.geometryStatus === 'UNMATCHED' && s.geometry === null));
  const broken = normalizePath(syntheticPath(30), input).steps;
  attachLaneGeometry(broken, [{ section: [{ graphPos: [{ x: 127.0, y: 37.51 }, { x: 127.001, y: 37.51 }] }, { section: [] }, { graphPos: [{ x: 127.05, y: 37.6 }, { x: 127.06, y: 37.6 }] }] }, { section: [{ graphPos: [{ x: 127.01, y: 37.51 }, { x: 127.02, y: 37.51 }] }] }]);
  assert.equal(broken[1].geometryStatus, 'UNMATCHED');
});

const ok = body => ({ status: 200, headers: {}, text: JSON.stringify(body) });
test('route provider picks the fastest route, checks the compliance flag and keeps the key out of results', async () => {
  let calls = 0, lastUrl;
  const client = createOdsayClient({ apiKey: 'test-only-key', get: async url => { calls++; lastUrl = url; return ok({ result: { path: [syntheticPath(40), syntheticPath(25)] } }); }, sleep: async () => {} });
  const provider = createOdsayRouteProvider({ apiKey: 'test-only-key', googleCoordinatesConfirmed: true, geometryConfirmed: false }, client);
  const route = await provider.route(input);
  assert.equal(route.summary.totalMinutes, 25);
  assert.equal(JSON.stringify(route).includes('test-only-key'), false);
  assert.equal(lastUrl.searchParams.get('SX'), '127');
  assert.equal(calls, 1); // 형상 계약 미확인이면 loadLane을 부르지 않는다
  validateRoute(route);
  const pending = createOdsayRouteProvider({ apiKey: 'k', googleCoordinatesConfirmed: false }, client);
  await assert.rejects(pending.route(input), /COMPLIANCE_PENDING/);
  assert.ok(await pending.route({ ...input, originSource: 'gps', destinationSource: undefined })); // Google 좌표가 없으면 계약 플래그와 무관
  await assert.rejects(provider.route({ ...input, destinationCoordinates: undefined }), /PLACE_NOT_SELECTED/);
});

test('NAV14: client retries only 5xx/network (max 2), never 429/auth, and maps HTTP-200 business errors', async () => {
  const sequence = responses => { let i = 0, calls = 0; return { get: async () => { calls++; const r = responses[Math.min(i++, responses.length - 1)]; if (r instanceof Error) throw r; return r; }, count: () => calls }; };
  const make = seq => createOdsayClient({ apiKey: 'k', get: seq.get, sleep: async () => {} });
  let seq = sequence([{ status: 503, headers: {}, text: '' }, new Error('net'), ok({ result: { path: [] } })]);
  assert.deepEqual((await make(seq).get('searchPubTransPathT', {})).result, { path: [] });
  assert.equal(seq.count(), 3);
  seq = sequence([{ status: 500, headers: {}, text: '' }]);
  await assert.rejects(make(seq).get('searchPubTransPathT', {}), /UPSTREAM_UNAVAILABLE/);
  assert.equal(seq.count(), 3);
  seq = sequence([{ status: 429, headers: { 'retry-after': '30' }, text: '' }]);
  await assert.rejects(make(seq).get('searchPubTransPathT', {}), err => err.code === 'QUOTA_EXCEEDED' && err.retryAfter === 30);
  assert.equal(seq.count(), 1);
  seq = sequence([{ status: 503, headers: { 'retry-after': '120' }, text: '' }]);
  await assert.rejects(make(seq).get('searchPubTransPathT', {}), /UPSTREAM_UNAVAILABLE/);
  assert.equal(seq.count(), 1); // 너무 긴 Retry-After는 기다리지 않고 안내
  seq = sequence([{ status: 401, headers: {}, text: '' }]);
  await assert.rejects(make(seq).get('searchPubTransPathT', {}), /PROVIDER_AUTH_FAILED/);
  assert.equal(seq.count(), 1);
  await assert.rejects(make(sequence([ok({ error: [{ code: '500', message: '[ApiKeyAuthFailed] x' }] })])).get('searchPubTransPathT', {}), /PROVIDER_AUTH_FAILED/);
  await assert.rejects(make(sequence([ok({ error: { code: '-98', msg: 'x' } })])).get('searchPubTransPathT', {}), /NO_ROUTE/);
  await assert.rejects(make(sequence([ok({})])).get('loadLane', {}), /UPSTREAM_UNAVAILABLE/);
  await assert.rejects(make(sequence([ok({})])).get('https://evil.example', {}), /INVALID_INPUT/);
  await assert.rejects(createOdsayClient({ apiKey: '' }).get('loadLane', {}), /SERVICE_NOT_CONFIGURED/);
  assert.equal(retryAfterSeconds('5'), 5);
  assert.equal(retryAfterSeconds(new Date(Date.now() + 3000).toUTCString()) <= 3, true);
});

test('identical concurrent requests share one upstream call', async () => {
  let calls = 0, release;
  const gate = new Promise(r => { release = r; });
  const client = createOdsayClient({ apiKey: 'k', get: async () => { calls++; await gate; return ok({ result: { path: [] } }); } });
  const a = client.get('searchPubTransPathT', { SX: 1 }), b = client.get('searchPubTransPathT', { SX: 1 });
  release();
  await Promise.all([a, b]);
  assert.equal(calls, 1);
  await client.get('searchPubTransPathT', { SX: 1 }); // 완료 후 재요청은 허용(자체 쿨다운 없음)
  assert.equal(calls, 2);
});
