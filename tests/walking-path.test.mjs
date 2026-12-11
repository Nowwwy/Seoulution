import test from 'node:test';
import assert from 'node:assert/strict';
import {pathsForStep} from '../src/features/navigation/journey-path.js';

const from={id:'plaza',name:{ko:'세운상가'},coordinates:[126.994,37.567]};
const to={id:'station',name:{ko:'을지로4가'},coordinates:[126.997,37.566]};
const walk=()=>({kind:'walk',from,to,distanceMeters:300,durationMinutes:4,geometry:null,geometryStatus:'UNAVAILABLE'});
const path=[[126.99402,37.567],[126.99403,37.56602],[126.99702,37.566]];
const reply=(points=path)=>({code:'Ok',routes:[{distance:388.4,duration:285,geometry:{type:'LineString',coordinates:points}}]});

test('a missing pedestrian path never becomes a straight line on the map',()=>{
  for(const kind of ['walk','transfer']) assert.deepEqual(pathsForStep({...walk(),kind}),[]);
});
test('identical walks across candidates use one foot lookup and draw only returned street points',async()=>{
  const {enrichWalkingPaths}=await import('../server/providers/walking.mjs');
  const route={steps:[walk()],summary:{totalMinutes:14},alternatives:[{steps:[walk()]}]};
  let count=0;
  await enrichWalkingPaths(route,async(a,b)=>{
    count++;assert.deepEqual(a,from.coordinates);assert.deepEqual(b,to.coordinates);return reply();
  });
  assert.equal(count,1);
  for(const r of [route,...route.alternatives]) {
    assert.deepEqual(pathsForStep(r.steps[0]),[path]);
    assert.equal(r.steps[0].distanceMeters,388);
    assert.equal(r.steps[0].durationMinutes,5);
  }
  assert.equal(route.summary.totalMinutes,15);
});
test('keeps existing provider lines and omits failed, distant, malformed or in-station walks',async()=>{
  const {enrichWalkingPaths}=await import('../server/providers/walking.mjs');
  for(const lookup of [async()=>{throw Error('offline')},async()=>({code:'NoRoute'}),async()=>reply([[127,38],...path]),async()=>reply([path[0],null,path[2]])]) {
    const route={steps:[walk()]};await enrichWalkingPaths(route,lookup);
    assert.deepEqual(pathsForStep(route.steps[0]),[]);assert.equal(route.steps[0].durationMinutes,4);
  }
  const rail={kind:'ride',transport:'subway'};
  const existing={...walk(),geometryStatus:'VERIFIED',geometry:path};
  const route={steps:[existing,rail,{...walk(),kind:'transfer'},rail]};
  let calls=0;await enrichWalkingPaths(route,async()=>{calls++;});
  assert.equal(calls,0);assert.deepEqual(pathsForStep(existing),[path]);
});

test('requests shortest pedestrian distance and falls back to the original foot provider on invalid geometry',async()=>{
  const {lookupWalkingShape}=await import('../server/providers/walking.mjs');
  for(const fail of [false,true]){
    const calls=[];
    const result=await lookupWalkingShape(from.coordinates,to.coordinates,async url=>{
      calls.push(url);
      if(calls.length===1){
        const query=JSON.parse(url.searchParams.get('json'));
        assert.equal(query.costing,'pedestrian');
        assert.equal(query.costing_options.pedestrian.shortest,true);
        return fail?reply([[127,38],...path]):reply();
      }
      assert.match(url.pathname,/routed-foot/);
      return reply();
    });
    assert.deepEqual(result.geometry,path);
    assert.equal(calls.length,fail?2:1);
  }
});
