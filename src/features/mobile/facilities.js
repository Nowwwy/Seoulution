import { facilityCategories } from '../../shared/facilities.js';
import { escapeHTML as e, icon } from './html.js';
import { renderMenu } from './menu.js';
import {facilityRadiusMeters} from '../../shared/facility-area.js';
import { t } from './i18n.js';
const rows={
  facilities:['주변 도움 시설','Nearby help','周辺のサポート施設','周边求助设施'],
  tourist:['관광안내소','Tourist information','観光案内所','旅游咨询处'],
  police:['파출소·지구대','Police station','交番・警察署','派出所'],
  hospital:['병원','Hospital','病院','医院'],
  pharmacy:['약국','Pharmacy','薬局','药店'],
  embassy:['대사관','Embassy','大使館','大使馆'],
  gpsArea:['현재 위치 반경 {radius}','Within {radius} of your location','現在地から半径{radius}','当前位置半径 {radius} 内'],
  mapArea:['보고 있던 지도 범위 안','Within the map area you were viewing','表示していた地図の範囲内','刚才查看的地图范围内'],
  gpsDistance:['현재 위치에서 {d} · 직선거리','{d} from your location · straight line','現在地から{d}（直線距離）','距当前位置 {d}（直线距离）'],
  mapDistance:['지도 중심에서 {d} · 직선거리','{d} from map centre · straight line','地図の中心から{d}（直線距離）','距地图中心 {d}（直线距离）'],
  loading:['주변 시설을 찾고 있어요…','Finding nearby facilities…','周辺施設を検索中…','正在查找周边设施…'],
  empty:['이 범위에 등록된 시설이 없어요.','No facilities of this type listed in this area.','この範囲には該当する施設が登録されていません。','此范围内没有收录该类设施。'],
  failed:['시설을 불러오지 못했어요. 연결을 확인하고 다시 시도해주세요.','Could not load facilities. Check your connection and try again.','施設を読み込めません。接続を確認して再試行してください。','无法加载设施，请检查网络后重试。'],
  config:['시설 검색 연결이 아직 설정되지 않았어요.','Facility search is not configured yet.','施設検索の接続がまだ設定されていません。','尚未配置设施搜索服务。'],
  noContext:['지도로 돌아가 원하는 지역을 표시한 뒤 다시 열어주세요.','Return to the map, show the area you want and reopen this list.','地図で地域を表示してから、もう一度開いてください。','请返回地图，显示目标区域后再打开列表。'],
  preview:['지도에서 보기','View on map','地図で見る','在地图上查看'],
  question:['이 시설을 목적지로 설정할까요?','Set this facility as your destination?','この施設を目的地に設定しますか？','将此设施设为目的地吗？'],
  confirm:['목적지로 설정','Set as destination','目的地に設定','设为目的地'],
  list:['목록으로','Back to list','一覧に戻る','返回列表'],
  checking:['도보 경로 확인 중…','Checking the walking route…','徒歩ルートを確認中…','正在查询步行路线…'],
  noWalk:['도보 경로를 확인하지 못했어요. 목적지로 설정하면 다른 경로를 찾습니다.','Walking route unavailable. Set the destination to search for another route.','徒歩ルートを確認できません。目的地に設定すると別のルートを検索します。','暂无步行路线。设为目的地后将搜索其他路线。'],
  needOrigin:['목적지로 설정한 뒤 출발지를 선택해 주세요.','Set the destination, then choose your starting point.','目的地に設定してから出発地を選んでください。','设为目的地后请选择出发地。'],
  foot:['도보 {m} · 약 {t}','Walk {m} · about {t}','徒歩 {m}・約{t}','步行 {m} · 约{t}'],
  retry:['다시 시도','Try again','再試行','重试'],
  demo:['시연용 시설 목록 · 위치는 대략적이며 실제 운영 정보가 아닙니다.','Demo facility list · approximate locations, not live availability.','デモ施設一覧・位置は概略で、実際の営業情報ではありません。','演示设施列表 · 位置为近似值，并非实时营业信息。'],
  source:['시설 검색: Kakao','Facility search: Kakao','施設検索：Kakao','设施搜索：Kakao'],
  results:['검색된 시설','Facilities found','検索された施設','找到的设施']
};
export const facilityText=(language,key)=>rows[key]?.[['ko','en','ja','zh'].indexOf(language)] || rows[key]?.[0] || key;
export function renderFacilities(state,view={status:'idle',category:'tourist',items:[]}) {
  const tr=key=>e(facilityText(state.language,key)), common=key=>e(t(state.language,key));
  const retry=`<button class="secondary" data-action="facilities-retry">${tr('retry')}</button>`;
  const gps=view.context?.scope==='gps';
  const distance=new Intl.NumberFormat(state.language,{style:'unit',unit:'meter',unitDisplay:'narrow',maximumFractionDigits:0});
  const radius=new Intl.NumberFormat(state.language,{style:'unit',unit:'kilometer',unitDisplay:'short'}).format(facilityRadiusMeters/1000);
  const area=gps ? facilityText(state.language,'gpsArea').replace('{radius}',radius) : facilityText(state.language,'mapArea');
  let content='';
  if(view.status==='loading') content=`<p class="facility-status" role="status"><span class="spinner"></span>${tr('loading')}</p>`;
  else if(view.status==='error') content=`<div class="facility-status facility-error" role="alert"><p>${tr(view.error==='SERVICE_NOT_CONFIGURED'?'config':'failed')}</p>${retry}</div>`;
  else if(view.status==='no-context' || !view.context) content=`<p class="facility-status" role="status">${tr('noContext')}</p>`;
  else if(view.status==='done' && !view.items.length) content=`<div class="facility-status" role="status"><p>${tr('empty')}</p>${retry}</div>`;
  else if(view.status==='done') content=`<section class="facility-list" aria-label="${tr('results')}">${view.items.map((facility,index)=>`<button type="button" class="facility-card facility-pick" data-facility-preview="${index}" ${state.busy?'disabled':''}><strong lang="ko" translate="no">${e(facility.name)}</strong>${Number.isFinite(facility.distanceMeters)?`<span class="facility-distance">${e(facilityText(state.language,gps?'gpsDistance':'mapDistance').replace('{d}',distance.format(facility.distanceMeters)))}</span>`:''}${facility.address?`<span class="facility-address" lang="ko" translate="no">${e(facility.address)}</span>`:''}<span class="facility-view">${icon('pin',18)}${tr('preview')}${icon('chevron-right',16)}</span></button>`).join('')}</section>`;
  return `<header class="dedicated-header"><button data-action="back-guidance" aria-label="${common('backGuidance')}">${icon('chevron-left',25)}</button><h1>${tr('facilities')}</h1>${renderMenu(state.language)}</header><main id="main-content" class="dedicated-main facilities-screen"><div class="facility-tabs" role="group" aria-label="${tr('facilities')}">${facilityCategories.map(category=>`<button data-facility-category="${category}" aria-pressed="${view.category===category}" ${state.busy?'disabled':''}>${tr(category)}</button>`).join('')}</div>${view.context?`<section class="facility-context"><strong>${e(area)}</strong></section>`:''}<h2 class="facility-heading">${tr(view.category)}</h2>${content}${view.source==='osm'?`<a class="search-attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>`:view.source==='demo'?`<p class="fine-print">${tr('demo')}</p>`:view.source==='kakao'?`<a class="search-attribution" href="https://map.kakao.com/" target="_blank" rel="noopener noreferrer">${tr('source')}</a>`:''}</main>`;
}
export function renderFacilityPreview(state,preview) {
  const tr=key=>e(facilityText(state.language,key));
  const {facility,route}=preview;
  const unit=(value,unit)=>new Intl.NumberFormat(state.language,{style:'unit',unit,unitDisplay:'short'}).format(value);
  const status=route?e(facilityText(state.language,'foot').replace('{m}',unit(route.steps[0].distanceMeters,'meter'))
    .replace('{t}',unit(route.summary.totalMinutes,'minute'))):tr(!preview.origin?'needOrigin':preview.loading?'checking':'noWalk');
  return `<header class="dedicated-header"><button data-action="facility-list" aria-label="${tr('list')}">${icon('chevron-left',25)}</button><h1>${tr('preview')}</h1></header>
    <main class="facility-preview"><section class="map-pane"><div id="route-map" class="route-map" aria-label="${e(facility.name)}"></div></section>
    <section class="facility-decision"><h2 lang="ko" translate="no">${e(facility.name)}</h2>${facility.address?`<p lang="ko" translate="no">${e(facility.address)}</p>`:''}
    <p role="status">${status}</p><strong>${tr('question')}</strong><div class="facility-buttons"><button class="secondary" data-action="facility-list">${tr('list')}</button>
    <button class="primary" data-action="facility-confirm">${tr('confirm')}</button></div></section></main>`;
}
