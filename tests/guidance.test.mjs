import test from 'node:test';
import assert from 'node:assert/strict';
import { demoRoute, demoBusRoute, demoObservation } from '../server/providers/demo.mjs';
import { createStore } from '../src/shared/store.js';
import { validateRoute, validateObservation } from '../src/shared/contracts.js';
import { guidanceLocations, adjacencyFor, remainingMinutes, bilingualName } from '../src/shared/guidance.js';
import { chooseAdjacent, verifyPhoto, confirmedCurrentLocation, verifyBusStop } from '../src/features/recognition/verification.js';
import { buildQuestion } from '../src/features/mobile/questions.js';
import { guidanceDictionaries } from '../src/features/mobile/guidance-copy.js';
import { renderApp } from '../src/features/mobile/views.js';

function journey(language='en',route=demoRoute({})) { const store=createStore(language);store.setRoute(validateRoute(route));return store; }
test('display choice confirms direction without pretending to confirm current station',()=>{
  const store=journey(), initial=guidanceLocations(store.get());
  assert.equal(initial.current.name.ko,'명동'); assert.equal(initial.next.name.ko,'충무로');
  assert.deepEqual(adjacencyFor(store.get()).neighbors.map(n=>n.name.ko),['충무로','회현']);
  store.recordDirection(chooseAdjacent(store.get(),'chungmuro'));
  assert.equal(store.get().direction.status,'correct');
  assert.equal(guidanceLocations(store.get()).current.name.ko,'명동');
  assert.equal(guidanceLocations(store.get()).currentSource,'route');
  store.update({boarded:true});store.recordDirection(chooseAdjacent(store.get(),'hoehyeon'));
  assert.equal(store.get().direction.status,'wrong');
  assert.equal(guidanceLocations(store.get()).next.name.ko,'회현');
  assert.equal(guidanceLocations(store.get()).nextSource,'sign');
  assert.equal(remainingMinutes(store.get()),null);
  store.alight();assert.equal(store.get().stepIndex,0);assert.equal(store.get().recoveryRequired,true);
  assert.equal(remainingMinutes(store.get()),null);
});
test('unknown adjacent station, wrong line and missing provenance cannot produce confident directions',()=>{
  for(const mutate of [s=>delete s.adjacencies,s=>s.adjacencies[0].verified=false,s=>s.adjacencies[0].line='2',s=>s.adjacencies[0].stationId='other',s=>s.adjacencies[0].neighbors[1]=s.adjacencies[0].neighbors[0]]) {
    const route=demoRoute({});mutate(route.steps[0]);
    const state={...journey().get(),route};
    assert.equal(adjacencyFor(state),null);
    assert.equal(chooseAdjacent(state,'chungmuro').status,'uncertain');
    assert.equal(verifyPhoto(state,{text:'충무로',nextStops:['충무로'],confidence:1,context:'onboard'}).status,'uncertain');
  }
  assert.equal(chooseAdjacent(journey().get(),'not-listed').status,'uncertain');
});
test('current station becomes sign-confirmed only from an explicit current-station observation',()=>{
  const store=journey(), observation=validateObservation(demoObservation({demoCase:'correct',step:'ride-4'}));
  const nextOnly={...observation};delete nextOnly.currentStation;
  assert.equal(confirmedCurrentLocation(store.get(),nextOnly),null);
  const confirmed=confirmedCurrentLocation(store.get(),observation);
  store.recordDirection(verifyPhoto(store.get(),observation),confirmed);
  assert.equal(guidanceLocations(store.get()).currentSource,'sign');
  assert.equal(guidanceLocations(store.get()).current.name.ko,'명동');
  assert.equal(confirmedCurrentLocation(store.get(),{...observation,confidence:.4}),null);
  assert.equal(verifyPhoto(store.get(),{...observation,line:'2'}).status,'uncertain');
});
test('ride progress, transfer and changing language preserve destination and appropriate neighboring stations',()=>{
  const store=journey('ja');store.update({boarded:true});store.progressRide();
  assert.equal(guidanceLocations(store.get()).current.name.ko,'충무로');
  assert.deepEqual(adjacencyFor(store.get()).neighbors.map(n=>n.name.ko),['동대문역사문화공원','명동']);
  assert.equal(remainingMinutes(store.get()),25);
  const id=store.get().route.id;
  store.update({tab:'help',language:'zh'});store.update({tab:'journey'});
  assert.equal(store.get().stopIndex,1);assert.equal(store.get().boarded,true);assert.equal(store.get().route.id,id);
  assert.equal(store.get().route.steps.at(-1).to.name.ko,'성수');
  store.progressRide();store.alight();assert.equal(store.get().stepIndex,1);
  const places=guidanceLocations(store.get());
  assert.notEqual(places.current.id,places.next.id);assert.match(places.next.name.ko,/2호선 승강장/);
  store.advance();assert.equal(store.get().stepIndex,2);assert.equal(adjacencyFor(store.get()).neighbors[0].name.ko,'신당');
});
test('a reached final station leads to alighting or transfer, never another next-train station',()=>{
  const store=journey();store.update({boarded:true});store.progressRide();store.progressRide();
  const places=guidanceLocations(store.get());
  assert.equal(places.current.id,'ddp');
  assert.equal(places.atRideEnd,true);
  assert.equal(places.next.id,'ddp-line2-platform');
  assert.equal(buildQuestion(store.get(),'current').kind,'alight');
  assert.equal(buildQuestion(store.get(),'next').kind,'transferPlatform');
  store.update({stepIndex:3,stopIndex:0,boarded:false});assert.equal(remainingMinutes(store.get()),0);
});
test('Korean questions and translations change together for current/next positions and movement phases',()=>{
  for(const language of ['ko','en','ja','zh']) {
    const store=journey(language), a=buildQuestion(store.get(),'current'),b=buildQuestion(store.get(),'next');
    assert.match(a.korean,/명동/);assert.match(b.korean,/충무로/);assert.notEqual(a.kind,b.kind);
    if(language==='ko') assert.equal(a.translation,null);
    else {assert.ok(a.translation);assert.notEqual(a.translation,b.translation);assert.ok(!a.translation.includes('{'));}
    store.update({boarded:true});assert.equal(buildQuestion(store.get(),'current').kind,'ride');
    store.progressRide();assert.equal(buildQuestion(store.get(),'next').kind,'transfer');
    store.progressRide();store.alight();
    assert.equal(buildQuestion(store.get(),'current').kind,'transfer');
    assert.notEqual(buildQuestion(store.get(),'current').korean,buildQuestion(store.get(),'next').korean);
    store.update({stepIndex:3,stopIndex:0,location:store.get().route.steps[3].from});
    assert.equal(buildQuestion(store.get()).kind,'exit');
  }
  for(const l of ['en','ja','zh']) assert.deepEqual(Object.keys(guidanceDictionaries[l]),Object.keys(guidanceDictionaries.ko));
});
test('bus stop matching requires verified numbers and keeps unknowns uncertain; GPS alerts render in bus direction view',()=>{
  const store=journey('en',demoBusRoute());
  assert.equal(verifyBusStop(store.get(),'02149').status,'uncertain');
  const step=store.get().route.steps[0];
  // Synthetic provider contract for a unit test, never shipped as verified route data.
  step.stopVerification={verified:true,sourceUrl:'https://provider.example/verified-stop',boardingStopId:'12345',oppositeStopIds:['12346']};
  assert.equal(verifyBusStop(store.get(),'12-345').status,'correct');
  assert.equal(verifyBusStop(store.get(),'12346').status,'wrong');
  assert.equal(verifyBusStop(store.get(),'12347').status,'uncertain');
  store.update({boarded:true,tab:'scan',offRoute:true});
  assert.equal(verifyBusStop(store.get(),'12345').status,'uncertain');
  const html=renderApp(store.get(),{mode:'service'},{origin:'',destination:''},null);
  assert.ok(html.includes('GPS'));assert.ok(html.includes('Your location appears away from the route'));
});
test('foreign names include Korean and actual services do not invent remaining time',()=>{
  const route=demoRoute({}),store=journey('en',route);
  assert.equal(bilingualName(route.steps[0].from.name,'en'),'Myeongdong · 명동');
  assert.equal(bilingualName(route.steps[0].from.name,'ko'),'명동');
  delete route.steps[2].durationMinutes;assert.equal(remainingMinutes(store.get()),null);
  const html=renderApp(store.get(),{mode:'service'},{origin:'',destination:''},null);
  assert.ok(html.includes('Estimate unavailable'));assert.ok(html.includes('lang="ko">명동'));
});
