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

test('the action card precedes the photo, including when no question is needed',()=>{
 const s=setup();
 for(const [status,title] of [['match','맞는 방향입니다'],['reverse','반대 방향입니다']]) {
   const html=renderCamera(s.get(),{photoOCR:true},null,{cameraResult:result(status)});
   assert.ok(html.includes(title));
   assert.ok(html.indexOf('data-photo-verdict')<html.indexOf('camera-preview'));
   assert.ok(!html.includes('class="camera-question"'));
 }
 s.update({boarded:true});
 const wall=result('match',{surface:'platform'});
 assert.ok(renderCamera(s.get(),{photoOCR:true},null,{cameraResult:wall}).includes('표지가 가리키는 방면은 맞습니다'));
 assert.equal(photoDirection(s.get(),wall).direction.status,'uncertain');
 assert.equal(photoDirection(s.get(),result('directionMismatch')).direction.status,'wrong');
});
