import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RoutePlan } from './routeView.ts';
import { mapLines } from './routeView.ts';
import { assessPosition, distanceToPlan, distanceToRoute, initialDeviation, measure } from './navigation.ts';

test('70 m inclusive, three samples and two recovery samples', () => {
  let state = measure(initialDeviation, 69, 10, 0, 0);
  assert.equal(state.phase, 'ON_ROUTE');
  state = measure(state, 80, 10, 2000, 2000);
  assert.equal(state.phase, 'SUSPECT');
  state = measure(state, 81, 10, 4000, 4000);
  state = measure(state, 80, 10, 6000, 6000);
  assert.equal(state.phase, 'OFF_ROUTE');
  state = measure(state, null, 80, 8000, 8000);
  assert.equal(state.phase, 'OFF_ROUTE');
  state = measure(state, 35, 10, 10000, 10000);
  state = measure(state, 35, 10, 12000, 12000);
  assert.equal(state.phase, 'ON_ROUTE');
});

test('disconnected lines do not create a segment across the gap', () => {
  const distance = distanceToRoute({ lat: 37.5, lng: 127 }, {
    type: 'MultiLineString',
    coordinates: [[[126.98, 37.5], [126.99, 37.5]], [[127.01, 37.5], [127.02, 37.5]]],
  });
  assert.ok(distance !== null && distance > 800);
});

test('an uncertainty circle crossing 70 m is held; duplicate, stale and poor GPS cannot confirm departure', () => {
  let s = measure(initialDeviation, 75, 10, 1000, 1000);
  assert.ok(s.uncertain);
  s = measure(s, 100, 10, 3000, 3000);
  assert.equal(measure(s, 100, 10, 3000, 3000), s);
  assert.equal(measure(s, 100, 10, 2000, 3000), s);
  assert.equal(measure(s, 100, 10, 5000, 16000).count, 0);
  assert.equal(measure(s, 100, 50, 6000, 6000).count, 0);
  assert.equal(measure(s, 100, 10, 30000, 30000).count, 1);
});

test('unknown walking geometry and approximate stop links cannot trigger a false alert', () => {
  const origin = {lng:127,lat:37};
  const transfer = {lng:127.003,lat:37.003};
  const leg = {mode:'BUS',stations:[],geometryStatus:'VERIFIED',geometry:{type:'LineString',coordinates:[[127.003,37.003],[127.010,37.003]]}};
  const plan = {legs:[{mode:'WALK',geometry:null,stations:[],start:origin,end:transfer,distanceMeters:650}, leg]} as unknown as RoutePlan;
  assert.deepEqual(assessPosition(origin,plan,7),{distance:0, detail:'origin'});
  assert.deepEqual(assessPosition({lng:127.0015,lat:37.0015},plan,7),{distance:null,detail:'walkGap'});
  const walk = mapLines(plan).find(line=>line.mode==='WALK');
  assert.deepEqual(walk, {mode:'WALK', color:'#576879', label:null, approximate:true, path:[[127,37],[127.003,37.003]]});
  assert.ok((distanceToPlan({lng:127.007,lat:37.003},plan,8) ?? 999) < 1);
  assert.ok((distanceToPlan({lng:127.02,lat:37.02},plan,8) ?? 0) > 70);
  const schematic = {legs:[{...leg, geometryStatus:'UNAVAILABLE',geometry:null,stations:[
    {coordinate:origin},{coordinate:transfer},{coordinate:null},{coordinate:origin}]}]} as unknown as RoutePlan;
  assert.ok(mapLines(schematic)[0].approximate);
  assert.equal(mapLines(schematic)[0].path.length,2);
  assert.equal(distanceToPlan(origin,schematic,5),null);
});

test('GPS in a missing section of a real route stays uncertain', () => {
  const g = {type:'MultiLineString',coordinates:[[[127,37],[127.001,37]],[[127.006,37],[127.008,37]]]};
  const plan = {legs:[{geometry:g,geometryStatus:'VERIFIED',mode:'SUBWAY'}]} as unknown as RoutePlan;
  assert.equal(distanceToPlan({lat:37,lng:127.0035},plan,5),null);
});

test('a fresh first Jongno-area fix well away from the selected route triggers a stationary start alert', () => {
  for (const accuracy of [8, 120, 360]) {
    const state = measure(initialDeviation, 1500, accuracy, 2000, 2000);
    assert.equal(state.phase, 'OFF_ROUTE');
    assert.ok(!state.uncertain);
    assert.equal(measure(state, 1500, accuracy, 2000, 2000), state);
  }
  for (const [d, a, time, now] of [[1500, 800, 10, 10], [1500, 10, 0, 15000], [7500, 2000, 10, 10]]) {
    assert.ok(measure(initialDeviation, d, a, time, now).uncertain);
  }
});

test('detailed walking streets render as solid and use the bends for deviation checks', () => {
  const path: [number, number][] = [[127,37],[127.004,37],[127.004,37.004]];
  const plan = {origin:{lng:127,lat:37},legs:[{mode:'WALK',geometryStatus:'VERIFIED',
    geometry:{type:'MultiLineString',coordinates:[path.slice(0,2),path.slice(1)]},stations:[]}]} as unknown as RoutePlan;
  assert.ok(mapLines(plan).every(line => line.mode === 'WALK' && !line.approximate));
  assert.deepEqual(assessPosition({lng:127.004,lat:37},plan,4), {distance:0,detail:null});
  assert.deepEqual(assessPosition({lng:127,lat:37},plan,7), {distance:0,detail:'origin'});
  assert.ok((distanceToPlan({lng:127.002,lat:37.002},plan,4) ?? 0) > 70);
});
