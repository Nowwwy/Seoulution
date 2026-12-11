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
test('guidance offers replanning and its planner and candidates both keep a way back',()=>{
 const store=createStore(),route=demoRoute({}),draft={origin:'명동',destination:'성수'};
 store.setRoute(route);
 for(const language of ['ko','en','ja','zh']) {
  store.update({language});
  const state=store.get(), config={mode:'demo'};
  assert.match(renderJourney(state,config,draft),/data-action="edit-route"/);
  for(const routeChoices of [null,{options:[route]}]) {
   const html=renderJourney({...state,route:null,busy:true},config,draft,{editingRoute:true,routeChoices});
   const back=html.match(/<button[^>]*data-action="cancel-route-edit"[^>]*>/)?.[0];
   assert.ok(back);assert.doesNotMatch(back,/disabled/);
   assert.match(html,routeChoices?/data-route-option="0"/:/id="route-form"/);
  }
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

function candidateCards(language, options) {
 const html = renderRecommendations({language}, {options});
 return [...html.matchAll(/<button type="button" data-route-option="(\d+)"[^>]*>([\s\S]*?)<\/button>/g)]
   .map(match => ({index: Number(match[1]), text: match[2].replace(/<[^>]+>/g, ' ')}));
}

test('route labels compare all options in their original order and recognize ties, including a fastest direct route', () => {
 const route = demoRoute({});
 const options = [[35,2],[21,0],[21,1]].map(([totalMinutes,transfers]) => ({...route,summary:{totalMinutes,transfers}}));
 for (const [language, fastest, direct, one, two] of [
   ['ko','가장 빠름','환승 없음','환승 1회','환승 2회'],
   ['en','Fastest','No transfers','1 transfer','2 transfers'],
   ['ja','最短時間','乗り換えなし','乗り換え1回','乗り換え2回'],
   ['zh','用时最短','无需换乘','换乘1次','换乘2次']
 ]) {
   const cards = candidateCards(language, options);
   assert.deepEqual(cards.map(card => card.index), [0,1,2]);
   assert.ok(cards[0].text.includes(two) && !cards[0].text.includes(fastest));
   assert.ok(cards[1].text.includes(fastest) && cards[1].text.includes(direct));
   assert.ok(cards[2].text.includes(fastest) && cards[2].text.includes(one) && !cards[2].text.includes(direct));
   assert.doesNotMatch(cards[2].text, /transfer\(s\)|1 transfers/);
 }
});

test('walking between two rides counts as a transfer, and incomplete journeys do not win a time comparison', () => {
 const route = demoRoute({});
 route.steps[1] = {...route.steps[1],kind:'walk'};
 const direct = {...route, summary:{totalMinutes:30,transfers:0}};
 const known = candidateCards('en', [route,direct]);
 assert.match(known[0].text, /27 min/);
 assert.match(known[0].text, /Fastest/);
 assert.match(known[0].text, /1 transfer\b/);
 delete route.steps[0].durationMinutes;
 const incomplete = candidateCards('en', [route,direct]);
 assert.match(incomplete[0].text, /Estimate unavailable/);
 assert.ok(incomplete.every(card => !card.text.includes('Fastest')));
 assert.doesNotMatch(candidateCards('en',[direct])[0].text, /Fastest/);
});

test('walking distance is visible before selection and the walking endpoints can be expanded independently', () => {
 const route = demoRoute({});
 route.steps[1] = {...route.steps[1],kind:'walk',distanceMeters:85};
 const html = renderRecommendations({language:'en'}, {options:[route]});
 const details = html.match(/<details\b[^>]*>[\s\S]*?<\/details>/)?.[0];
 assert.ok(details);
 assert.match(details, /<summary>[\s\S]*85\s?m[\s\S]*?<\/summary>/);
 assert.match(details.slice(details.indexOf('</summary>')), /Dongdaemun History &amp; Culture Park → DDP Line 2 platform/);
 assert.doesNotMatch(html.match(/<button type="button" data-route-option="0"[\s\S]*?<\/button>/)[0], /<details/);
});
