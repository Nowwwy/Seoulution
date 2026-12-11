import assert from 'node:assert/strict';
import test from 'node:test';
import { mapView, SEOUL_CENTER } from './mapView.ts';

const a = { lat: 37.56, lng: 126.98 };
const b = { lat: 37.54, lng: 127.05 };

test('장소가 없으면 서울 중심', () => {
  assert.deepEqual(mapView(null, null), { center: SEOUL_CENTER, zoom: 12, bounds: null });
});

test('한 곳만 고르면 그 장소 중심으로 확대', () => {
  assert.deepEqual(mapView(a, null), { center: a, zoom: 15, bounds: null });
  assert.deepEqual(mapView(null, b), { center: b, zoom: 15, bounds: null });
});

test('두 곳이면 둘 다 들어가는 범위', () => {
  const view = mapView(a, b);
  assert.deepEqual(view.bounds, { north: 37.56, south: 37.54, east: 127.05, west: 126.98 });
  assert.equal(view.zoom, null);
});

test('같은 좌표면 범위 대신 확대', () => {
  assert.deepEqual(mapView(a, { ...a }), { center: a, zoom: 15, bounds: null });
});
