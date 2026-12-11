import test from 'node:test';
import assert from 'node:assert/strict';
import { demoRoute, demoObservation } from '../server/providers/demo.mjs';
import { validateRoute, validateObservation } from '../src/shared/contracts.js';
import { judgeDirection } from '../src/features/recognition/direction.js';
import { assessPosition, distanceToRoute } from '../src/features/navigation/gps.js';
import { createStore } from '../src/shared/store.js';
import { dictionaries } from '../src/features/mobile/i18n.js';
import { renderApp } from '../src/features/mobile/views.js';

const route = demoRoute({}), step = route.steps[0];
test('demo route validates and uses the same multilingual contract throughout', () => {
  assert.equal(validateRoute(route), route);
  assert.deepEqual(route.steps.map(s => s.kind), ['ride', 'transfer', 'ride', 'arrive']);
  assert.equal(route.steps.at(-1).to.name.en, 'Seongsu');
  assert.throws(() => validateRoute({ ...route, steps: [{ ...step, geometry: [[999, 0], [0,0]] }] }));
});
test('direction requires next station evidence and returns correct/wrong/uncertain', () => {
  for (const status of ['correct','wrong','uncertain']) {
    const observation = validateObservation(demoObservation({ demoCase: status }));
    assert.equal(judgeDirection(observation, step, true).status, status);
  }
  assert.equal(judgeDirection({ text: '4호선', nextStops: [], confidence: 1, context: 'platform' }, step, false).status, 'uncertain');
  assert.equal(judgeDirection({ text: '', nextStops: ['Chungmuro','Hoehyeon'], confidence: 1, context: 'onboard' }, step, true).status, 'uncertain');
  assert.equal(judgeDirection({ text: '', nextStops: ['충무로'], confidence: 0.7, context: 'onboard' }, step, true).status, 'uncertain');
  assert.equal(judgeDirection({ text: '', nextStops: ['충무로'], confidence: 1, context: 'platform' }, step, true).status, 'uncertain');
  assert.equal(judgeDirection({ text: '', nextStops: ['충무로'], confidence: 1, context: 'onboard' }, route.steps[1], true).status, 'uncertain');
});
test('GPS distinguishes distance, weak accuracy, stale fixes and malformed positions', () => {
  const now = Date.now();
  const p = { coordinates: step.from.coordinates, accuracy: 15, timestamp: now };
  assert.ok(distanceToRoute(p.coordinates, step.geometry) < 1);
  assert.equal(assessPosition(p, step.geometry, now), 'on-route');
  assert.equal(assessPosition({ ...p, coordinates: [127.1, 37.6] }, step.geometry, now), 'off-route');
  for (const patch of [{ accuracy: 500 }, { timestamp: now - 31000 }, { timestamp: undefined }, { coordinates: [NaN,0] }, { coordinates: [999,0] }]) assert.equal(assessPosition({ ...p, ...patch }, step.geometry, now), 'uncertain');
});
test('shared state resets boarding and recognition on step changes, keeps language', () => {
  const store = createStore('ja');
  store.setRoute(route);
  store.update({ boarded: true, direction: { status: 'wrong' } });
  store.advance();
  assert.equal(store.get().language, 'ja');
  assert.equal(store.get().boarded, false);
  assert.equal(store.get().direction, null);
  assert.equal(store.get().stepIndex, 1);
  assert.equal(store.get().location.id, 'ddp');
  store.setRoute(demoRoute({ originCoordinates: [127.02,37.58] }));
  assert.equal(store.get().stepIndex, 0);
  assert.equal(store.get().route.steps[0].kind, 'walk');
});
test('all four languages have complete dictionaries and render every screen', () => {
  for (const language of ['ko','en','ja','zh']) {
    assert.deepEqual(Object.keys(dictionaries[language]).sort(), Object.keys(dictionaries.ko).sort());
    const store = createStore(language); store.setRoute(route);
    for (const tab of ['journey','scan','help']) {
      const html = renderApp({ ...store.get(), tab }, { mode: 'service' }, { origin: '명동', destination: '성수' }, null);
      assert.ok(html.includes('<main'));
      assert.ok(!html.includes('data-action="sim-'));
      assert.ok(!html.includes('data-action="sample-'));
      assert.ok(!html.includes('demo-badge'));
      assert.ok(!html.includes('demo-note'));
      assert.ok(!html.includes('demo-tools'));
      assert.ok(!html.includes('sample-board'));
    }
  }
});
test('alighting after a wrong direction never pretends to have reached the planned transfer', () => {
  const store = createStore('en'); store.setRoute(route);
  store.update({ boarded: true, direction: { status: 'wrong' } });
  store.alight();
  assert.equal(store.get().stepIndex, 0);
  assert.equal(store.get().boarded, false);
  assert.equal(store.get().location, null);
  assert.equal(store.get().recoveryRequired, true);
  store.advance(); assert.equal(store.get().stepIndex, 0);
  store.setRoute(route);
  store.update({ boarded: true }); store.alight();
  assert.equal(store.get().stepIndex, 0);
  store.progressRide(); store.progressRide(); store.alight();
  assert.equal(store.get().stepIndex, 1);
  assert.equal(store.get().location.id, 'ddp');
});
test('untrusted provider names and recognized text are escaped in the view', () => {
  const store = createStore('en'); store.setRoute(route);
  store.update({ tab: 'scan', direction: { status: 'uncertain', observation: { text: '<img src=x onerror=alert(1)>' } } });
  const html = renderApp(store.get(), { mode: 'service' }, { origin: '"><script>', destination: '성수' }, null);
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('&lt;img src=x'));
});
