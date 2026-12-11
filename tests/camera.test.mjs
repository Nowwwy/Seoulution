import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createStore} from '../src/shared/store.js';
import {demoRoute,demoBusRoute} from '../server/providers/demo.mjs';
import {photoContext,photoDirection,photoJourneyKey} from '../src/features/recognition/photo-card.js';
import {checkPhoto,photoInput} from '../server/providers/photo-card.mjs';
import {renderCamera,cameraText} from '../src/features/mobile/camera.js';
const setup=()=>{const s=createStore();s.setRoute(demoRoute({}));return s;};
const result=(status='unknown',patch={})=>({status,action:'ask',message:'Check next stop',messageKo:'다음 역을 확인하세요',messages:{ko:'다음 역을 확인하세요',en:'Check next stop',ja:'次の駅を確認',zh:'确认下一站'},evidence:{line:'4호선',current:'',next:'',toward:'',stop:''},card:{visible:status==='unknown',ko:'이 방향이 맞나요?'},...patch});
test('camera context carries ordered remaining stops, boarding and selected language without guessed stops',()=>{
 const s=setup();assert.deepEqual(photoContext(s.get()).leg.stops,['명동','충무로','동대문역사문화공원']);
 s.update({boarded:true,language:'ja'});s.progressRide();const c=photoContext(s.get());
 assert.equal(c.state,'aboard');assert.equal(c.lang,'ja');assert.equal(c.leg.board,'충무로');assert.equal(c.leg.line,'4호선');assert.deepEqual(c.leg.stops,['충무로','동대문역사문화공원']);
 const old=photoJourneyKey(s.get());s.update({language:'zh',tab:'camera'});assert.equal(photoJourneyKey(s.get()),old);
 s.setRoute({...s.get().route});assert.notEqual(photoJourneyKey(s.get()),old);
 delete s.get().route.steps[0].stops;assert.deepEqual(photoContext(s.get()).leg.stops,[]);
 s.update({recoveryRequired:true});assert.equal(photoContext(s.get()),null);
});
test('photo decisions keep location evidence separate and never turn a wall arrow or bus stop mismatch into train motion',()=>{
 const s=setup();s.update({boarded:true});
 const reverse=result('reverse',{action:'alight',evidence:{line:'4호선',current:'명동',next:'회현'}});
 const mapped=photoDirection(s.get(),reverse);assert.equal(mapped.direction.status,'wrong');assert.equal(mapped.direction.selectedStation.id,'hoehyeon');assert.equal(mapped.current.id,'myeongdong');
 assert.equal(photoDirection(s.get(),{...reverse,action:'findPlatform'}).direction.status,'uncertain');
 assert.equal(photoDirection(s.get(),result('unknown',{reason:'conflict',evidence:{current:'충무로'}})).current,null);
 const bus=createStore();bus.setRoute(demoBusRoute());assert.equal(photoContext(bus.get()).leg.stopCode,'');
 assert.equal(photoDirection(bus.get(),result('stopMatch',{evidence:{stop:'12345'}})).direction.status,'uncertain');
 assert.equal(photoDirection(bus.get(),result('stopMismatch')).direction.status,'uncertain');
});
test('photo proxy sends original image bytes and strict context to OCR; handles missing config and upstream errors',async()=>{
 const raw=await readFile(new URL('../카메라기능+한국어카드/examples/synthetic-line4-blurry.jpg',import.meta.url));
 const input={image:'data:image/jpeg;base64,'+raw.toString('base64'),context:photoContext(setup().get())};let seen;
 const actual=await checkPhoto(input,{url:'http://127.0.0.1:4200',fetcher:async(url,options)=>{seen={url,options};return Response.json(result());}});
 assert.equal(actual.status,'unknown');assert.equal(seen.url.pathname,'/api/photo-card/check');assert.deepEqual(Buffer.from(await seen.options.body.get('photo').arrayBuffer()),raw);assert.deepEqual(JSON.parse(seen.options.body.get('context')),input.context);
 await assert.rejects(checkPhoto(input,{url:''}),/SERVICE_NOT_CONFIGURED/);
 await assert.rejects(checkPhoto(input,{url:'http://external.example'}),/SERVICE_NOT_CONFIGURED/);
 await assert.rejects(checkPhoto(input,{url:'http://127.0.0.1:4200',fetcher:async()=>new Response('',{status:422})}),/INVALID_IMAGE/);
 assert.throws(()=>photoInput({...input,context:{...input.context,leg:{...input.context.leg,line:''}}}),/INVALID_INPUT/);
 assert.throws(()=>photoInput({...input,image:'data:text/html;base64,'+'A'.repeat(150)}),/INVALID_IMAGE/);
});
test('camera view translates controls/result after language change and escapes OCR output',()=>{
 const s=setup();
 for(const language of ['ko','en','ja','zh']) {
  s.update({language,tab:'camera'});const html=renderCamera(s.get(),{photoOCR:true},null,{cameraResult:result('unknown',{message:'<script>bad</script>',card:{visible:true,ko:'<b>질문</b>'}})});
  assert.ok(html.includes(cameraText(language,'take')));assert.ok(html.includes(cameraText(language,'gallery')));assert.ok(html.includes(result().messages[language]));assert.ok(!html.includes('<b>질문</b>'));
  assert.ok(html.includes('capture="environment"'));assert.ok(html.includes('id="photo-gallery"'));
 }
 assert.ok(renderCamera(s.get(),{photoOCR:false},null).includes(cameraText(s.get().language,'unavailable')));
});

