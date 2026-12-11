import test from 'node:test';
import assert from 'node:assert/strict';
import { searchTransitPlaces } from '../server/providers/transit-places.mjs';
import { suggestPlaces, createPlaceSession, independentEndpoint } from '../src/features/navigation/google.js';
import { placeResultsBody } from '../src/features/mobile/journey.js';

const queries = [
  ['ko','명동','역'], ['en','Myeongdong',' Station'], ['ja','ミョンドン','駅'], ['zh','明洞','站']
];
test('a station with or without its suffix finds real rail and numbered stop candidates across scripts',()=>{
  for (const [language,query,suffix] of queries) {
    const plain=searchTransitPlaces(query,language);
    assert.deepEqual(searchTransitPlaces(query+suffix,language),plain);
    assert.ok(plain.length>=4);
    assert.equal(plain[0].kind,'rail');
    assert.equal(plain[0].name.en,'Myeong-dong Station');
    assert.equal(plain[0].id,'seoul:4호선/424');
    assert.ok(plain.some(p=>p.kind==='bus' && p.address.includes('02149')));
    assert.equal(new Set(plain.map(p=>p.id)).size,plain.length);
    const onlyExit=plain.find(p=>p.address.includes('02149'));
    assert.ok(onlyExit.name[language].includes('4'));
  }
  const inJapanese=searchTransitPlaces('명동','ja');
  assert.equal(inJapanese[0].name.ja,'ミョンドン駅');
  assert.ok(searchTransitPlaces('강','ko').length>3);
  assert.deepEqual(searchTransitPlaces('unknown-placename-zzzz','en'),[]);
});

test('Google requests include the typed place and suffix-free station queries in every selected language',async()=>{
  for (const [language,query,suffix] of queries) {
    const requests=[];
    const fetchAutocompleteSuggestions=async request=>{
      requests.push(request);
      const ids=request.includedPrimaryTypes?['1','2','3','4','5']:['5','6','7','8','9'];
      return {suggestions:ids.map(id=>({placePrediction:{placeId:id,mainText:{text:query+id}}}))};
    };
    const results=await suggestPlaces(query+suffix,language,createPlaceSession(),async()=>({
      AutocompleteSessionToken:class {},AutocompleteSuggestion:{fetchAutocompleteSuggestions}
    }));
    assert.equal(results.length,9);
    assert.deepEqual(requests.map(r=>r.input),[query,query+suffix]);
    assert.ok(requests.every(r=>r.language===(language==='zh'?'zh-CN':language) && r.includedRegionCodes.includes('kr')));
    assert.equal(requests[0].sessionToken,requests[1].sessionToken);
  }
});

test('a selected Google station can use the actual independent station point only on a close name and location match',()=>{
  const places=searchTransitPlaces('명동','ko');
  const google={name:'명동',coordinates:[126.98633,37.56098]};
  const suggestion={mainText:'Myeong-dong Station',station:true};
  const chosen=independentEndpoint(suggestion,google,places);
  assert.equal(chosen,places[0]); assert.notDeepEqual(chosen.coordinates,google.coordinates);
  assert.equal(independentEndpoint(suggestion,{...google,coordinates:[127,37.58]},places),null);
  assert.equal(independentEndpoint({mainText:'other'},{...google,name:'other'},places),null);
  assert.equal(independentEndpoint(suggestion,google,places.filter(p=>p.kind==='bus')),null);
});

test('partially loaded results remain selectable in the active field and global results can set either endpoint',()=>{
  const places=searchTransitPlaces('明洞站','zh');
  const search={status:'loading',field:'origin',results:places};
  const local=placeResultsBody({language:'zh'},{mode:'service'},search);
  assert.ok(local.includes('明洞站'));assert.ok(local.includes('data-place-kind="bus"'));
  assert.equal((local.match(/data-place-index=/g)||[]).length,places.length);
  const global=placeResultsBody({language:'zh'},{mode:'service'},{...search,field:null});
  assert.equal((global.match(/data-field="origin"/g)||[]).length,places.length);
  assert.equal((global.match(/data-field="destination"/g)||[]).length,places.length);
});
