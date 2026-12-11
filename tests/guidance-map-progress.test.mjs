import test from 'node:test';
import assert from 'node:assert/strict';
import {demoRoute} from '../server/providers/demo.mjs';
import {createStore} from '../src/shared/store.js';
import {renderRecommendations} from '../src/features/mobile/journey.js';
import {guidancePanel} from '../src/features/mobile/guidance-ui.js';
import * as drawing from '../src/features/navigation/journey-path.js';
import {mobileRoute} from '../server/providers/navigation.mjs';

test('candidate cards identify subway and bus services and preserve named routes',()=>{
  const route=demoRoute({});
  const bus={...route.steps[0],transport:'bus',line:'성동13'};
  route.steps.push(bus);
  for (const [language,expected] of Object.entries({
    ko:'지하철 4호선 → 지하철 2호선 → 성동13번 버스', en:'Subway Line 4 → Subway Line 2 → Bus 성동13',
    ja:'地下鉄4号線 → 地下鉄2号線 → 성동13番バス', zh:'地铁4号线 → 地铁2号线 → 성동13路公交车'
  })) assert.ok(renderRecommendations({language},{options:[route]}).includes(expected));
});

test('the map follows confirmed stops, completed legs and undo, ignoring a previewed step',()=>{
  const store=createStore(),route=demoRoute({});store.setRoute(route);
  const paths=()=>drawing.stepProgressPaths(store.get(),0);
  assert.equal(paths().some(piece=>piece.passed),false);
  store.completeSector();store.progressRide();
  assert.equal(paths()[0].passed,true);
  assert.equal(paths().at(-1).passed,false);
  store.update({timelineFocusIndex:2});
  assert.deepEqual(drawing.guidanceMapPlace(store.get()),route.steps[0].stops[1]);
  store.completeSector();assert.ok(paths().every(piece=>piece.passed));
  store.undoSector();assert.equal(paths().at(-1).passed,false);
});

test('walk banner identifies its start and boarding target even when GPS previews the next ride',()=>{
  const store=createStore(),route=demoRoute({origin:'명동성당',originCoordinates:[126.987,37.563]});
  Object.assign(route.steps[0],{distanceMeters:310,durationMinutes:5});
  store.setRoute(route);store.update({timelineFocusIndex:1});
  const html=guidancePanel(store.get(),{mode:'service'});
  assert.match(html,/도보 출발/);assert.match(html,/명동성당/);assert.match(html,/탑승할 곳/);
  assert.match(html,/지하철 4호선/);assert.match(html,/310\s?m/);assert.match(html,/5분/);
});

test('walking GPS shades only the traveled part of a verified path and preserves gaps',()=>{
  const store=createStore(),route=demoRoute({originCoordinates:[127,37]});
  const parts=[[[127,37],[127.001,37]],[[127.002,37],[127.004,37]]];
  Object.assign(route.steps[0],{geometry:parts[0],geometryParts:parts,geometryStatus:'VERIFIED'});
  store.setRoute(route);
  const position={coordinates:[127.003,37],accuracy:7,timestamp:Date.now()};
  const draw=fix=>{
    store.update({gps:{status:'tracking',position:fix}});
    return drawing.stepProgressPaths(store.get(),0);
  };
  const pieces=draw(position);
  assert.deepEqual(pieces.map(p=>p.passed),[true,true,false]);
  assert.deepEqual(pieces[0].path,parts[0]);
  assert.deepEqual(pieces[1].path,[parts[1][0],position.coordinates]);
  assert.deepEqual(pieces[2].path,[position.coordinates,parts[1][1]]);
  for(const change of [{accuracy:180},{timestamp:0},{coordinates:[127,38]}]) {
    assert.ok(draw({...position,...change}).every(piece=>!piece.passed));
  }
  Object.assign(route.steps[0],{geometry:null,geometryParts:[],geometryStatus:'UNAVAILABLE'});
  assert.ok(draw(position).every(piece=>!piece.passed));
});

test('the walking target is the following boarding station when its provider name exists only in the stop list',()=>{
  const origin={lng:126.98,lat:37.56}, board={lng:126.986,lat:37.561}, end={lng:126.995,lat:37.561};
  const route=mobileRoute({routeId:'station-walk',origin,destination:{coordinate:end},legs:[
    {legId:'walk',mode:'WALK',distanceMeters:250,sectionMinutes:4,geometryStatus:'UNAVAILABLE'},
    {legId:'ride',mode:'SUBWAY',lineName:'4호선',geometryStatus:'UNAVAILABLE',stations:[{name:'명동',coordinate:board},{name:'충무로',coordinate:end}]}
  ]},{origin:'명동성당',destination:'충무로역'});
  assert.equal(route.steps[0].to.name.ko,'명동');
  assert.equal(route.steps[0].to.name.en,route.steps[1].from.name.en);
  assert.deepEqual(route.steps[0].to.coordinates,[126.986,37.561]);
});
