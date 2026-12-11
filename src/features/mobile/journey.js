import {readableAddress} from '../../shared/search-intent.js';
import { transitLabel } from './guidance-copy.js';
import { routeSummary } from '../navigation/views.js';
import { transferCountLabel } from '../navigation/i18n.js';
import { cameraText } from './camera.js';
import { facilityText } from './facilities.js';
import { localized } from '../../shared/contracts.js';
import { t } from './i18n.js';
import { escapeHTML as e, icon } from './html.js';
import { renderMenu } from './menu.js';
import { destinationCard, guidancePanel, sectorDock, placeName } from './guidance-ui.js';

const recommendationCopy={ko:['경로를 선택하면 안내를 시작합니다','장소 수정'],en:['Choose a route to start directions','Edit places'],ja:['経路を選ぶと案内を開始します','場所を変更'],zh:['选择路线后开始导航','修改地点']};
function totalMinutes(route) {
  const total = route.summary?.totalMinutes;
  if (Number.isFinite(total) && total >= 0) return total;
  if (!route.steps.length || !route.steps.every(step => Number.isFinite(step.durationMinutes) && step.durationMinutes >= 0)) return null;
  return route.steps.reduce((sum, step) => sum + step.durationMinutes, 0);
}

function compareRoutes(options, language) {
  const times = options.map(totalMinutes);
  const comparable = times.length > 1 && times.every(time => time !== null);
  const shortest = comparable ? Math.min(...times) : null;
  const formatTime = new Intl.NumberFormat(language, {style:'unit', unit:'minute', unitDisplay:'short'});
  return options.map((route, index) => {
    const rides = route.steps.filter(step => step.kind === 'ride');
    const transfers = route.summary?.transfers ?? Math.max(0, rides.length - 1);
    const time = times[index] === null ? t(language, 'etaUnavailable') : formatTime.format(times[index]);
    const fastest = comparable && times[index] === shortest;
    const metrics = `<span class="candidate-metrics">
      <strong class="candidate-time">${e(time)}</strong>
      <span class="candidate-transfers${transfers === 0 ? ' is-direct' : ''}">${e(transferCountLabel(language, transfers))}</span>
      ${fastest ? `<span class="candidate-fastest">${e(t(language, 'fastest'))}</span>` : ''}
    </span>`;
    return {route, metrics, lines: rides.map(step => transitLabel(step, language)).join(' → ')};
  });
}

function walkingDetails(steps, language, index) {
  const walks = steps.filter(step => step.kind === 'walk' || step.kind === 'transfer');
  if (!walks.length) return '';
  const amounts = [];
  if (walks.every(step => Number.isFinite(step.durationMinutes) && step.durationMinutes >= 0)) {
    const minutes = walks.reduce((sum, step) => sum + step.durationMinutes, 0);
    if (minutes > 0) amounts.push(new Intl.NumberFormat(language, {style:'unit',unit:'minute',unitDisplay:'short'}).format(minutes));
  }
  if (walks.every(step => Number.isFinite(step.distanceMeters) && step.distanceMeters > 0)) {
    const meters = walks.reduce((sum, step) => sum + step.distanceMeters, 0);
    amounts.push(new Intl.NumberFormat(language, {style:'unit',unit:'meter',unitDisplay:'short'}).format(meters));
  }
  const segments = walks.map(step => {
    const from = localized(step.from.name, language), to = localized(step.to.name, language);
    return `<li>${e(from === to ? from : from + ' → ' + to)}</li>`;
  });
  const label = [t(language,'walking'), amounts.join(' · ')].filter(Boolean).join(' ');
  return `<details class="candidate-walks"><summary>${icon('walk',14)}<span id="candidate-walk-${index}">${e(label)}</span>${icon('chevron-down',14)}</summary><ul>${segments.join('')}</ul></details>`;
}

