import test from 'node:test';
import assert from 'node:assert/strict';
import {demoRoute} from '../server/providers/demo.mjs';
import {createStore} from '../src/shared/store.js';
import {guidanceMilestone,renderItinerary,itineraryText} from '../src/features/mobile/itinerary.js';
import {guidancePanel} from '../src/features/mobile/guidance-ui.js';
const setup=()=>{const store=createStore();store.setRoute(demoRoute({}));return store;};
test('main guidance highlights transfer or alighting station instead of intermediate stations',()=>{
 const s=setup();assert.equal(guidanceMilestone(s.get()).place.id,'ddp');assert.equal(guidanceMilestone(s.get()).label,'nextTransfer');
 s.update({stepIndex:2});assert.equal(guidanceMilestone(s.get()).place.id,'seongsu');assert.equal(guidanceMilestone(s.get()).label,'alightPosition');
 const html=guidancePanel(s.get(),{mode:'demo'});const primary=html.slice(html.indexOf('guidance-locations'),html.indexOf('guidance-progress'));
 assert.ok(primary.includes('성수'));assert.ok(!primary.includes('신당'));
 assert.equal(s.get().stopIndex,0);assert.equal(s.get().boarded,false);
});
test('DDP to Seongsu keeps seven ordered stations inside a collapsible ride, with progress and bilingual names',()=>{
 const s=setup();s.update({stepIndex:2,boarded:true});s.progressRide();
 const html=renderItinerary(s.get(),{expandedLegs:{0:false,2:true}});
 const line=html.slice(html.indexOf('data-route-leg="2"'));
 let last=-1;for(const station of ['동대문역사문화공원','신당','상왕십리','왕십리','한양대','뚝섬','성수']) {const i=line.indexOf(station,last+1);assert.ok(i>last);last=i;}
 assert.ok(line.includes('6개 역 이동'));assert.ok(line.includes('aria-current="location"'));assert.ok(line.includes('현재 위치 · 안내 경로 기준'));
 assert.match(html,/data-route-leg="0" ><summary/);assert.match(html,/data-route-leg="2" open/);
 s.update({language:'en'});const english=renderItinerary(s.get());assert.ok(english.includes('Sangwangsimni'));assert.ok(english.includes('상왕십리'));assert.ok(english.includes('6 stops'));
 assert.equal(s.get().stopIndex,1);
});
test('station list never invents intermediate stops and all four languages support journey controls',()=>{
 const s=setup();delete s.get().route.steps[2].stops;s.update({stepIndex:2});
 for(const language of ['ko','en','ja','zh']) {s.update({language});const html=renderItinerary(s.get());assert.ok(html.includes(itineraryText(language,'noStops')));assert.ok(!html.includes('상왕십리'));assert.ok(html.includes(itineraryText(language,'stops')));}
});
