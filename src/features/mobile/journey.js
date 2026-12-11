import { guidanceText } from './guidance-copy.js';
import { routeSummary, deviationStatus } from '../navigation/views.js';
import { miniText } from './mini-route.js';
import { cameraText } from './camera.js';
import { facilityText } from './facilities.js';
import { localized } from '../../shared/contracts.js';
import { t } from './i18n.js';
import { escapeHTML as e, icon } from './html.js';
import { renderMenu } from './menu.js';
import { destinationCard, guidancePanel, sectorDock, placeName } from './guidance-ui.js';

function routeMinutes(route,language) {
 const minutes=route.summary?.totalMinutes ?? (route.steps.every(step=>Number.isFinite(step.durationMinutes))?route.steps.reduce((sum,step)=>sum+step.durationMinutes,0):null);
 return minutes===null?'—':new Intl.NumberFormat(language,{style:'unit',unit:'minute',unitDisplay:'short'}).format(minutes);
}
const routeCopy={ko:['경로 선택','경로 정보'],en:['Choose route','Route details'],ja:['経路を選択','経路情報'],zh:['选择路线','路线详情']};
export function routeToolbar(state) {
 const labels=routeCopy[state.language] || routeCopy.ko;
 const options=state.routeOptions?.length?state.routeOptions:[state.route];
 if(!state.route || !(state.route.provider==='ODsay' || options.length>1))return '';
 return `<div class="route-toolbar"><label class="route-choice"><span class="sr-only">${e(labels[0])}</span>${icon('route',18)}<select data-route-choice aria-label="${e(labels[0])}" ${state.busy?'disabled':''}>${options.map((route,i)=>`<option value="${i}" ${route.id===state.route.id?'selected':''}>${i+1} · ${e(routeMinutes(route,state.language))}</option>`).join('')}</select></label><button class="route-toolbar-diagram" data-action="route-diagram" aria-label="${e(miniText(state.language,'route'))}" title="${e(miniText(state.language,'route'))}">${icon('train',21)}</button><details class="route-info"><summary aria-label="${e(labels[1])}" title="${e(labels[1])}">${icon('chevron-down',20)}<span>ODsay</span></summary><div class="route-info-popover">${routeSummary(state)}${deviationStatus(state)}</div></details></div>`;
}

const previewCopy={ko:['경로를 선택하세요','안내 시작','장소 다시 선택'],en:['Choose your route','Start directions','Edit places'],ja:['経路を選んでください','案内を開始','場所を変更'],zh:['请选择路线','开始导航','修改地点']};
function renderRoutePreview(state) {
 const copy=previewCopy[state.language] || previewCopy.ko;
 return `<section class="route-preview"><h1>${e(copy[0])}</h1><div class="preview-options" role="group" aria-label="${e(copy[0])}">${state.routeOptions.map((route,i)=>`<button data-route-option="${i}" aria-pressed="${route.id===state.route.id}" ${state.busy?'disabled':''}><strong>${e(routeMinutes(route,state.language))}</strong><span>${e((route.summary?.transfers ?? route.steps.filter(step=>step.kind==='transfer').length)? t(state.language,'transfers').replace('{count}',route.summary?.transfers ?? route.steps.filter(step=>step.kind==='transfer').length):t(state.language,'noTransfer'))}</span></button>`).join('')}</div><p class="preview-path">${state.route.steps.filter(step=>step.kind==='ride').map(step=>e(guidanceText(state.language,step.transport==='bus'?'lineBus':'lineSubway',{line:step.line?.match(/\d+/)?.[0] || step.line || ''}))).join(' → ')}</p><div class="preview-summary">${routeSummary(state)}</div></section>`;
}
function previewDock(state) {const copy=previewCopy[state.language] || previewCopy.ko;return `<div class="preview-dock"><button class="primary" data-action="start-selected-route">${icon('route',20)}${e(copy[1])}</button><button class="secondary" data-action="edit-preview">${e(copy[2])}</button></div>`;}

