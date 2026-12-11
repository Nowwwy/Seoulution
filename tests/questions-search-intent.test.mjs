import test from 'node:test';
import assert from 'node:assert/strict';
import {buildQuestion} from '../src/features/mobile/questions.js';
import {createStore} from '../src/shared/store.js';
import {demoRoute} from '../server/providers/demo.mjs';
import {stationQuery,readableAddress} from '../src/shared/search-intent.js';
import {mergePlaceSuggestions} from '../src/shared/place-query.js';
import {createPlaceSession,suggestPlaces} from '../src/features/navigation/google.js';
test('questions target the current ride endpoint and the next transfer line, in all languages',()=>{
 for(const language of ['ko','en','ja','zh']) {
  const store=createStore(language);store.setRoute(demoRoute({}));
  const board=buildQuestion(store.get());assert.match(board.korean,/동대문역사문화공원/);assert.doesNotMatch(board.korean,/성수/);
  if(language!=='ko')assert.ok(board.translation);
  store.update({stepIndex:1});const transfer=buildQuestion(store.get());assert.match(transfer.korean,/2호선으로 갈아타려면 어떻게/);assert.doesNotMatch(transfer.korean,/성수/);
 }
 assert.doesNotThrow(()=>buildQuestion(createStore().get()));
});
test('station intent requires a station word, and numeric identifiers are not addresses',()=>{
 for(const query of ['명동','성수','Myeongdong','明洞','ミョンドン'])assert.equal(stationQuery(query),false);
 for(const query of ['명동역','성수역','Myeongdong station','明洞駅','明洞站'])assert.equal(stationQuery(query),true);
 assert.equal(readableAddress('12345'),'');assert.equal(readableAddress('서울 중구 퇴계로 100'),'서울 중구 퇴계로 100');
});
test('a station prediction named without its suffix cannot replace the district search',async()=>{
 const prediction=(placeId,name)=>({placeId,mainText:{text:name},secondaryText:{text:'서울 중구'}});
 const library={AutocompleteSessionToken:class {},AutocompleteSuggestion:{async fetchAutocompleteSuggestions(request){return {suggestions:(request.includedPrimaryTypes?[prediction('station','명동')]:[prediction('station','명동'),prediction('district','명동')]).map(placePrediction=>({placePrediction}))};}}};
 const district=await suggestPlaces('명동','ko',createPlaceSession(),async()=>library);
 assert.deepEqual(district.map(place=>place.placeId),['district']);
 const stations=await suggestPlaces('명동역','ko',createPlaceSession(),async()=>library);assert.equal(stations[0].placeId,'station');
});

test('bare, suffixed and partial searches keep local options as online results arrive',()=>{
 const station={id:'rail',kind:'rail',name:{ko:'명동역',en:'Myeongdong Station'}};
 const stop={id:'bus',kind:'bus',name:{ko:'명동성당 정류장'}};
 const district={id:'district',kind:'place',name:{ko:'명동'}};
 const groups=new Map([['local',[station,stop]]]);
 for(const query of ['명동','명동역','Myeongdong','명']) {
   assert.deepEqual(mergePlaceSuggestions(query,groups),[station,stop]);
 }
 groups.set('google',[district]);
 groups.set('online',[district]);
 assert.deepEqual(mergePlaceSuggestions('명동',groups),[station,district,stop]);
});
