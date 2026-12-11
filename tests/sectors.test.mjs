import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../src/shared/store.js';
import {sectorAction,createSurfaceFocus} from '../src/shared/sectors.js';
import {demoRoute} from '../server/providers/demo.mjs';
import {completedSwipe} from '../src/features/mobile/sector-motion.js';
import {guidanceSheetBounds} from '../src/features/mobile/sheet.js';
import {renderJourney} from '../src/features/mobile/journey.js';
const setup=(route=demoRoute({}))=>{const s=createStore();s.setRoute(route);return s;};
test('sector checks complete the boarding, transfer and arrival journey without checking every passing stop',()=>{
 const s=setup();assert.equal(s.completeSector(),'board');assert.equal(s.get().stepIndex,0);assert.equal(s.get().boarded,true);
 assert.equal(s.completeSector(),'sector');assert.equal(s.get().stepIndex,1);assert.equal(s.get().boarded,false);assert.equal(s.get().location.id,'ddp');
 assert.equal(s.completeSector(),'sector');assert.equal(s.get().stepIndex,2);
 s.completeSector();assert.equal(s.get().boarded,true);s.completeSector();assert.equal(s.get().stepIndex,3);
 assert.equal(s.completeSector(),'arrival');assert.equal(s.get().journeyComplete,true);assert.equal(sectorAction(s.get()).action,'restart');
 assert.equal(s.completeSector(),null);assert.equal(s.undoSector(),true);assert.equal(s.get().journeyComplete,false);
 assert.equal(s.get().route.steps.at(-1).to.name.ko,'성수');
});
test('wrong direction, route deviation, recovery and busy states cannot earn completed sectors',()=>{
 for(const patch of [{direction:{status:'wrong'},boarded:true},{offRoute:true,boarded:true},{recoveryRequired:true},{busy:true}]) {
  const s=setup();s.update(patch);assert.equal(s.completeSector(),null);assert.equal(s.get().stepIndex,0);assert.equal(s.get().journeyComplete,false);
 }
 const s=setup();s.completeSector();s.completeSector();assert.equal(s.undoSector(),true);assert.equal(s.get().stepIndex,0);assert.equal(s.get().boarded,true);assert.equal(s.undoSector(),false);
 s.setRoute(demoRoute({}));assert.equal(s.get().undoSector,null);
});
test('fresh precise repeated walking GPS focuses next card without completing a step; rail and transfer stay manual',()=>{
 const route=demoRoute({originCoordinates:[126.985,37.56]});
 const walk=route.steps[0];
 Object.assign(walk,{geometry:[walk.from.coordinates,[126.985,37.5609],walk.to.coordinates],geometryStatus:'VERIFIED'});
 const s=setup(route),focus=createSurfaceFocus();
 const now=100000,position={coordinates:route.steps[0].to.coordinates,accuracy:12,timestamp:now};
 assert.equal(focus.observe(s.get(),position,now),null);
 assert.equal(focus.observe(s.get(),position,now+2000),null);
 assert.equal(focus.observe(s.get(),{...position,timestamp:now+2000},now+2000),1);
 assert.equal(s.get().stepIndex,0);assert.equal(s.get().locationEvidence.source,'route');
 assert.equal(focus.observe(s.get(),{...position,timestamp:now+4000},now+4000),null);
 for(const patch of [{accuracy:150},{timestamp:now-30000},{coordinates:[999,0]},{coordinates:[127.2,37.8]}]) {
  const monitor=createSurfaceFocus();assert.equal(monitor.observe(s.get(),{...position,...patch},now),null);assert.equal(monitor.observe(s.get(),{...position,...patch},now+2000),null);
 }
 for(const stepIndex of [1,2,3]) {s.update({stepIndex});const p={...position,coordinates:route.steps[stepIndex].to.coordinates};const monitor=createSurfaceFocus();assert.equal(monitor.observe(s.get(),p,now),null);assert.equal(monitor.observe(s.get(),{...p,timestamp:now+2000},now+2000),null);}
});
test('swipe rejects vertical scrolling, small gestures and accidental fast flicks',()=>{
 assert.equal(completedSwipe({dx:-120,dy:12,width:330,duration:400}),true);
 for(const gesture of [{dx:-50,dy:0,duration:400},{dx:-140,dy:120,duration:400},{dx:-140,dy:0,duration:40},{dx:140,dy:0,duration:400}])assert.equal(completedSwipe({width:330,...gesture}),false);
});
test('compact guidance holds a stable action dock and puts long itinerary in a dedicated view',()=>{
 for(const height of [568,640,740,844]) {const b=guidanceSheetBounds(height);assert.ok(b.base>=348);assert.ok(height-b.max>=220);}
 const s=setup();for(const language of ['ko','en','ja','zh']) {s.update({language});const html=renderJourney(s.get(),{mode:'demo'},{},{});assert.ok(html.includes('sector-dock'));assert.ok(html.includes('data-action="complete-sector"'));assert.ok(html.includes('data-action="itinerary"'));assert.ok(!html.includes('journey-stations'));assert.ok(!html.includes('sheet-nav'));}
});

test('routes ending in a ride or walk can finish without inventing another step',()=>{
 for(const kind of ['ride','walk']) {const route=demoRoute({});const last={...route.steps[2],kind};route.steps=[last];const s=setup(route);if(kind==='ride')s.completeSector();assert.equal(s.completeSector(),'arrival');assert.equal(s.get().journeyComplete,true);assert.equal(s.get().location.id,'seongsu');assert.equal(s.get().boarded,false);}
});