export function renderJourney(state, config, draft, ui = {}) {
  const tr = key => e(t(state.language,key)), loc = names => e(localized(names,state.language));
  const search = ui.search || { query: '', results: [], status: 'idle' };
  const fieldValue = field => draft[`${field}Place`] ? localized(draft[`${field}Place`].name,state.language) : draft[field];
  const step = !state.routePreview && state.route?.steps[state.stepIndex];
  const toolbar = step ? routeToolbar(state) : '';
  const action = (name,label,symbol,cls='secondary') => `<button class="${cls}" data-action="${name}" ${state.busy?'disabled':''}>${symbol?icon(symbol,19):''}${tr(label)}</button>`;
  const results = `<section class="place-results ${search.field?'field-results':''}" data-search-field="${e(search.field || '')}" aria-label="${tr('placeResults')}" ${step || search.status==='idle'?'hidden':''}>
        <div class="results-heading"><span aria-live="polite">${tr(search.status==='loading'?'searching':'placeResults')}</span><button data-action="close-results" aria-label="${tr('close')}">${icon('close',18)}</button></div>
        ${search.status==='error'?`<p role="alert">${tr(search.error || 'errorNetwork')}</p>`:search.status==='done'&&!search.results.length?`<p role="status">${tr('noPlaces')}</p>`:search.results.map((place,index)=>search.field || config.mode==='demo'?`<button class="place-result" data-place-index="${index}">${icon('pin',20)}<span><strong>${loc(place.name)}</strong><small>${e(place.address)}</small></span>${icon('plus',18)}</button>`:`<div class="place-result"><span><strong>${loc(place.name)}</strong><small>${e(place.address)}</small></span>${['origin','destination'].map(field=>`<button type="button" class="secondary" data-place-index="${index}" data-field="${field}">${tr(field)}</button>`).join('')}</div>`).join('')}
        ${search.results.some(p=>p.id.startsWith('kakao:')) ? '<a class="search-attribution" href="https://map.kakao.com/" target="_blank" rel="noreferrer">Kakao</a>':''}${search.results.some(p=>p.source==='google')?'<span class="search-attribution">Google Maps</span>':''}${search.results.some(p=>p.source==='odsay')?'<span class="search-attribution">ODsay</span>':''}${search.results.some(p=>p.source==='osm')?'<span class="search-attribution">© OpenStreetMap</span>':''}
      </section>`;
  return `<main id="main-content" class="map-screen ${step || state.routePreview?'guidance-mode':''}" aria-label="${tr('journey')}">
    <section class="map-pane" aria-label="${tr('map')}"><div id="route-map" class="route-map"></div>
      <div class="map-topbar">${step?destinationCard(state):`<form id="place-search-form" class="floating-search" role="search"><label class="sr-only" for="place-query">${tr('placeSearch')}</label><input id="place-query" name="query" type="search" maxlength="80" value="${e(search.query)}" placeholder="${tr('placeSearch')}" autocomplete="off" enterkeyhint="search"><button type="submit" aria-label="${tr('searchPlaces')}" ${search.status==='loading'?'disabled':''}>${search.status==='loading'?'<span class="spinner"></span>':icon('search',22)}</button></form>`}${renderMenu(state.language)}</div>${step?`<div class="guidance-shortcuts"><button class="map-touch" data-action="facilities" aria-label="${e(facilityText(state.language,'facilities'))}">${icon('help-pin',23)}</button>${step.kind==='ride'?`<button class="map-touch" data-action="scan" aria-label="${tr('showDirection')}">${icon('compass',23)}</button>`:''}${step.kind==='ride'?`<button class="map-touch" data-action="camera" aria-label="${e(cameraText(state.language,'title'))}">${icon('camera',23)}</button>`:''}<button class="map-touch" data-action="help" aria-label="${tr('showQuestion')}">${icon('question-card',23)}</button></div>`:''}
      ${search.field?'':results}
    </section>
    <section class="route-sheet" aria-label="${tr('routePlanner')}">
      <button class="sheet-handle" role="slider" aria-label="${tr('adjustSheet')}" aria-orientation="vertical" aria-valuemin="116" aria-valuemax="680" aria-valuenow="320"><span></span></button>
      <div class="collapsed-summary"><span>${step?placeName(state.route.steps.at(-1).to,state.language):draft.destination?e(fieldValue('destination')):tr('destination')}</span><button data-action="expand-sheet" aria-label="${tr('expandSheet')}">${icon('chevron-up',20)}</button></div>
      <div class="sheet-content">${state.routePreview?renderRoutePreview(state):step?`<div class="guidance-body">${toolbar}${guidancePanel(state,config,{...ui,routeToolbar:!!toolbar})}</div>`:`<div class="sheet-title"><h1>${tr('routePlanner')}</h1><button class="swap-button" data-action="swap-places" aria-label="${tr('swapPlaces')}">${icon('swap',20)}</button></div>
        <form id="route-form" class="compact-route-form"><div class="compact-fields"><label class="route-field"><span class="field-symbol origin-symbol">${icon('locate',18)}</span><span class="field-label">${tr('origin')}</span><input id="origin" name="origin" aria-label="${tr('origin')}" ${state.busy?'disabled':''} value="${e(fieldValue('origin'))}" placeholder="${tr('originPlaceholder')}" maxlength="120" required autocomplete="off"><button type="button" data-action="origin-gps" aria-label="${tr('useCurrentLocation')}">${icon('locate',18)}</button></label><label class="route-field"><span class="field-symbol">${icon('pin',18)}</span><span class="field-label">${tr('destination')}</span><input id="destination" name="destination" aria-label="${tr('destination')}" ${state.busy?'disabled':''} value="${e(fieldValue('destination'))}" placeholder="${tr('destinationPlaceholder')}" maxlength="120" required autocomplete="off"></label></div><button class="route-submit" type="submit" ${state.busy?'disabled':''}>${icon('route',20)}${tr(state.busy?'searching':'search')}</button></form>
`}
        ${!step && state.error?`<div class="route-feedback" role="alert"><p>${icon('warning',18)}${tr(state.error)}</p>${action('dismiss','close',null,'text-button')}</div>`:''}
        ${!step && ['denied','unavailable','uncertain','locating'].includes(state.gps.status)?`<p class="gps-feedback" role="status">${tr(state.gps.status)}</p>`:''}
        ${!step && state.offRoute?`<section class="route-feedback" role="alert"><h2>${tr('offRoute')}</h2><p>${tr('offRouteBody')}</p>${action('recover','recover','route')}${action('help','help','help')}</section>`:''}

        ${search.field?results:''}
      </div>
      ${state.routePreview?previewDock(state):step?sectorDock(state,ui):''}
    </section>
  </main>`;
}
