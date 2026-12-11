import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../src/shared/store.js';
import {demoRoute} from '../server/providers/demo.mjs';
import {journeyProgress,routeDiagram,renderMiniRoute,renderJourneyProgress} from '../src/features/mobile/mini-route.js';
const setup=()=>{const s=createStore();s.setRoute(demoRoute({}));return s;};
test('journey buddy reflects confirmed sectors, never GPS previews or boarding as completed travel',()=>{
 const s=setup();assert.equal(journeyProgress(s.get()).percent,0);s.completeSector();assert.equal(journeyProgress(s.get()).percent,0);s.update({timelineFocusIndex:1});assert.equal(journeyProgress(s.get()).percent,0);
 s.completeSector();assert.equal(journeyProgress(s.get()).percent,25);s.undoSector();assert.equal(journeyProgress(s.get()).percent,0);
 s.completeSector();s.completeSector();s.completeSector();s.completeSector();s.completeSector();assert.equal(journeyProgress(s.get()).percent,100);
 assert.ok(renderJourneyProgress(s.get()).includes('aria-valuenow="100"'));
});
test('compact overview joins both lines at the same transfer station and tracks actual guidance position',()=>{
 const s=setup();const view=routeDiagram(s.get());assert.equal(view.nodes.length,9);assert.equal(view.nodes.filter(n=>n.place.id==='ddp').length,1);assert.equal(view.nodes[2].transfer,true);assert.equal(view.nodes[2].outgoing,'#25a66a');
 assert.deepEqual(view.nodes.map(n=>n.place.name.ko),['명동','충무로','동대문역사문화공원','신당','상왕십리','왕십리','한양대','뚝섬','성수']);
 s.completeSector();s.completeSector();assert.equal(routeDiagram(s.get()).currentIndex,2);
 s.completeSector();s.completeSector();s.progressRide();assert.equal(routeDiagram(s.get()).currentIndex,3);
 s.update({recoveryRequired:true,location:null});assert.equal(routeDiagram(s.get()).currentIndex,-1);
});
test('mini route keeps unknown intermediate stops unknown, localizes names and escapes provider content',()=>{
 const s=setup();delete s.get().route.steps[2].stops;const view=routeDiagram(s.get());assert.equal(view.missing,true);assert.ok(!view.nodes.some(n=>n.place.name.ko==='왕십리'));
 for(const language of ['ko','en','ja','zh']) {s.update({language});const html=renderMiniRoute(s.get());assert.ok(html.includes('data-swipe-ignore'));assert.ok(html.includes('data-action="itinerary"'));assert.ok(html.includes(s.get().route.steps[0].from.name[language]));}
 s.get().route.steps[0].stops[1].name.ko='<img onerror=bad>';s.update({language:'ko'});const html=renderMiniRoute(s.get());assert.ok(!html.includes('<img onerror=bad>'));assert.ok(html.includes('&lt;img'));
});
