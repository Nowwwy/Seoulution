import assert from 'node:assert/strict';
import test from 'node:test';
import { GPS_OPTIONS, statusFromError, toLocationFix } from './geolocation.ts';
import { distanceToRoute, initialDeviation, measure } from './navigation.ts';
import type { Deviation, Geometry } from './navigation.ts';

// 직접 만든 가상 좌표만 사용한다.
const position = (lat: number, lng: number, accuracy: number, timestamp: number) => ({ coords: { latitude: lat, longitude: lng, accuracy }, timestamp });

test('watchPosition 권장 옵션', () => {
  assert.deepEqual(GPS_OPTIONS, { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 });
});

test('GPS 위치를 LocationFix로 변환하고 잘못된 값은 버린다', () => {
  assert.deepEqual(toLocationFix(position(37.5, 127, 12, 1000)), {
    coordinate: { lat: 37.5, lng: 127 }, accuracyMeters: 12, timestampMs: 1000, source: 'GPS',
  });
  assert.equal(toLocationFix(position(Number.NaN, 127, 12, 1000)), null);
  assert.equal(toLocationFix(position(95, 127, 12, 1000)), null);
  assert.equal(toLocationFix(position(37.5, 127, -1, 1000)), null);
  assert.equal(toLocationFix(position(37.5, 127, 5, Number.NaN)), null);
});

test('권한 거부·수신 불가·시간 초과를 구분한다', () => {
  assert.equal(statusFromError(1), 'DENIED');
  assert.equal(statusFromError(2), 'UNAVAILABLE');
  assert.equal(statusFromError(3), 'TIMEOUT');
});

// 동서 방향 가상 경로. 위도 1도 ≈ 111,195m 이므로 북쪽으로 meters만큼 떨어진 점을 만든다.
const route: Geometry = { type: 'LineString', coordinates: [[127.0, 37.5], [127.01, 37.5]] };
const north = (meters: number) => ({ lat: 37.5 + meters / 111195, lng: 127.005 });

function walk(points: [number, number, number][]): Deviation[] {
  let state = initialDeviation;
  return points.map(([meters, accuracy, time]) => {
    const fix = toLocationFix(position(north(meters).lat, north(meters).lng, accuracy, time))!;
    state = measure(state, distanceToRoute(fix.coordinate, route), fix.accuracyMeters, fix.timestampMs, time);
    return state;
  });
}

test('GPS 시나리오: 69m는 정상, 오차를 감안해 70m를 넘는 첫 측정은 의심, 2초 간격 3회면 이탈 확정', () => {
  assert.equal(walk([[69, 10, 1000]])[0].phase, 'ON_ROUTE');
  const states = walk([[81, 10, 1000], [82, 10, 3000], [90, 10, 5000]]);
  assert.deepEqual(states.map((s) => s.phase), ['SUSPECT', 'SUSPECT', 'OFF_ROUTE']);
});

test('GPS 정확도가 30m보다 나쁘면 120m여도 확정하지 않는다', () => {
  const states = walk([[120, 80, 1000], [120, 80, 3000], [120, 80, 5000]]);
  assert.ok(states.every((s) => s.phase === 'ON_ROUTE' && s.uncertain));
});

test('이탈 확정 후 45m 이하 2회면 경로 복귀', () => {
  const states = walk([[100, 10, 1000], [100, 10, 3000], [100, 10, 5000], [50, 10, 7000], [34, 10, 9000], [30, 10, 11000]]);
  assert.deepEqual(states.map((s) => s.phase), ['SUSPECT', 'SUSPECT', 'OFF_ROUTE', 'OFF_ROUTE', 'OFF_ROUTE', 'ON_ROUTE']);
});