export function renderRecommendations({language, busy}, choices) {
  const labels = recommendationCopy[language] || recommendationCopy.ko;
  const cards = compareRoutes(choices.options, language).map(({route, metrics, lines}, index) => {
    const walks = walkingDetails(route.steps, language, index);
    const fare = route.summary?.fare;
    const price = Number.isFinite(fare) ? t(language,'fare').replace('{fare}', fare.toLocaleString(language)) : '';
    const descriptions = [walks && 'candidate-walk-' + index, price && 'candidate-fare-' + index].filter(Boolean).join(' ');
    return `<div class="candidate-option"><button type="button" data-route-option="${index}" ${busy ? 'disabled' : ''} ${descriptions ? `aria-describedby="${descriptions}"` : ''}>
      <span class="candidate-content">${metrics}<span class="candidate-service">${e(lines)}</span></span>
      ${icon('chevron-right',18)}</button>${walks}${price ? `<small class="candidate-fare" id="candidate-fare-${index}">${e(price)}</small>` : ''}</div>`;
  });
  return `<section class="planner-recommendations"><h1>${e(labels[0])}</h1><div class="planner-candidates">${cards.join('')}</div><button class="secondary" data-action="edit-route-choices">${e(labels[1])}</button></section>`;
}
const previewCopy={ko:['경로를 선택하세요','안내 시작','장소 다시 선택'],en:['Choose your route','Start directions','Edit places'],ja:['経路を選んでください','案内を開始','場所を変更'],zh:['请选择路线','开始导航','修改地点']};
function renderRoutePreview(state) {
 const copy=previewCopy[state.language] || previewCopy.ko;
 const options = compareRoutes(state.routeOptions, state.language).map(({route, metrics}, index) =>
   `<button data-route-option="${index}" aria-pressed="${route.id===state.route.id}" ${state.busy?'disabled':''}>${metrics}</button>`);
 return `<section class="route-preview"><h1>${e(copy[0])}</h1><div class="preview-options" role="group" aria-label="${e(copy[0])}">${options.join('')}</div><p class="preview-path">${state.route.steps.filter(step=>step.kind==='ride').map(step=>e(transitLabel(step,state.language))).join(' → ')}</p><div class="preview-summary">${routeSummary(state)}</div></section>`;
}
function previewDock(state) {const copy=previewCopy[state.language] || previewCopy.ko;return `<div class="preview-dock"><button class="primary" data-action="start-selected-route">${icon('route',20)}${e(copy[1])}</button><button class="secondary" data-action="edit-preview">${e(copy[2])}</button></div>`;}

export function renderPlaceResults(language,config,search,hidden = false) {
  const tr = key => e(t(language,key)), loc = names => e(localized(names,language));
  const addressText=place=>readableAddress(place.addressNames?.[language] || place.address) || ({ko:'주소 정보 없음',en:'Address unavailable',ja:'住所情報なし',zh:'暂无地址信息'}[language]);
  return `<section class="place-results ${search.field?'inline-results':''}" data-search-field="${e(search.field || '')}" aria-label="${tr('placeResults')}" ${hidden || search.status==='idle'?'hidden':''}>
        <div class="results-heading"><span aria-live="polite">${tr(search.status==='loading'?'searching':'placeResults')}</span><button type="button" data-action="close-results" aria-label="${tr('close')}">${icon('close',18)}</button></div>
        ${search.status==='error'?`<p role="alert">${tr(search.error || 'errorNetwork')}</p>`:search.status==='done'&&!search.results.length?`<p role="status">${tr('noPlaces')}</p>`:search.results.map((place,index)=>search.field || config.mode==='demo'?`<button type="button" class="place-result" data-place-index="${index}">${icon('pin',20)}<span><strong>${loc(place.name)}</strong><small>${e(addressText(place))}</small></span>${icon('plus',18)}</button>`:`<div class="place-result"><span><strong>${loc(place.name)}</strong><small>${e(addressText(place))}</small></span>${['origin','destination'].map(field=>`<button type="button" class="secondary" data-place-index="${index}" data-field="${field}">${tr(field)}</button>`).join('')}</div>`).join('')}
        ${search.results.some(p=>p.id.startsWith('kakao:')) ? '<a class="search-attribution" href="https://map.kakao.com/" target="_blank" rel="noreferrer">Kakao</a>':''}${search.results.some(p=>p.source==='google')?'<span class="search-attribution">Google Maps</span>':''}${search.results.some(p=>p.source==='odsay')?'<span class="search-attribution">ODsay</span>':''}${search.results.some(p=>p.source==='osm')?'<a class="search-attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>':''}
      </section>`;
}