test('the transfer camera checks the outgoing platform without changing journey progress', () => {
 const store=setup(), route=store.get().route;
 for (const kind of ['transfer','walk']) {
  route.steps[1]={...route.steps[1],kind};
  store.update({stepIndex:1,stopIndex:2,locationEvidence:{source:'sign',location:route.steps[0].from}});
  const before=photoJourneyKey(store.get()), context=photoContext(store.get());
  assert.ok(context);
  assert.equal(context.state,'platform');
  assert.equal(context.leg.line,'2호선');
  assert.deepEqual(context.leg.stops.slice(0,2),['동대문역사문화공원','신당']);
  assert.equal(photoJourneyKey(store.get()),before);
 }
 store.update({stepIndex:3});
 assert.equal(photoContext(store.get()),null);
});

test('transfer verdict leads with the decision and planned direction in every language', () => {
 const store=setup();
 for (const [language,name] of Object.entries({ko:'신당',en:'Sindang',ja:'新堂',zh:'新堂'})) {
  store.update({stepIndex:1,language});
  for(const [status,toward] of [['match','신당'],['reverse','을지로4가']]){
   const cameraResult=result(status,{surface:'platform',evidence:{current:'동대문역사문화공원',toward}});
   const html=renderCamera(store.get(),{photoOCR:true},null,{cameraResult});
   const headline=html.match(/id="camera-verdict"[\s\S]*?<h2[^>]*>([\s\S]*?)<\/h2>/);
   assert.ok(headline);
   assert.ok(headline[1].includes(cameraText(language,status==='match'?'rightDirection':'oppositeDirection')));
   const target=html.match(/class="camera-target">([\s\S]*?)<\/div>/)?.[1] || '';
   assert.ok(target.includes(name) && target.includes('신당'));
   assert.ok(!target.includes('을지로4가'));
   assert.ok(html.indexOf('id="camera-verdict"')<html.indexOf('class="camera-preview"'));
  }
 }
});

test('unreadable signs and platform photos viewed aboard do not confirm train direction', () => {
 const store=setup();store.update({language:'en',boarded:true});
 for(const status of ['unknown','match','reverse']){
  const html=renderCamera(store.get(),{photoOCR:true},null,{cameraResult:result(status,{surface:'platform'})});
  const title=html.match(/id="camera-verdict"[\s\S]*?<h2[^>]*>([\s\S]*?)<\/h2>/)?.[1];
  assert.ok(title);
  assert.ok(!title.includes(cameraText('en','rightDirection')) && !title.includes(cameraText('en','oppositeDirection')));
 }
});
