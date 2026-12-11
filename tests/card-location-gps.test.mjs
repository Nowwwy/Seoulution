import test from 'node:test';
import assert from 'node:assert/strict';
import {guidancePanel} from '../src/features/mobile/guidance-ui.js';
import {createStore} from '../src/shared/store.js';
import {demoRoute} from '../server/providers/demo.mjs';
import {createGPS} from '../src/features/navigation/gps.js';
test('current station is left of the ride alighting station with no route-source caption in every language',()=>{
 for(const language of ['ko','en','ja','zh']) {
  const store=createStore(language);store.setRoute(demoRoute({}));
  const html=guidancePanel(store.get(),{mode:'service'});
  assert.ok(html.indexOf('current-place')<html.indexOf('alight-place'));
  assert.match(html,/paired-locations/);assert.doesNotMatch(html,/location-source/);
 }
});
test('starting location again while watching requests a fresh fix without replacing the watch',t=>{
 const nav=Object.getOwnPropertyDescriptor(globalThis,'navigator'),secure=Object.getOwnPropertyDescriptor(globalThis,'isSecureContext');
 let watches=0,refreshes=0,cleared=0;
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{geolocation:{watchPosition(){watches++;return 7;},getCurrentPosition(){refreshes++;},clearWatch(){cleared++;}}}});
 Object.defineProperty(globalThis,'isSecureContext',{configurable:true,value:true});
 const gps=createGPS(()=>{},()=>{});
 t.after(()=>{gps.stop();if(nav)Object.defineProperty(globalThis,'navigator',nav);else delete globalThis.navigator;if(secure)Object.defineProperty(globalThis,'isSecureContext',secure);else delete globalThis.isSecureContext;});
 gps.start();gps.start();assert.equal(watches,1);assert.equal(refreshes,1);assert.equal(cleared,0);
});
