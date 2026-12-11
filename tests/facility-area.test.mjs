import test from 'node:test';
import assert from 'node:assert/strict';
import {facilitySearchContext,facilityFixAge,facilityGPSReading,nearbyFacilities} from '../src/shared/facility-area.js';
import {validateFacilityQuery,validateFacilities} from '../src/shared/facilities.js';
import {searchIndexedFacilities} from '../server/providers/indexed-facilities.mjs';

const anchor=[126.9858,37.5635];
const viewport={center:anchor,bounds:{west:126.98,east:126.99,south:37.56,north:37.57}};
const gps={status:'tracking',position:{source:'GPS',coordinates:anchor,timestamp:Date.now()}};
const item=(id,coordinates)=>({id,name:id,coordinates,address:''});

test('facility lookup retains a confirmed fix during a short GPS gap and drops it on expiry or denial',()=>{
  const previous={...gps,position:{...gps.position,timestamp:Date.now()-30000}};
  const last=facilityGPSReading({status:'uncertain',position:null},previous);
  assert.equal(facilitySearchContext(last,viewport).scope,'gps');
  const expired={...last,position:{...last.position,timestamp:Date.now()-61000}};
  assert.equal(facilitySearchContext(expired,viewport).scope,'viewport');
  for (const status of ['idle','denied','unavailable']) {
    assert.equal(facilitySearchContext(facilityGPSReading({status},last),viewport).scope,'viewport');
  }
});

test('actual fresh GPS takes precedence over the map; denied, stale and simulated fixes use the displayed map',()=>{
  assert.equal(facilitySearchContext(gps,viewport).scope,'gps');
  for(const unusable of [{status:'denied'}, {...gps,position:{...gps.position,timestamp:Date.now()-facilityFixAge-1}},
    {...gps,position:{...gps.position,source:'SIMULATION'}}]) {
    assert.deepEqual(facilitySearchContext(unusable,viewport).bounds,viewport.bounds);
  }
  assert.equal(facilitySearchContext({status:'idle'},null),null);
});

test('GPS filters before rounding and sorts by distance; viewport includes only visible points',()=>{
  const loc=[127,37];
  const sameMetre=[item('a-further',[127,37.000903]),item('z-nearer',[127,37.0009])];
  assert.deepEqual(nearbyFacilities(sameMetre,{scope:'gps',anchor:loc}).map(p=>p.id),['z-nearer','a-further']);
  const list=[item('far',[127,37.010]),item('near',[127,37.001]),item('edge',[127,37.00899]),item('outside',[127,37.009])];
  const gpsResults=nearbyFacilities(list,{scope:'gps',anchor:loc});
  assert.deepEqual(gpsResults.map(p=>p.id),['near','edge']);
  assert.ok(gpsResults[0].distanceMeters>=110 && gpsResults[0].distanceMeters<=112);
  const area={scope:'viewport',anchor:loc,bounds:{west:126.9,east:127.1,south:37.0089,north:37.0092}};
  assert.deepEqual(nearbyFacilities(list,area).map(p=>p.id),['edge','outside']);
  const rotated={scope:'viewport',anchor:loc,bounds:{west:126,east:128,south:36,north:38},
    corners:[[127,38],[128,37],[127,36],[126,37]]};
  assert.deepEqual(nearbyFacilities([item('centre',loc),item('corner',[127.9,37.9])],rotated).map(x=>x.id),['centre']);
});

test('all five categories have mapped facilities around central Seoul without an external API key',()=>{
  for(const category of ['tourist','police','hospital','pharmacy','embassy']) {
    const input=validateFacilityQuery({category,language:'ko',anchor,scope:'gps'});
    const {source,facilities}=validateFacilities(searchIndexedFacilities(input));
    assert.equal(source,'osm');
    assert.ok(facilities.length>0 && facilities.length<=30);
    assert.ok(facilities.every((p,i)=>p.distanceMeters<=1000 && (!i || facilities[i-1].distanceMeters<=p.distanceMeters)));
    assert.deepEqual(searchIndexedFacilities({...input,anchor:[0,0]}).facilities,[]);
  }
  assert.throws(()=>validateFacilityQuery({category:'hospital',language:'en',scope:'viewport',anchor}),/INVALID_INPUT/);
});
