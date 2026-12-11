import {photoContext} from '../src/features/recognition/photo-card.js';
import {railLineLabel} from '../src/shared/rail-lines.js';
import {railStationNames} from '../server/providers/rail-stations.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {demoRoute} from '../server/providers/demo.mjs';
import {createStore} from '../src/shared/store.js';
import {renderRecommendations} from '../src/features/mobile/journey.js';
import {guidancePanel, sectorDock} from '../src/features/mobile/guidance-ui.js';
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

function transferPanel(route, language, index = 1) {
  const store = createStore(language);
  store.setRoute(route);
  store.update({stepIndex: index});
  return guidancePanel(store.get(), {mode: 'service', photoOCR:true});
}

test('transfer banner shows the outgoing line and the display station in all four languages', () => {
  const route = demoRoute({});
  for (const [language, instruction, display, name] of [
    ['ko', '2호선 환승 표지를 따라가세요', '전광판에서 확인할 다음 역', '신당'],
    ['en', 'Follow the signs for Line 2', 'Next station on the display', 'Sindang'],
    ['ja', '2号線の乗り換え案内に従ってください', '電光掲示板で確認する次の駅', '新堂'],
    ['zh', '请跟随2号线换乘指示', '在显示屏上确认下一站', '新堂']
  ]) {
    const panel = transferPanel(route, language);
    assert.ok(panel.includes(instruction), instruction);
    assert.ok(panel.includes(display), display);
    assert.match(panel, /data-swipe-ignore data-action="transfer-camera"/);
    assert.ok(panel.includes('>' + name + '</strong>'), name);
    if (language !== 'ko') assert.match(panel, /lang="ko">신당</);
    assert.doesNotMatch(panel, /class="current-place"|class="alight-place"/);
  }
});

test('each transfer follows its own outgoing service, including a different line and a bus', () => {
  const route = demoRoute({});
  const [ride4, transfer, ride2, arrival] = route.steps;
  route.steps = [ride4, transfer, ride2, {...transfer, from: ride2.to, to: ride4.from}, ride4, arrival];
  const second = transferPanel(route, 'en', 3);
  assert.match(second, /Follow the signs for Line 4/);
  assert.match(second, />Chungmuro<\/strong>/);
  assert.doesNotMatch(second, />Sindang<\/strong>/);
  route.steps[4] = {...ride4, transport: 'bus', line: '507'};
  const bus = transferPanel(route, 'en', 3);
  assert.match(bus, /Go to the stop for Bus 507/);
  assert.match(bus, />Myeongdong<\/strong>/);
  assert.doesNotMatch(bus, /Next station on the display/);
});

test('a missing stop list can use provider next-station evidence but never substitutes the alighting station', () => {
  const route = demoRoute({});
  const ride = route.steps[2];
  delete ride.stops;
  assert.match(transferPanel(route, 'en'), />Sindang<\/strong>/);
  ride.expectedNext = [];
  const unknown = transferPanel(route, 'en');
  assert.match(unknown, /Follow the signs for Line 2/);
  assert.match(unknown, /Next station unavailable/);
  assert.match(unknown, /data-action="help"/);
  assert.doesNotMatch(unknown, />Seongsu<\/strong>/);
});

test('a provider walking link between transit legs keeps its boarding guidance and walking distance', () => {
  const route = demoRoute({});
  Object.assign(route.steps[1], {kind: 'walk', distanceMeters: 85});
  const html = transferPanel(route, 'en');
  assert.match(html, /Follow the signs for Line 2/);
  assert.match(html, /85\s?m/);
});

test('a rail-to-bus transfer is completed at the bus stop', () => {
  const store = createStore('en');
  const route = demoRoute({});
  Object.assign(route.steps[2], {transport: 'bus', line: '507'});
  store.setRoute(route);
  store.update({stepIndex: 1});
  assert.match(sectorDock(store.get()), /I reached the bus stop/);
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

test('dotted provider line names resolve the transfer, station labels and camera target in every language', () => {
  const coords=(lng,lat)=>({lng,lat});
  const wang=coords(127.0381,37.5612), forest=coords(127.0447,37.5436);
  const input={origin:'왕십리역',destination:'서울숲역',originCoordinates:[wang.lng,wang.lat],destinationCoordinates:[forest.lng,forest.lat]};
  const walk={legId:'transfer',mode:'WALK',sectionMinutes:2,start:wang,end:wang,geometryStatus:'UNAVAILABLE'};
  const subway={legId:'rail',mode:'SUBWAY',lineName:'수도권 수인.분당선',startName:'왕십리',endName:'서울숲',start:wang,end:forest,
    stations:[{name:'왕십리',coordinate:wang},{name:'서울숲',coordinate:forest}],geometryStatus:'UNAVAILABLE'};
  const incoming={...subway,legId:'incoming',lineName:'2호선',startName:'상왕십리',endName:'왕십리',
    stations:[{name:'상왕십리',coordinate:coords(127.029,37.565)},{name:'왕십리',coordinate:wang}]};
  const route=mobileRoute({routeId:'transfer-seoul-forest',origin:wang,destination:{coordinate:forest},legs:[incoming,walk,subway]},input);
  const ride=route.steps[2];
  assert.equal(ride.line,subway.lineName);
  for(const [lang,line,station] of [
    ['ko','수인분당선','서울숲'],['en','Suin–Bundang Line','Seoul-forest'],['ja','水仁・盆唐線','ソウルスプ'],['zh','水仁盆唐线','首尔林']
  ]){
    const panel=transferPanel(route,lang), state={route,stepIndex:1,language:lang};
    assert.ok(panel.includes(line),lang+' transfer line');
    assert.equal(ride.stops[1].name[lang],station);
    assert.equal(ride.expectedNext[0][lang],station);
    assert.equal(ride.from.name[lang],{ko:'왕십리',en:'Wangsimni',ja:'ワンシムニ',zh:'往十里'}[lang]);
    assert.ok(panel.includes('>'+station+'</strong>'));
    if(lang!=='ko')assert.ok(panel.includes('<small lang="ko">서울숲</small>'));
    assert.equal(photoContext(state).leg.line,'수인분당선');
  }
});

test('rail lookup normalizes delimiters only on recognized names and preserves namesakes on separate lines', () => {
  for (const raw of ['수인.분당선','수도권 수인 · 분당선','수인ㆍ분당선','수인분당선']) {
    assert.equal(railLineLabel(raw,'zh'),'水仁盆唐线');
    assert.equal(railStationNames('서울숲',raw).zh,'首尔林');
  }
  assert.equal(railStationNames('서울숲','신분당선').zh,'서울숲');
  assert.equal(railLineLabel('GTX-A','en'),'GTX-A');
  assert.equal(railLineLabel('미확인.지선','en'),'미확인.지선');
});
