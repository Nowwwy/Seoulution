import {escapeHTML as e,icon} from './html.js';
import {renderMenu} from './menu.js';
import {t} from './i18n.js';
import {photoContext, photoRideState} from '../recognition/photo-card.js';
import {placeName} from './guidance-ui.js';
import {currentStep, guidanceLocations, plannedNextStation, transferRide} from '../../shared/guidance.js';
const rows={
 camera:['카메라','Camera','カメラ','拍照'],card:['한국어 카드','Korean card','韓国語カード','韩语卡片'],
 title:['사진으로 방향 확인','Check a sign photo','写真で方向を確認','拍照确认方向'],
 intro:['역명·다음 역·화살표가 잘 보이게 표지를 찍어주세요.','Photograph a sign with the station, next stop or arrow clearly visible.','駅名・次の駅・矢印がはっきり見えるように撮影してください。','请拍清站名、下一站或方向箭头。'],
 take:['사진 촬영','Take photo','写真を撮る','拍摄照片'],gallery:['사진 선택','Choose photo','写真を選ぶ','选择照片'],
 analyze:['이 사진으로 확인','Check this photo','この写真で確認','确认此照片'],
 loading:['사진을 읽고 있어요…','Reading your photo…','写真を読み取り中…','正在识别照片…'],
 empty:['확인할 표지 사진','A sign to check','確認する案内表示','待确认的标志'],
 photoAlt:['선택한 표지 사진','Selected sign photo','選択した案内表示の写真','已选标志照片'],
 unavailable:['카메라 판독 연결이 아직 준비되지 않았어요. 인접역이나 질문 카드로 확인해주세요.','Photo recognition is not connected yet. Use next-station choices or the Korean card.','写真判読はまだ接続されていません。隣接駅か韓国語カードで確認してください。','尚未连接照片识别，请使用相邻站选项或韩语卡片确认。'],
 invalid:['JPEG·PNG·WebP 사진을 12MB 이하로 선택해주세요.','Choose a JPEG, PNG or WebP photo up to 12MB.','12MB以下のJPEG・PNG・WebP写真を選んでください。','请选择不超过12MB的JPEG、PNG或WebP照片。'],
 failed:['사진을 확인하지 못했어요. 다시 시도하거나 한국어 카드를 보여주세요.','Could not check the photo. Try again or show the Korean card.','写真を確認できません。再試行するか韓国語カードを見せてください。','无法确认照片，请重试或出示韩语卡片。'],
 privacy:['선택한 사진은 판독 서버로 전송됩니다. 얼굴과 개인정보는 피해서 찍어주세요.','The selected photo is sent to the recognition server. Avoid faces and personal information.','選択した写真は判読サーバーへ送信されます。顔や個人情報を写さないでください。','所选照片将发送至识别服务器，请避免拍摄人脸和个人信息。'],
 noContext:['지하철·버스의 안내 위치를 확인한 뒤 사진으로 방향을 확인해주세요.','Confirm your current subway or bus step before checking a photo.','地下鉄・バスの案内位置を確認してから撮影してください。','请先确认地铁或公交导航位置，再拍照确认方向。'],
 rightDirection:['맞는 방향이에요','Right direction','正しい方向です','方向正确'],
 oppositeDirection:['반대 방향이에요','Opposite direction','反対方向です','方向相反'],
 unclear:['방향을 확인할 수 없어요','Direction unclear','方向を確認できません','暂时无法确认方向'],
 checkTrain:['차내 전광판을 확인하세요','Check the display inside the train','車内の案内表示を確認してください','请核对车内显示屏'],
 platformFromTrain:['승강장 표지의 화살표만으로는 탄 열차의 방향을 알 수 없어요. 차내 전광판의 다음 역을 확인하세요.','A platform arrow identifies the platform. Check the next stop on the display inside your train.','ホームの矢印はホームの方向を示します。乗車中の列車の次の駅は車内表示で確認してください。','站台箭头指示的是站台方向。请查看车内显示屏，确认所乘列车的下一站。'],
 platformToward:['이 역 방면 승강장으로 가세요','Look for the platform toward','この駅方面のホームへ','请前往开往此站方向的站台'],
 plannedNext:['경로상 다음 역','Next station on your route','経路上の次の駅','路线上的下一站'],
 placeMatch:['경로에 있는 역이에요','This station is on your route','経路上の駅です','此站在您的路线上'],
 placeMismatch:['다른 역이에요','This is a different station','別の駅です','这不是预定的车站'],
 stopMatch:['탑승할 정류장이에요','This is your bus stop','乗車予定のバス停です','这是您要上车的公交站'],
 stopMismatch:['다른 정류장이에요','This is a different bus stop','別のバス停です','这不是预定的公交站'],
 ask:['주변 사람에게 이 질문을 보여주세요.','Show this question to someone nearby.','近くの人にこの質問を見せてください。','请向身边的人出示此问题。'],
 manual:['다음 역을 직접 선택해 확인','Check the next station manually','次の駅を選んで確認','选择下一站确认'],
 recheck:['선택 언어로 다시 확인해주세요.','Check again in your selected language.','選択した言語でもう一度確認してください。','请使用所选语言重新确认。']
};
export const cameraText=(language,key)=>rows[key]?.[['ko','en','ja','zh'].indexOf(language)] || rows[key]?.[0] || key;

