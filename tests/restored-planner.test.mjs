import test from 'node:test';
import assert from 'node:assert/strict';
import {renderJourney,renderRecommendations} from '../src/features/mobile/journey.js';
import {createStore} from '../src/shared/store.js';
import {demoRoute} from '../server/providers/demo.mjs';
test('origin and destination suggestions stay immediately below the input that requested them',()=>{
 for(const field of ['origin','destination']) {
  const html=renderJourney(createStore('en').get(),{mode:'service'},{origin:'명동',destination:'성수'},{search:{field,query:'명동',status:'done',results:[{id:'m',name:{ko:'명동'},address:'서울'}]}});
  const input=html.indexOf(`id="${field}"`),list=html.indexOf('inline-results');
  assert.ok(list>input);assert.ok(list>html.indexOf('<section class="route-sheet"'));
  if(field==='origin')assert.ok(list<html.indexOf('id="destination"'));
 }
});
test('route recommendations expose each candidate and do not start guidance before selection',()=>{
 const first=demoRoute({}),second={...first,id:'second',summary:{totalMinutes:35,transfers:0,fare:1550}};
 for(const language of ['ko','en','ja','zh']) {
  const state=createStore(language).get(),choices={options:[first,second]};
  const html=renderJourney(state,{mode:'service'},{origin:'명동',destination:'성수'},{routeChoices:choices});
  assert.match(html,/data-route-option="0"/);assert.match(html,/data-route-option="1"/);
  assert.doesNotMatch(html,/data-action="complete-sector"/);
  assert.match(renderRecommendations(state,choices),/35/);
 }
});
