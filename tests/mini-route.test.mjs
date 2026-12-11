import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../src/shared/store.js';
import {demoRoute} from '../server/providers/demo.mjs';
import {journeyProgress,routeDiagram,renderMiniRoute,renderJourneyProgress} from '../src/features/mobile/mini-route.js';
import {renderRouteDiagram,diagramStates,diagramZoomStops,diagramDimensions} from '../src/features/mobile/route-diagram.js';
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
 for(const language of ['ko','en','ja','zh']) {s.update({language});const html=renderMiniRoute(s.get());assert.ok(html.includes('data-swipe-ignore'));assert.ok(html.includes('data-action="route-diagram"'));const diagram=renderRouteDiagram(s.get());assert.ok(diagram.includes(s.get().route.steps[0].from.name[language]));}
 s.get().route.steps[0].stops[1].name.ko='<img onerror=bad>';s.update({language:'ko'});const html=renderRouteDiagram(s.get());assert.ok(!html.includes('<img onerror=bad>'));assert.ok(html.includes('&lt;img'));
});

test('diagram emphasizes the confirmed current station and only fades stations behind it, including undo',()=>{
 const s=setup();assert.equal(diagramStates(s.get()).nodes.filter(n=>n.current).length,1);assert.equal(diagramStates(s.get()).nodes.filter(n=>n.past).length,0);
 s.completeSector();s.completeSector();const after=diagramStates(s.get());assert.equal(after.currentIndex,2);assert.deepEqual(after.nodes.filter(n=>n.past).map(n=>n.place.id),['myeongdong','chungmuro']);assert.equal(after.nodes[2].current,true);assert.equal(after.nodes[3].past,false);
 s.undoSector();assert.equal(diagramStates(s.get()).currentIndex,0);assert.equal(diagramStates(s.get()).nodes.filter(n=>n.past).length,0);
 s.update({recoveryRequired:true,location:null});assert.equal(diagramStates(s.get()).nodes.some(n=>n.current),false);
});
test('dedicated diagram tab shows complete bilingual station names and never injects a diagram into the guidance card',()=>{
 const s=setup();s.update({language:'en',tab:'route-diagram'});const html=renderRouteDiagram(s.get());assert.ok(html.includes('Dongdaemun History &amp; Culture Park'));assert.ok(html.includes('동대문역사문화공원'));assert.ok(!html.includes('rotate('));assert.ok(html.includes('route-position-marker'));assert.ok(html.includes('aria-current="location"'));
 const button=renderMiniRoute(s.get());assert.ok(!button.includes('<svg class="mini-route-svg"'));assert.ok(!button.includes('Dongdaemun'));
});

test('the destination stays marked before and at arrival, including a separate final walk',()=>{
 const store=setup(), state=store.get();
 const station=diagramStates(state).nodes.at(-1);
 assert.equal(station.destination,true);
 assert.equal(station.place.name.ko,'성수');
 const museum={id:'museum',name:{ko:'박물관'},coordinates:[127.06,37.55]};
 state.route.steps.at(-1).to=museum;
 const nodes=diagramStates(state).nodes;
 assert.deepEqual(nodes.filter(n=>n.destination).map(n=>n.place.id),['museum']);
 assert.equal(nodes.at(-1).gapBefore,true);
 assert.equal(nodes.at(-2).place.id,station.place.id);
 assert.equal(diagramStates({...state,journeyComplete:true}).nodes.at(-1).current,true);
});

test('diagram fits every stop at minimum and two complete station columns at maximum',()=>{
 for(const width of [320,360,412,740]) {
   for(const count of [1,2,3,9,71]) {
     const levels=diagramZoomStops(count);
     const fit=diagramDimensions(width,count,levels[0]);
     assert.ok(Math.abs(fit.trackWidth-width)<1e-8);
     assert.deepEqual([...new Set(levels)].sort((a,b)=>b-a),levels);
     const visible=levels.at(-1),detail=diagramDimensions(width,count,visible);
     assert.equal(visible,Math.min(2,count));
     const padding=detail.trackWidth-count*detail.spacing;
     assert.ok(Math.abs(padding+detail.spacing*visible-width)<1e-8);
     assert.ok(detail.labelWidth<=detail.spacing);
   }
 }
});

test('a distinct walking origin stays in the overview and progress moves onto the rail',()=>{
 const store=createStore();
 store.setRoute(demoRoute({originCoordinates:[126.9861,37.558],origin:'호텔'}));
 const route=diagramStates(store.get());
 assert.equal(route.nodes[0].origin,true);
 assert.equal(route.nodes[0].place.name.ko,'호텔');
 assert.equal(route.nodes[0].current,true);
 assert.equal(route.nodes[1].gapBefore,true);
 store.completeSector();
 assert.equal(diagramStates(store.get()).currentIndex,1);
});
