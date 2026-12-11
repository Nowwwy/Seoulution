import {escapeHTML as e,icon} from './html.js';
import {renderMenu} from './menu.js';
import {t} from './i18n.js';
import {photoContext} from '../recognition/photo-card.js';
import {placeName} from './guidance-ui.js';
import {guidanceLocations} from '../../shared/guidance.js';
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
 result:['사진 확인 결과','Photo result','写真の確認結果','照片确认结果'],
 ask:['주변 사람에게 이 질문을 보여주세요.','Show this question to someone nearby.','近くの人にこの質問を見せてください。','请向身边的人出示此问题。'],
 manual:['다음 역을 직접 선택해 확인','Check the next station manually','次の駅を選んで確認','选择下一站确认'],
 recheck:['선택 언어로 다시 확인해주세요.','Check again in your selected language.','選択した言語でもう一度確認してください。','请使用所选语言重新确认。']
};
export const cameraText=(language,key)=>rows[key]?.[['ko','en','ja','zh'].indexOf(language)] || rows[key]?.[0] || key;
export function renderCamera(state,config,photo,ui={}) {
 const tr=key=>e(cameraText(state.language,key)),common=key=>e(t(state.language,key)),context=photoContext(state),current=guidanceLocations(state).current,result=ui.cameraResult;
 const message=result?.messages?.[state.language] || (state.language==='ko'?result?.messageKo:state.language===result?.language?result?.message:cameraText(state.language,'recheck'));
 const warning=result && !['match','stopMatch','placeMatch'].includes(result.status);
 return `<header class="dedicated-header"><button data-action="back-guidance" aria-label="${common('backGuidance')}">${icon('chevron-left',25)}</button><h1>${tr('title')}</h1>${renderMenu(state.language)}</header><main id="main-content" class="dedicated-main camera-screen">${!context?`<p class="dedicated-intro">${tr('noContext')}</p>`:`<section class="camera-context">${placeName(current,state.language)}<span class="location-source">${common(state.locationEvidence?.source==='sign'?'sourceSign':'sourceRoute')}</span></section><p class="dedicated-intro">${tr('intro')}</p><div class="camera-preview">${photo?`<img src="${e(photo)}" alt="${tr('photoAlt')}">`:`${icon('camera',45)}<span>${tr('empty')}</span>`}</div><div class="camera-inputs"><label class="primary file-label">${icon('camera',21)}${tr('take')}<input id="photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" ${state.busy?'disabled':''}></label><label class="secondary file-label">${icon('image',21)}${tr('gallery')}<input id="photo-gallery" type="file" accept="image/jpeg,image/png,image/webp" ${state.busy?'disabled':''}></label></div><button class="primary full-width camera-submit" data-action="camera-analyze" ${!photo || state.busy || !config.photoOCR?'disabled':''}>${state.busy?'<span class="spinner"></span>':icon('scan',21)}${tr(state.busy?'loading':'analyze')}</button>${!config.photoOCR?`<p class="camera-notice" role="status">${tr('unavailable')}</p>`:''}<p class="fine-print">${tr('privacy')}</p>${ui.cameraError?`<p class="camera-notice" role="alert">${tr(ui.cameraError)}</p>`:''}${result?`<section class="camera-result ${warning?'warning':''}" aria-live="polite"><h2>${icon(warning?'warning':'check',22)}${tr('result')}</h2><p>${e(message)}</p>${Object.values(result.evidence).some(v=>v)?`<div class="camera-evidence"><span>${common('readText')}</span><p translate="no">${e(Object.values(result.evidence).filter(v=>typeof v==='string' && v).join(' · '))}</p></div>`:''}${result.card.visible?`<div class="camera-question"><p>${tr('ask')}</p><strong lang="ko">${e(result.card.ko)}</strong></div>`:''}</section>`:''}`}<div class="camera-fallback"><button class="secondary full-width" data-action="scan">${icon('compass',21)}${tr('manual')}</button><button class="primary full-width" data-action="help">${icon('question-card',22)}${common('questionCard')}</button></div></main>`;
}
