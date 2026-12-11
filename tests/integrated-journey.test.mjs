import test from 'node:test';
import assert from 'node:assert/strict';
import { mobileRoute } from '../server/providers/navigation.mjs';
import { adjacencyFor } from '../src/shared/guidance.js';
import { photoContext } from '../src/features/recognition/photo-card.js';
import { pathsForStep, trackJourney } from '../src/features/navigation/journey-path.js';
import { itineraryText } from '../src/features/mobile/itinerary.js';

const start={lng:126.983,lat:37.562}, board={lng:126.986,lat:37.561}, end={lng:126.994,lat:37.561};
const walk=[[start.lng,start.lat],[board.lng,board.lat]], train=[[board.lng,board.lat],[end.lng,end.lat]];
const plan={routeId:'chosen-4',origin:start,destination:{coordinate:end},totalMinutes:8,transfers:0,totalFare:1550,legs:[
  {legId:'walk',mode:'WALK',distanceMeters:300,sectionMinutes:5,geometryStatus:'VERIFIED',geometry:{type:'LineString',coordinates:walk}},
  {legId:'ride',mode:'SUBWAY',startName:'명동',start:board,endName:'충무로',end,lineName:'수도권 4호선',stations:[{name:'명동',coordinate:board},{name:'충무로',coordinate:end}],geometryStatus:'VERIFIED',geometry:{type:'MultiLineString',coordinates:[train]}}
]};
const input={origin:'내 위치',destination:'충무로'};
test('the same selected route supplies the walk, line color, translated stations, sign choices and camera context',()=>{
  const route=mobileRoute(plan,input), [foot,rail]=route.steps;
  assert.deepEqual(pathsForStep(foot),[walk]);assert.equal(foot.color,'#576879');
  assert.equal(rail.color,'#00A5DE');assert.equal(rail.stops[0].name.en,'Myeong-dong');
  const state={route,stepIndex:1,language:'ko',boarded:true};
  assert.deepEqual(photoContext(state).leg,{mode:'subway',line:'4호선',board:'명동',alight:'충무로',stops:['명동','충무로'],stopCode:''});
  assert.deepEqual(adjacencyFor(state).neighbors.map(n=>n.name.ko).sort(),['충무로','회현']);
  assert.equal(trackJourney(null,{coordinates:walk[0],accuracy:4,timestamp:1000},route,1000).distance,0);
  assert.equal(itineraryText('ko','subway',{line:'신분당선'}),'신분당선');
});
test('missing stop order cannot generate an adjacent station for direction checks',()=>{
  const incomplete=structuredClone(plan);incomplete.legs[1].stations=[];
  const route=mobileRoute(incomplete,input),state={route,stepIndex:1,language:'ko'};
  assert.deepEqual(photoContext(state).leg.stops,[]);assert.equal(adjacencyFor(state),null);
});

test('a precise GPS fix in a geometry gap explains the missing walk instead of blaming the device',async()=>{
  const {deviationStatus}=await import('../src/features/navigation/views.js');
  const state={route:mobileRoute(plan,input),stepIndex:0,language:'ko',gps:{status:'tracking',position:{accuracy:7}},
    deviation:{phase:'ON_ROUTE',uncertain:true,distance:null,detail:'walkGap'}};
  assert.match(deviationStatus(state),/도보 상세선/);
  state.deviation={phase:'ON_ROUTE',uncertain:false,distance:0,detail:'origin'};
  assert.match(deviationStatus(state),/출발/);
});
