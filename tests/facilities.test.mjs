import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../src/shared/store.js';
import {demoRoute} from '../server/providers/demo.mjs';
import {searchDemoFacilities} from '../server/providers/demo-facilities.mjs';
import {searchServiceFacilities} from '../server/providers/facilities.mjs';
import {facilityContext,validateFacilityQuery,createFacilitySearch} from '../src/shared/facilities.js';
import {facilityWalkingRoute} from '../server/providers/walking.mjs';
import {validateRoute} from '../src/shared/contracts.js';
import {renderFacilityPreview,renderFacilities,facilityText} from '../src/features/mobile/facilities.js';
const setup=()=>{const store=createStore('en');store.setRoute(demoRoute({}),{destination:'성수',destinationCoordinates:[127.0559,37.5446]});return store;};
test('facility context follows remaining route progress; querying and back keep all guidance state',async()=>{
 const store=setup(); store.update({boarded:true});store.progressRide();
 const before=store.get(),context=facilityContext(before);
 assert.equal(context.current.name.ko,'충무로');assert.deepEqual(context.anchor,[126.9941,37.5613]);
 assert.equal(context.geometry.some(p=>p[0]===126.9864),false);
 const controller=createFacilitySearch(async input=>searchDemoFacilities(input));
 store.update({tab:'facilities'});await controller.load(context,'hospital','en');store.update({tab:'journey',language:'ja'});
 assert.equal(store.get().route,before.route);assert.equal(store.get().stopIndex,1);assert.equal(store.get().boarded,true);
 assert.equal(controller.state.items[0].name,'국립중앙의료원');
 store.update({recoveryRequired:true,location:null});assert.equal(facilityContext(store.get()),null);
});
test('a facility preview uses the selected facility as the destination and only verified walking geometry',async()=>{
 const store=setup(), before=store.get(), from=[126.9864,37.5609], to=[126.988,37.562];
 const input={origin:'명동역',destination:'오성약국',originCoordinates:from,destinationCoordinates:to};
 const shape={distanceMeters:250,durationMinutes:4,geometry:[from,to],geometryStatus:'VERIFIED'};
 const route=validateRoute(await facilityWalkingRoute(input,async()=>shape));
 assert.equal(route.steps[0].to.name.ko,'오성약국');
 assert.deepEqual(route.steps[0].from.coordinates,from);
 for(const lang of ['ko','en','ja','zh']) {
  assert.ok(route.steps[0].instruction[lang].includes('오성약국'));
  assert.ok(route.steps.at(-1).title[lang].includes('오성약국'));
 }
 assert.equal(await facilityWalkingRoute(input,async()=>null),null);
 await assert.rejects(facilityWalkingRoute({...input,originCoordinates:null}),/INVALID_INPUT/);
 for(const language of ['ko','en','ja','zh']) {
  const html=renderFacilityPreview({...before,language},{facility:{name:'오성약국',address:'서울'},origin:{coordinates:from},route});
  assert.ok(html.includes(facilityText(language,'question')));
  assert.match(html,/data-action="facility-confirm"/);
  assert.match(html,/data-action="facility-list"/);
  assert.match(html,/id="route-map"/);
 }
 assert.equal(store.get().route,before.route);
});
test('facility searches ignore stale responses and expose empty, failure and no-context states',async()=>{
 const pending=[];const search=createFacilitySearch(()=>new Promise((resolve,reject)=>pending.push({resolve,reject})));
 const context=facilityContext(setup().get());
 const first=search.load(context,'tourist','en'),second=search.load(context,'police','en');
 pending[1].resolve({source:'demo',facilities:[]});await second;
 pending[0].resolve(searchDemoFacilities({...context,category:'tourist'}));await first;
 assert.equal(search.state.category,'police');assert.deepEqual(search.state.items,[]);
 const third=search.load(context,'hospital','en');pending[2].reject(new Error('UPSTREAM_UNAVAILABLE'));await third;assert.equal(search.state.status,'error');
 await search.load(null);assert.equal(search.state.status,'no-context');
});
test('Kakao facility adapter keeps raw names and addresses, deduplicates and filters corridor/category',async()=>{
 const input={...facilityContext(setup().get()),category:'hospital',language:'en'};let requests=0;
 const fetcher=async(url,options)=>{requests++;assert.equal(options.headers.Authorization,'KakaoAK secret');assert.equal(url.searchParams.get('category_group_code'),'HP8');return Response.json({documents:[{id:'1',place_name:'국립중앙의료원',road_address_name:'서울 중구 을지로 245',address_name:'다른 주소',x:'127.0057',y:'37.5672',category_group_code:'HP8'},{id:'2',place_name:'먼 병원',road_address_name:'원문 주소',x:'128',y:'38',category_group_code:'HP8'},{id:'3',place_name:'약국',road_address_name:'원문 주소',x:'127.0057',y:'37.5672',category_group_code:'PM9'}]});};
 const result=await searchServiceFacilities(input,{fetcher,key:'secret'});
 assert.equal(result.facilities.length,1);assert.equal(result.facilities[0].name,'국립중앙의료원');assert.equal(result.facilities[0].address,'서울 중구 을지로 245');assert.ok(requests<=3);assert.ok(!JSON.stringify(result).includes('secret'));
 await assert.rejects(searchServiceFacilities(input,{key:''}),/SERVICE_NOT_CONFIGURED/);
 await assert.rejects(searchServiceFacilities(input,{key:'test',fetcher:async()=>{throw new Error('private');}}),/UPSTREAM_UNAVAILABLE/);
 assert.throws(()=>validateFacilityQuery({...input,category:'unknown'}),/INVALID_INPUT/);
 assert.throws(()=>validateFacilityQuery({...input,geometry:[[999,0],[0,0]]}),/INVALID_INPUT/);
});
test('facility screens translate controls in four languages and escape original result content',()=>{
 const store=setup(),context=facilityContext(store.get());
 for(const language of ['ko','en','ja','zh']) {
  store.update({language});
  for(const status of ['loading','done','error','no-context']) {
   const html=renderFacilities(store.get(),{category:'tourist',status,context,source:'kakao',items:[{id:'a',name:'<img onerror=bad>',address:'원문 주소',coordinates:context.anchor}]});
   assert.ok(html.includes(facilityText(language,'tourist')));assert.ok(!html.includes('<img onerror=bad>'));assert.ok(!html.includes(facilityText(language,'demo')));
   if(status==='done') {assert.ok(html.includes('원문 주소'));assert.ok(html.includes(facilityText(language,'preview')));assert.match(html,/data-facility-preview="0"/);assert.doesNotMatch(html,/google\.com\/maps\/dir|data-facility-depart/);}
  }
 }
});
