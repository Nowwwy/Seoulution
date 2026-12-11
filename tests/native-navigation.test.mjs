import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/shared/store.js';
import { demoRoute, demoBusRoute } from '../server/providers/demo.mjs';
import { rotateCone } from '../src/features/navigation/map-heading.js';
import { photoContext } from '../src/features/recognition/photo-card.js';
import { normalizePath } from '../server/providers/odsay.mjs';
import { searchTransitPlaces, searchLocalPlaces } from '../server/providers/transit-places.mjs';

test('rerouting clears boarded guidance and alternatives and starts the replacement at step zero', () => {
  const store=createStore(), original=demoRoute({}), replacement=demoBusRoute();
  store.setRoute(original);
  store.update({boarded:true, stepIndex:1, offRoute:true, deviationDialog:true});
  const destination=store.get().destinationRequest;
  store.beginRecovery(original.id,destination);
  assert.equal(store.get().route,null);
  assert.deepEqual(store.get().routeOptions,[]);
  assert.equal(store.get().boarded,false);
  assert.equal(store.get().deviationDialog,false);
  assert.deepEqual(store.get().recovery,{previousRouteId:original.id,destination});
  store.setRoute(replacement,destination,[replacement]);
  assert.deepEqual(store.get().routeOptions,[replacement]);
  assert.equal(store.get().recovery,null);
  assert.equal(store.get().stepIndex,0);
});

test('the position arrow accounts for map rotation and hides when direction is unknown', () => {
  const attributes={}, cone={setAttribute:(k,v)=>{attributes[k]=v;}};
  rotateCone(cone,110,30);
  assert.deepEqual(attributes,{visibility:'visible',transform:'rotate(80)'});
  rotateCone(cone,null);
  assert.equal(attributes.visibility,'hidden');
});

test('the transit index returns real station candidates in all four supported languages', () => {
  for(const [lang,query] of [['ko','명동역'],['en','Myeongdong Station'],['ja','明洞駅'],['zh','明洞站']]){
    const results=searchTransitPlaces(query,lang);
    assert.ok(results.length>=3);
    assert.ok(results.some(p=>p.kind==='rail' && p.name.ko==='명동역'));
  }
});

test('the camera receives the provider station order on a direct ODsay rail leg',async()=>{
  const leg={trafficType:1,startName:'Myeongdong',startNameKor:'명동',endName:'Chungmuro',endNameKor:'충무로',
    startX:126.98,startY:37.56,endX:126.99,endY:37.56,lane:[{name:'수도권 4호선'}],
    passStopList:{stations:[{stationName:'Myeongdong',stationNameKor:'명동'},{stationName:'Chungmuro',stationNameKor:'충무로'}]}};
  const route=normalizePath({info:{totalTime:3},subPath:[leg]},
    {origin:'명동',destination:'충무로',originCoordinates:[126.98,37.56],destinationCoordinates:[126.99,37.56]});
  const index=route.steps.findIndex(step=>step.kind==='ride');
  assert.deepEqual(photoContext({route,stepIndex:index,stopIndex:0,language:'ko'}).leg.stops,['명동','충무로']);
});

test('local place search includes routable landmarks by common, official and English names', () => {
  for (const [query,lang,name] of [['명동성당','ko','명동대성당'],['롯데월드타워','ko','롯데월드타워'],['Lotte World Tower','en','롯데월드타워']]) {
    const result=searchLocalPlaces(query,lang).find(place=>place.kind==='place' && place.name.ko===name);
    assert.equal(result?.source,'osm');
    assert.ok(result.coordinates[0]>126 && result.coordinates[1]>37);
  }
});