function cameraVerdict(state, result) {
 const {language,boarded}=state, tr=key=>e(cameraText(language,key));
 const ride=currentStep(state);
 const wallSeenAboard=boarded && (result.surface==='platform' || result.action==='findPlatform');
 const titles={match:'rightDirection',reverse:'oppositeDirection',directionMismatch:'oppositeDirection',unknown:'unclear'};
 const title=wallSeenAboard && ['match','reverse','directionMismatch'].includes(result.status)
   ? 'checkTrain' : titles[result.status] || result.status;
 const positive=['rightDirection','placeMatch','stopMatch'].includes(title);
 // The target comes from the itinerary. An arrow on the wrong platform points the other way.
 const observed=result.evidence.current;
 const index=observed ? ride.stops?.findIndex(p=>p.name.ko===observed) : state.stopIndex;
 const at=observed && observed===ride.from.name.ko ? 0 : index;
 const next=ride.transport!=='bus' && Number.isInteger(at) && at>=0 && !['placeMismatch','stopMismatch'].includes(result.status)
   ? plannedNextStation(ride,at) : null;
 const showPlatform=next && !boarded && ['rightDirection','oppositeDirection'].includes(title);
 const message=result.messages?.[language] || (language==='ko'?result.messageKo:language===result.language?result.message:cameraText(language,'recheck'));
 const evidence=Object.values(result.evidence).filter(v=>typeof v==='string' && v).join(' · ');
 return `<section id="camera-verdict" class="camera-result${positive?'':' warning'}" tabindex="-1" aria-labelledby="camera-verdict-title">
   <h2 id="camera-verdict-title">${icon(positive?'check':'warning',26)}${tr(title)}</h2>
   ${next?`<div class="camera-target"><span>${tr(showPlatform?'platformToward':'plannedNext')}</span>${placeName({name:next},language)}</div>`:''}
   ${!showPlatform?`<p>${title==='checkTrain'?tr('platformFromTrain'):e(message)}</p>`:''}
   ${result.card.visible?`<div class="camera-question"><p>${tr('ask')}</p><strong lang="ko">${e(result.card.ko)}</strong></div>`:''}
   ${evidence?`<details class="camera-evidence"><summary>${e(t(language,'readText'))}</summary><p translate="no">${e(evidence)}</p></details>`:''}
 </section>`;
}

export function renderCamera(journey,config,photo,ui={}) {
 const state=photoRideState(journey), language=state.language, tr=key=>e(cameraText(language,key)), common=key=>e(t(language,key));
 const context=photoContext(journey), current=guidanceLocations(state).current, result=ui.cameraResult;
 const confirmed=state.locationEvidence?.source==='sign' || (current && result?.evidence.current===current.name.ko && ['match','reverse','placeMatch'].includes(result.status));
 const input=(id,label,iconName,capture='')=>`<label class="${capture?'primary':'secondary'} file-label">${icon(iconName,21)}${tr(label)}<input id="${id}" type="file" accept="image/jpeg,image/png,image/webp" ${capture} ${state.busy?'disabled':''}></label>`;
 return `<header class="dedicated-header"><button data-action="back-guidance" aria-label="${common('backGuidance')}">${icon('chevron-left',25)}</button><h1>${tr('title')}</h1>${renderMenu(language)}</header>
 <main id="main-content" class="dedicated-main camera-screen">
 ${!context?`<p class="dedicated-intro">${tr('noContext')}</p>`:`
   ${result?cameraVerdict(state,result):''}
   <section class="camera-context">${placeName(current,language)}<span class="location-source">${common(confirmed?'sourceSign':'sourceRoute')}</span></section>
   ${!result?`<p class="dedicated-intro">${tr('intro')}</p>`:''}
   <div class="camera-preview">${photo?`<img src="${e(photo)}" alt="${tr('photoAlt')}">`:`${icon('camera',45)}<span>${tr('empty')}</span>`}</div>
   <div class="camera-inputs">${input('photo','take','camera','capture="environment"')}${input('photo-gallery','gallery','image')}</div>
   <button class="primary full-width camera-submit" data-action="camera-analyze" ${!photo || state.busy || !config.photoOCR?'disabled':''}>${state.busy?'<span class="spinner"></span>':icon('scan',21)}${tr(state.busy?'loading':'analyze')}</button>
   ${!config.photoOCR?`<p class="camera-notice" role="status">${tr('unavailable')}</p>`:''}
   <p class="fine-print">${tr('privacy')}</p>
   ${ui.cameraError?`<p class="camera-notice" role="alert">${tr(ui.cameraError)}</p>`:''}`}
 <div class="camera-fallback">
   ${transferRide(journey)?`<button class="secondary full-width" data-action="back-guidance">${icon('chevron-left',21)}${common('backGuidance')}</button>`:`<button class="secondary full-width" data-action="scan">${icon('compass',21)}${tr('manual')}</button>`}
   <button class="primary full-width" data-action="help">${icon('question-card',22)}${common('questionCard')}</button>
 </div></main>`;
}
