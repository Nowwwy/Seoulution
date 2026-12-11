import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../src/shared/store.js';
import {demoRoute} from '../server/providers/demo.mjs';
import {renderJourney} from '../src/features/mobile/journey.js';
test('route candidates remain a preview until directions start, including language changes',()=>{
 for(const language of ['ko','en','ja','zh']) {
  const store=createStore(language),first=demoRoute({}),second={...first,id:'alternative',summary:{...first.summary,totalMinutes:35}};
  store.setRoute(first,null,[first,second],true);
  store.setRoute(second,store.get().destinationRequest,[first,second],store.get().routePreview);
  const html=renderJourney(store.get(),{mode:'service'},{origin:'명동',destination:'성수'});
  assert.equal(store.get().route.id,'alternative');assert.equal(store.get().stepIndex,0);
  assert.match(html,/data-action="start-selected-route"/);assert.doesNotMatch(html,/data-action="complete-sector"/);
  store.update({routePreview:false});
  assert.match(renderJourney(store.get(),{mode:'service'},{origin:'명동',destination:'성수'}),/data-action="complete-sector"/);
 }
});
test('field searches are rendered inside the route banner, separate from map searches',()=>{
 const state=createStore('en').get(),search={query:'명동',field:'origin',status:'done',results:[{id:'m',name:{ko:'명동'},address:'서울'}]};
 const html=renderJourney(state,{mode:'service'},{origin:'명동',destination:'성수'},{search});
 assert.ok(html.indexOf('inline-results')>html.indexOf('<section class="route-sheet"'));
 assert.match(html,/data-place-index="0"/);
});
test('editing either route endpoint preserves the map search text across redraws',()=>{
 const state=createStore('ko').get();
 const draft={mapQuery:'광화문',origin:'명동역',destination:'성수역'};
 for(const field of ['origin','destination']) {
  const search={field,query:draft[field],status:'loading',results:[]};
  const html=renderJourney(state,{mode:'service'},draft,{search});
  assert.match(html,/<input id="place-query"[^>]*value="광화문"/);
  assert.match(html,/<input id="origin"[^>]*value="명동역"/);
  assert.match(html,/<input id="destination"[^>]*value="성수역"/);
  assert.doesNotMatch(html.match(/<form id="place-search-form"[^]*?<\/form>/)[0],/<button[^>]*disabled/);
 }
});
