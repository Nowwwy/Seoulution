import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../src/shared/store.js';
import {sectorAction,createSurfaceFocus,browseSectorIndex,displayedSector} from '../src/shared/sectors.js';
import {demoRoute} from '../server/providers/demo.mjs';
import {enableSectorNavigationTaps,mountSectorSwipe,swipeDirection} from '../src/features/mobile/sector-motion.js';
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
 const route=demoRoute({originCoordinates:[126.985,37.56]}),s=setup(route),focus=createSurfaceFocus();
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
test('horizontal swipes browse in either direction and vertical or small gestures stay in place',()=>{
 assert.equal(swipeDirection(-120,12,330),1);
 assert.equal(swipeDirection(120,12,330),-1);
 for(const [dx,dy,width] of [[-32,0,330],[-140,120,330],[4,85,330],[130,0,0]]) assert.equal(swipeDirection(dx,dy,width),0);
});
test('a touch swipe leaves its card mounted through touchend, then browses exactly once',t=>{
 const card=Object.assign(new EventTarget(),{clientWidth:320,ontouchstart:null,closest:()=>null,
   dataset:{swipeEnabled:'true',sectorIndex:'1',sectorCount:'3'},
   classList:{add(){},remove(){}},style:{setProperty(){},removeProperty(){}}});
 const frames=new Map(),moves=[];
 let id=0;
 const frameFns=['requestAnimationFrame','cancelAnimationFrame'];
 const original=frameFns.map(key=>Object.getOwnPropertyDescriptor(globalThis,key));
 t.after(()=>frameFns.forEach((key,i)=>{if(original[i])Object.defineProperty(globalThis,key,original[i]);else delete globalThis[key];}));
 globalThis.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};
 globalThis.cancelAnimationFrame=i=>frames.delete(i);
 const signal=(type,props)=>{
   const event=Object.assign(new Event(type,{cancelable:true}),props);
   card.dispatchEvent(event);
   return event;
 };
 const touch=(x,y)=>({clientX:x,clientY:y,identifier:1});
 const dispose=mountSectorSwipe(card,delta=>moves.push(delta));
 signal('touchstart',{touches:[touch(240,18)]});
 signal('pointerup',{pointerType:'touch',pointerId:1,clientX:60,clientY:18});
 assert.equal(frames.size,0);
 const end=signal('touchend',{changedTouches:[touch(60,18)]});
 assert.ok(end.defaultPrevented);
 assert.deepEqual(moves,[]);
 assert.equal(frames.size,1);
 for(const fn of frames.values())fn();
 frames.clear();
 assert.deepEqual(moves,[1]);
 signal('touchstart',{touches:[touch(240,18)]});
 signal('touchmove',{touches:[touch(230,100)]});
 assert.equal(signal('touchend',{changedTouches:[touch(230,150)]}).defaultPrevented,false);
 assert.equal(frames.size,0);
 signal('touchstart',{touches:[touch(20,50)]});
 signal('touchend',{changedTouches:[touch(240,50)]});
 dispose();
 assert.equal(frames.size,0);
});

test('a native post-swipe tap activates read-only navigation once and never confirms travel',()=>{
 const handlers=new Map(),activated=[];
 const button=(action,eligible)=>({
   closest(){return eligible?this:null;}, contains(node){return node===this;}, disabled:false,
   click(){activated.push(action);}
 });
 const back=button('focus-current',true),next=button('browse-next',true),confirm=button('complete-sector',false);
 let hit=back;
 const root={addEventListener(type,fn){handlers.set(type,fn);},contains:()=>true,ownerDocument:{elementFromPoint:()=>hit}};
 enableSectorNavigationTaps(root);
 const point=(y=50)=>({identifier:1,clientX:44,clientY:y});
 const start=(target=back,y=50)=>handlers.get('touchstart')({target,touches:[point(y)]});
 const end=(y=50)=>{let prevented=false;handlers.get('touchend')({cancelable:true,touches:[],changedTouches:[point(y)],preventDefault(){prevented=true;}});return prevented;};
 const click=(detail=1,isTrusted=true)=>{
   let stopped=false;handlers.get('click')({...point(),isTrusted,detail,preventDefault(){},stopImmediatePropagation(){stopped=true;}});
   return stopped;
 };
 start();assert.equal(end(),true);
 assert.deepEqual(activated,['focus-current']);
 assert.equal(click(1,false),false); // Our explicit button activation reaches the ordinary click handler.
 assert.equal(click(0),false); // Assistive technology / keyboard activation stays native.
 hit=confirm;
 assert.equal(click(),true); // Delayed compatibility click must not reach a newly displayed progress action.
 start(confirm);assert.equal(end(),false);assert.equal(click(),false);
 hit=next;start(next);assert.equal(end(),true);
 start(next);handlers.get('touchmove')({touches:[point(90)]});assert.equal(end(),false);
 start(next);handlers.get('touchcancel')();assert.equal(end(),false);
 start(next);hit=back;assert.equal(end(),false);
 next.disabled=true;hit=next;start(next);assert.equal(end(),false);
 assert.deepEqual(activated,['focus-current','browse-next']);
});

