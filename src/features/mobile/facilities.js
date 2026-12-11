import { facilityCategories, walkingURL } from '../../shared/facilities.js';
import { escapeHTML as e, icon } from './html.js';
import { renderMenu } from './menu.js';
import { placeName } from './guidance-ui.js';
import { t } from './i18n.js';
const rows={
  facilities:['주변 도움 시설','Nearby help','周辺のサポート施設','周边求助设施'],
  tourist:['관광안내소','Tourist information','観光案内所','旅游咨询处'],
  police:['파출소','Police station','交番','派出所'],
  hospital:['병원','Hospital','病院','医院'],
  corridor:['현재 안내 위치부터 목적지까지의 경로 주변','Along your remaining route','現在の案内地点から目的地までの経路周辺','当前导航位置至目的地的路线周边'],
  loading:['주변 시설을 찾고 있어요…','Finding nearby facilities…','周辺施設を検索中…','正在查找周边设施…'],
  empty:['이 경로 주변에서 해당 시설을 찾지 못했어요. 다른 종류를 선택해보세요.','No matching facilities found near this route. Try another category.','この経路周辺に該当する施設が見つかりません。他の種類をお試しください。','这条路线周边未找到该类设施，请尝试其他类别。'],
  failed:['시설을 불러오지 못했어요. 연결을 확인하고 다시 시도해주세요.','Could not load facilities. Check your connection and try again.','施設を読み込めません。接続を確認して再試行してください。','无法加载设施，请检查网络后重试。'],
  config:['시설 검색 연결이 아직 설정되지 않았어요.','Facility search is not configured yet.','施設検索の接続がまだ設定されていません。','尚未配置设施搜索服务。'],
  noContext:['안내 중인 위치를 확인한 뒤 시설을 찾아주세요.','Confirm your guidance location before searching for facilities.','案内中の位置を確認してから施設を検索してください。','请先确认导航位置，再搜索设施。'],
  walking:['도보 길찾기 열기','Open walking directions','徒歩ルートを開く','打开步行路线'],
  depart:['이 시설에서 다시 출발','Start from this facility','この施設から再出発','从此设施重新出发'],
  recalculating:['경로 다시 찾는 중…','Recalculating…','経路を再検索中…','正在重新规划…'],
  recalcFailed:['경로를 다시 찾지 못했어요. 기존 길안내는 유지됩니다. 다시 시도해주세요.','Could not recalculate. Your previous guidance is preserved. Please try again.','経路を再検索できません。元の案内を保持しています。再試行してください。','无法重新规划，已保留原来的导航，请重试。'],
  retry:['다시 시도','Try again','再試行','重试'],
  demo:['시연용 시설 목록 · 위치는 대략적이며 실제 운영 정보가 아닙니다.','Demo facility list · approximate locations, not live availability.','デモ施設一覧・位置は概略で、実際の営業情報ではありません。','演示设施列表 · 位置为近似值，并非实时营业信息。'],
  source:['시설 검색: Kakao','Facility search: Kakao','施設検索：Kakao','设施搜索：Kakao'],
  results:['검색된 시설','Facilities found','検索された施設','找到的设施']
};
export const facilityText=(language,key)=>rows[key]?.[['ko','en','ja','zh'].indexOf(language)] || rows[key]?.[0] || key;
export function renderFacilities(state,view={status:'idle',category:'tourist',items:[]}) {
  const tr=key=>e(facilityText(state.language,key)), common=key=>e(t(state.language,key));
  const retry=`<button class="secondary" data-action="facilities-retry">${tr('retry')}</button>`;
  let content='';
  if(view.status==='loading') content=`<p class="facility-status" role="status"><span class="spinner"></span>${tr('loading')}</p>`;
  else if(view.status==='error') content=`<div class="facility-status facility-error" role="alert"><p>${tr(view.error==='SERVICE_NOT_CONFIGURED'?'config':'failed')}</p>${retry}</div>`;
  else if(view.status==='no-context' || !view.context) content=`<p class="facility-status" role="status">${tr('noContext')}</p>`;
  else if(view.status==='done' && !view.items.length) content=`<div class="facility-status" role="status"><p>${tr('empty')}</p>${retry}</div>`;
  else if(view.status==='done') content=`<section class="facility-list" aria-label="${tr('results')}">${view.items.map((facility,index)=>`<article class="facility-card"><h2 lang="ko" translate="no">${e(facility.name)}</h2><p class="facility-address" lang="ko" translate="no">${e(facility.address)}</p><div class="facility-actions"><a class="secondary" href="${e(walkingURL(view.context.anchor,facility))}" target="_blank" rel="noopener noreferrer">${icon('walk',19)}${tr('walking')}${icon('chevron-right',16)}</a><button class="primary" data-facility-depart="${index}" ${state.busy?'disabled':''}>${icon('route',19)}${tr(state.busy?'recalculating':'depart')}</button></div></article>`).join('')}</section>`;
  return `<header class="dedicated-header"><button data-action="back-guidance" aria-label="${common('backGuidance')}">${icon('chevron-left',25)}</button><h1>${tr('facilities')}</h1>${renderMenu(state.language)}</header><main id="main-content" class="dedicated-main facilities-screen"><div class="facility-tabs" role="group" aria-label="${tr('facilities')}">${facilityCategories.map(category=>`<button data-facility-category="${category}" aria-pressed="${view.category===category}" ${state.busy?'disabled':''}>${tr(category)}</button>`).join('')}</div>${view.context?`<section class="facility-context"><p>${tr('corridor')}</p><div>${placeName(view.context.current,state.language)}<span aria-hidden="true">→</span>${placeName(view.context.destination,state.language)}</div><span class="location-source">${common(state.locationEvidence?.source==='sign'?'sourceSign':'sourceRoute')}</span></section>`:''}<h2 class="facility-heading">${tr(view.category)}</h2>${view.departError?`<p class="facility-error" role="alert">${tr('recalcFailed')}</p>`:''}${content}${view.source==='demo'?`<p class="fine-print">${tr('demo')}</p>`:view.source==='kakao'?`<a class="search-attribution" href="https://map.kakao.com/" target="_blank" rel="noopener noreferrer">${tr('source')}</a>`:''}</main>`;
}
