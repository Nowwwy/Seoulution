import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distanceToRoute, initialDeviation, measure } from './navigation.ts';

test('70 m inclusive, three samples and two recovery samples', () => {
  let state = measure(initialDeviation, 69, 10, 0, 0);
  assert.equal(state.phase, 'ON_ROUTE');
  state = measure(state, 70, 10, 2000, 2000);
  assert.equal(state.phase, 'SUSPECT');
  state = measure(state, 71, 10, 4000, 4000);
  state = measure(state, 70, 10, 6000, 6000);
  assert.equal(state.phase, 'OFF_ROUTE');
  state = measure(state, null, 80, 8000, 8000);
  assert.equal(state.phase, 'OFF_ROUTE');
  state = measure(state, 45, 10, 10000, 10000);
  state = measure(state, 45, 10, 12000, 12000);
  assert.equal(state.phase, 'ON_ROUTE');
});

test('disconnected lines do not create a segment across the gap', () => {
  const distance = distanceToRoute({ lat: 37.5, lng: 127 }, {
    type: 'MultiLineString',
    coordinates: [[[126.98, 37.5], [126.99, 37.5]], [[127.01, 37.5], [127.02, 37.5]]],
  });
  assert.ok(distance !== null && distance > 800);
});