test('browsing every step never confirms boarding, changes location or completes a sector',()=>{
 const route=demoRoute({originCoordinates:[126.981,37.56]}),s=setup(route);
 const last=route.steps.length-1;
 for(const current of [0,1,2,3,last]) {
   for(const boarded of [false,true]) {
     s.update({stepIndex:current,boarded,timelineFocusIndex:null});
     const before=s.get();
     for(const direction of [1,-1,1]) {
       let index=displayedSector(s.get());
       while(index+direction>=0 && index+direction<=last) {
         const next=browseSectorIndex(s.get(),direction);
         assert.equal(next,index+direction);
         s.update({timelineFocusIndex:next});
         assert.equal(displayedSector(s.get()),next);
         if(next!==current) {
           const html=renderJourney(s.get(),{mode:'demo'},{});
           assert.ok(html.includes('data-action="focus-current"'));
           assert.ok(!html.includes('data-action="complete-sector"'));
           assert.ok(html.includes('data-sector-preview="true"'));
           assert.ok(html.includes(route.steps[next].from.name.ko));
         }
         index=next;
       }
       assert.equal(browseSectorIndex(s.get(),direction),index);
     }
     const {timelineFocusIndex,...after}=s.get();
     assert.deepEqual(after,Object.fromEntries(Object.entries(before).filter(([key])=>key!=='timelineFocusIndex')));
   }
 }
 s.update({journeyComplete:true,stepIndex:last,timelineFocusIndex:0});
 const past=renderJourney(s.get(),{mode:'demo'},{});
 assert.ok(!past.includes('sector-arrival-copy'));
 assert.ok(past.includes('data-action="focus-current"'));
 s.setRoute(route);assert.equal(displayedSector(s.get()),0);
});
test('walking GPS leaves a browsed card in place, including after returning to current',()=>{
 const route=demoRoute({originCoordinates:[126.981,37.56]}),s=setup(route);
 const now=10000,position={coordinates:route.steps[0].to.coordinates,accuracy:5,timestamp:now};
 for(const index of [0,2]) {
   const monitor=createSurfaceFocus();
   s.update({timelineFocusIndex:index});
   assert.equal(monitor.observe(s.get(),position,now),null);
   assert.equal(monitor.observe(s.get(),{...position,timestamp:now+2000},now+2000),null);
 }
});
test('compact guidance holds a stable action dock and puts long itinerary in a dedicated view',()=>{
 for(const height of [568,640,740,844]) {const b=guidanceSheetBounds(height);assert.ok(b.base>=348);assert.ok(height-b.max>=220);}
 const s=setup();for(const language of ['ko','en','ja','zh']) {s.update({language});const html=renderJourney(s.get(),{mode:'demo'},{},{});assert.ok(html.includes('sector-dock'));assert.ok(html.includes('data-action="complete-sector"'));assert.ok(html.includes('data-action="itinerary"'));assert.ok(!html.includes('journey-stations'));assert.ok(!html.includes('sheet-nav'));}
});

test('routes ending in a ride or walk can finish without inventing another step',()=>{
 for(const kind of ['ride','walk']) {const route=demoRoute({});const last={...route.steps[2],kind};route.steps=[last];const s=setup(route);if(kind==='ride')s.completeSector();assert.equal(s.completeSector(),'arrival');assert.equal(s.get().journeyComplete,true);assert.equal(s.get().location.id,'seongsu');assert.equal(s.get().boarded,false);}
});
