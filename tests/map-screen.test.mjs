import test from 'node:test';
import assert from 'node:assert/strict';
import { sheetBounds, clampSheet } from '../src/features/mobile/sheet.js';
import { mountMap } from '../src/features/navigation/map.js';
import { searchDemoPlaces, searchServicePlaces } from '../server/providers/places.mjs';
import { renderJourney } from '../src/features/mobile/journey.js';
import { createStore } from '../src/shared/store.js';

test('sheet keeps a usable default, clamps dragging and leaves visible map space', () => {
  for (const height of [480,568,667,844,900]) {
    const { min,base,max }=sheetBounds(height);
    assert.ok(base>=Math.min(260,max) && base<=max);
    assert.ok(height-max>=248);
    assert.equal(clampSheet(-200,height),min);
    assert.equal(clampSheet(2000,height),max);
  }
  assert.ok(sheetBounds(844).base < 844 * .4);
});
test('missing Maps key keeps GPS available and renders a status in both modes', t => {
  const node = () => ({children:[], setAttribute(k,v){this[k]=v;}, dataset:{},
    append(...parts){this.children.push(...parts);}, replaceChildren(...parts){this.children=parts;}});
  globalThis.window = new EventTarget();
  globalThis.document = {createElement:node};
  t.after(()=>{delete globalThis.window; delete globalThis.document;});
  for (const mode of ['demo','service']) {
    const el=node(), dispose=mountMap(el,createStore('ko').get(),{mode,maps:null});
    assert.equal(el.children[0].role,'status');
    assert.equal(el.children[1].dataset.action,'gps-start');
    dispose();
  }
});
test('place search matches four languages, has coordinates and does not invent matches', () => {
  for(const [query,language] of [['성수','ko'],['Seongsu','en'],['聖水','ja'],['圣水','zh']]) {
    const results=searchDemoPlaces(query,language);
    assert.equal(results[0].id,'seongsu');
    assert.equal(results[0].coordinates.length,2);
  }
  assert.equal(searchDemoPlaces('not-a-real-place','en').length,0);
});
test('search result, route form and destination use one selected place without a header strip', () => {
  const place=searchDemoPlaces('성수','en')[0], state=createStore('en').get();
  const html=renderJourney(state,{mode:'service'},{origin:'명동',destination:'성수',destinationPlace:place},{search:{query:'성수',status:'done',results:[place]}});
  assert.ok(html.includes('data-place-index="0"'));
  assert.ok(html.includes('value="Seongsu"'));
  assert.ok(html.includes('id="place-search-form"'));
  assert.ok(html.includes('role="slider"'));
  for(const omitted of ['site-header','brand-symbol','demo-tools','demo-badge','연습 여정','교통 검색 준비']) assert.ok(!html.includes(omitted));
});
test('actual place adapter keeps its secret server-side and passes normalized coordinates', async t => {
  const oldFetch=globalThis.fetch, oldKey=process.env.KAKAO_REST_API_KEY;
  t.after(()=> { globalThis.fetch=oldFetch; if(oldKey===undefined) delete process.env.KAKAO_REST_API_KEY; else process.env.KAKAO_REST_API_KEY=oldKey; });
  process.env.KAKAO_REST_API_KEY='test-only-place-key';
  let request;
  globalThis.fetch=async (url,options)=> { request={url,options}; return new Response(JSON.stringify({documents:[{id:'123',place_name:'성수역',x:'127.0559',y:'37.5446',address_name:'서울 성동구',road_address_name:''}]})); };
  const result=await searchServicePlaces('성수역');
  assert.equal(request.options.headers.Authorization,'KakaoAK test-only-place-key');
  assert.deepEqual(result[0].coordinates,[127.0559,37.5446]);
  assert.equal(JSON.stringify(result).includes('test-only-place-key'),false);
  globalThis.fetch=async ()=> { throw new Error('private upstream detail'); };
  await assert.rejects(searchServicePlaces('성수역'),/UPSTREAM_UNAVAILABLE/);
});
