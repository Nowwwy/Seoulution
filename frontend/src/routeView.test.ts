import assert from 'node:assert/strict';
import test from 'node:test';
import { messagesFor } from './i18n.ts';
import { describeLeg, describeRoute, errorCode } from './routeView.ts';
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