export function renderJourney(state, config, draft, ui = {}) {
  const tr = key => e(t(state.language,key));
  const search = ui.search || { results: [], status: 'idle' };
  const fieldValue = field => draft[`${field}Place`] ? localized(draft[`${field}Place`].name,state.language) : draft[field];
  const step = !state.routePreview && state.route?.steps[state.stepIndex];
  const action = (name,label,symbol,cls='secondary') => `<button class="${cls}" data-action="${name}" ${state.busy?'disabled':''}>${symbol?icon(symbol,19):''}${tr(label)}</button>`;
  const results = renderPlaceResults(state.language,config,search,Boolean(step));
  const mappedRoutes = ui.routeChoices?.options || [state.route];
  const hasFootRoute = mappedRoutes.some(route => route?.steps.some(step => step.geometrySource === 'OSM_FOOT'));
  const mapLoading = !search.field && search.status === 'loading';
  const topBar = ui.editingRoute
    ? `<button class="route-editor-back" type="button" data-action="cancel-route-edit">${icon('chevron-left',20)}${tr('backGuidance')}</button>`
    : (step ? destinationCard(state) : `<form id="place-search-form" class="floating-search" role="search"><label class="sr-only" for="place-query">${tr('placeSearch')}</label><input id="place-query" name="query" type="search" maxlength="80" value="${e(draft.mapQuery || '')}" placeholder="${tr('placeSearch')}" autocomplete="off" enterkeyhint="search"><button type="submit" aria-label="${tr('searchPlaces')}" ${mapLoading?'disabled':''}>${mapLoading?'<span class="spinner"></span>':icon('search',22)}</button></form>`) + renderMenu(state.language,Boolean(step));
  return `<main id="main-content" class="map-screen ${step || state.routePreview?'guidance-mode':''}" aria-label="${tr('journey')}">
    <section class="map-pane" aria-label="${tr('map')}"><div id="route-map" class="route-map"></div>
      ${hasFootRoute?`<small class="walk-attribution"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a> · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">${tr('fixMap')}</a></small>`:''}
      <div class="map-topbar">${topBar}</div>${step?`<div class="guidance-shortcuts"><button class="map-touch" data-action="facilities" aria-label="${e(facilityText(state.language,'facilities'))}">${icon('help-pin',23)}</button>${step.kind==='ride'?`<button class="map-touch" data-action="scan" aria-label="${tr('showDirection')}">${icon('compass',23)}</button>`:''}${step.kind==='ride'?`<button class="map-touch" data-action="camera" aria-label="${e(cameraText(state.language,'title'))}">${icon('camera',23)}</button>`:''}<button class="map-touch" data-action="help" aria-label="${tr('showQuestion')}">${icon('question-card',23)}</button></div>`:''}
      ${search.field?'':results}
    </section>
    <section class="route-sheet" aria-label="${tr('routePlanner')}">
      <button class="sheet-handle" role="slider" aria-label="${tr('adjustSheet')}" aria-orientation="vertical" aria-valuemin="116" aria-valuemax="680" aria-valuenow="320"><span></span></button>
      <div class="collapsed-summary"><span>${step?placeName(state.route.steps.at(-1).to,state.language):draft.destination?e(fieldValue('destination')):tr('destination')}</span><button data-action="expand-sheet" aria-label="${tr('expandSheet')}">${icon('chevron-up',20)}</button></div>
      <div class="sheet-content">${ui.routeChoices?renderRecommendations(state,ui.routeChoices):state.routePreview?renderRoutePreview(state):step?`<div class="guidance-body">${guidancePanel(state,config,ui,draft)}</div>`:`<div class="sheet-title"><h1>${tr(ui.editingRoute?'newSearch':'routePlanner')}</h1><button class="swap-button" data-action="swap-places" aria-label="${tr('swapPlaces')}">${icon('swap',20)}</button></div>
        <form id="route-form" class="compact-route-form"><div class="compact-fields"><label class="route-field"><span class="field-symbol origin-symbol">${icon('locate',18)}</span><span class="field-label">${tr('origin')}</span><input id="origin" name="origin" aria-label="${tr('origin')}" ${state.busy?'disabled':''} value="${e(fieldValue('origin'))}" placeholder="${tr('originPlaceholder')}" maxlength="120" required autocomplete="off"><button type="button" data-action="origin-gps" aria-label="${tr('useCurrentLocation')}">${icon('locate',18)}</button></label>${search.field==='origin'?results:''}<label class="route-field"><span class="field-symbol">${icon('pin',18)}</span><span class="field-label">${tr('destination')}</span><input id="destination" name="destination" aria-label="${tr('destination')}" ${state.busy?'disabled':''} value="${e(fieldValue('destination'))}" placeholder="${tr('destinationPlaceholder')}" maxlength="120" required autocomplete="off"></label>${search.field==='destination'?results:''}</div><button class="route-submit" type="submit" ${state.busy?'disabled':''}>${icon('route',20)}${tr(state.busy?'searching':'search')}</button></form>
`}
        ${!step && state.error?`<div class="route-feedback" role="alert"><p>${icon('warning',18)}${tr(state.error)}</p>${action('dismiss','close',null,'text-button')}</div>`:''}
        ${!step && ['denied','unavailable','uncertain','locating'].includes(state.gps.status)?`<p class="gps-feedback" role="status">${tr(state.gps.status)}</p>`:''}
        ${!step && state.offRoute?`<section class="route-feedback" role="alert"><h2>${tr('offRoute')}</h2><p>${tr('offRouteBody')}</p>${action('recover','recover','route')}${action('help','help','help')}</section>`:''}

      </div>
      ${state.routePreview?previewDock(state):step?sectorDock(state,ui):''}
    </section>
  </main>`;
}
