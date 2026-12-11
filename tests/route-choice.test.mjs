import test from 'node:test';
import assert from 'node:assert/strict';
import { demoRoute, demoBusRoute } from '../server/providers/demo.mjs';
import { renderJourney } from '../src/features/mobile/journey.js';
import { createStore } from '../src/shared/store.js';

const config = {mode: 'demo'};
const draft = {origin: '명동', destination: '성수'};

test('a single result appears above the form and requires selection in every supported language', () => {
  for (const [language, heading] of Object.entries({ko: '안내할 경로 선택', en: 'Choose a route to start', ja: '案内する経路を選択', zh: '选择路线以开始导航'})) {
    const state = createStore(language).get();
    const html = renderJourney(state, config, draft, {routeChoices: {options: [demoRoute({})]}});
    assert.ok(html.includes(heading));
    assert.ok(html.indexOf('id="route-choices"') < html.indexOf('id="route-form"'));
    assert.match(html, /data-route-option="0"/);
    assert.doesNotMatch(html, /guidance-mode|sector-card/);
    assert.match(html, /27/);
  }
});

test('the picker shows each candidate’s own lines, transfer count, duration and supplied fare', () => {
  const rail = demoRoute({}), bus = demoBusRoute();
  bus.summary = {totalMinutes: 32, transfers: 0, fare: 1500};
  const state = createStore('en');
  const options = [rail, bus];
  const html = renderJourney(state.get(), config, draft, {routeChoices: {options}});
  assert.match(html, /Line 4 → .* → Line 2/);
  assert.match(html, /1 transfer</);
  assert.match(html, /Bus 507/);
  assert.match(html, /32 min/);
  assert.match(html, /no transfers · ₩1,500/);
  state.setRoute(bus);
  const active = renderJourney(state.get(), config, draft);
  assert.match(active, /guidance-mode/);
  assert.match(active, /Selected route details/);
  assert.doesNotMatch(active, /id="route-choices"|data-route-option|Line 4/);
});

test('pausing, failing to find replacements and resuming keeps the selected journey and its original destination', () => {
  const store = createStore('en'), route = demoRoute({});
  const destination = {destination:'Original stop', destinationCoordinates:[127.055,37.544], destinationSource:'osm'};
  store.setRoute(route, destination);
  store.update({boarded:true, stopIndex:1, offRoute:true, deviationDialog:true, deviation:{phase:'OFF_ROUTE'}});
  const saved = store.get();
  store.planRoute();
  const gps = {status:'tracking',position:{coordinates:[127.01,37.54]}};
  store.update({language:'ko',gps,error:'errorNoRoute'});
  const planner = renderJourney(store.get(), config, draft, {canResumeRoute:true});
  assert.match(planner, /data-action="cancel-route-choices"/);
  assert.doesNotMatch(planner, /guidance-mode/);
  store.resumeRoute(saved);
  assert.equal(store.get().route, route);
  assert.equal(store.get().stopIndex, 1);
  assert.equal(store.get().boarded, true);
  assert.equal(store.get().destinationRequest, destination);
  assert.equal(store.get().language, 'ko');
  assert.equal(store.get().gps, gps);
  assert.equal(store.get().offRoute, true);
  assert.equal(store.get().deviationDialog, false);
  assert.equal(store.get().error, null);
});

test('the camera receives the provider station order on a direct ODsay rail leg',async()=>{
  const {normalizePath}=await import('../server/providers/odsay.mjs');
  const {photoContext}=await import('../src/features/recognition/photo-card.js');
  const leg={trafficType:1,startName:'Myeongdong',startNameKor:'명동',endName:'Chungmuro',endNameKor:'충무로',
    startX:126.98,startY:37.56,endX:126.99,endY:37.56,lane:[{name:'수도권 4호선'}],
    passStopList:{stations:[{stationName:'Myeongdong',stationNameKor:'명동'},{stationName:'Chungmuro',stationNameKor:'충무로'}]}};
  const route=normalizePath({info:{totalTime:3},subPath:[leg]},
    {origin:'명동',destination:'충무로',originCoordinates:[126.98,37.56],destinationCoordinates:[126.99,37.56]});
  const index=route.steps.findIndex(step=>step.kind==='ride');
  assert.deepEqual(photoContext({route,stepIndex:index,stopIndex:0,language:'ko'}).leg.stops,['명동','충무로']);
});
