import { routeSummary, deviationStatus } from '../navigation/views.js';
import { cameraText } from './camera.js';
import { facilityText } from './facilities.js';
import { localized } from '../../shared/contracts.js';
import { t } from './i18n.js';
import { escapeHTML as e, icon } from './html.js';
import { renderMenu } from './menu.js';
import { destinationCard, guidancePanel, sectorDock, placeName } from './guidance-ui.js';

export function placeResultsBody(state, config, search) {
  const tr = key => e(t(state.language,key)), loc = names => e(localized(names,state.language));
  return `<div class="results-heading"><span aria-live="polite">${tr(search.status==='loading'?'searching':'placeResults')}</span><button type="button" data-action="close-results" aria-label="${tr('close')}">${icon('close',18)}</button></div>
        ${search.status==='error'?`<p role="alert">${tr(search.error || 'errorNetwork')}</p>`:search.status==='done'&&!search.results.length?`<p role="status">${tr('noPlaces')}</p>`:search.results.map((place,index)=>search.field || config.mode==='demo'?`<button type="button" class="place-result" data-place-index="${index}">${icon('pin',20)}<span><strong>${loc(place.name)}</strong><small>${e(place.address)}</small></span>${icon('plus',18)}</button>`:`<div class="place-result"><span><strong>${loc(place.name)}</strong><small>${e(place.address)}</small></span>${['origin','destination'].map(field=>`<button type="button" class="secondary" data-place-index="${index}" data-field="${field}">${tr(field)}</button>`).join('')}</div>`).join('')}
        ${search.results.some(p=>p.id.startsWith('kakao:')) ? '<a class="search-attribution" href="https://map.kakao.com/" target="_blank" rel="noreferrer">Kakao</a>':''}${search.results.some(p=>p.source==='google')?'<span class="search-attribution">Google Maps</span>':''}${search.results.some(p=>p.source==='odsay')?'<span class="search-attribution">ODsay</span>':''}${search.results.some(p=>p.source==='osm')?'<span class="search-attribution">© OpenStreetMap</span>':''}`;
}

export function renderJourney(state, config, draft, ui = {}) {
  const tr = key => e(t(state.language,key));
  const search = ui.search || { query: '', results: [], status: 'idle' };
  const slot = field => {
    const visible = !state.route && search.status !== 'idle' && (search.field || 'place-query') === field;
    return `<section id="results-${field}" data-place-results="${field}" class="place-results ${field === 'place-query' ? '' : 'field-results'}" aria-label="${tr('placeResults')}" ${visible ? '' : 'hidden'}>${visible ? placeResultsBody(state,config,search) : ''}</section>`;
  };
  const fieldValue = field => draft[`${field}Place`] ? localized(draft[`${field}Place`].name,state.language) : draft[field];
  const step = state.route?.steps[state.stepIndex];
  const action = (name,label,symbol,cls='secondary') => `<button class="${cls}" data-action="${name}" ${state.busy?'disabled':''}>${symbol?icon(symbol,19):''}${tr(label)}</button>`;
  const extras = step ? (state.routeOptions?.length>1?`<div class="route-options">${state.routeOptions.map((route,i)=>`<button type="button" data-route-option="${i}" aria-pressed="${route.id===state.route.id}">${i+1} · ${e(new Intl.NumberFormat(state.language,{style:'unit',unit:'minute',unitDisplay:'short'}).format(route.summary.totalMinutes))}</button>`).join('')}</div>`:'')+ (state.route.provider==='ODsay'?routeSummary(state):'')+deviationStatus(state) : '';
  const detailsLabel = {ko:'경로 옵션 및 상세',en:'Route options and details',ja:'経路の候補と詳細',zh:'路线选项与详情'}[state.language];
  const details = extras ? `<details class="guidance-details" ${ui.routeDetailsOpen?'open':''}><summary>${e(detailsLabel)}</summary>${extras}</details>` : '';
  return `<main id="main-content" class="map-screen ${step?'guidance-mode':''}" aria-label="${tr('journey')}">
    <section class="map-pane" aria-label="${tr('map')}"><div id="route-map" class="route-map"></div>
      <div class="map-topbar">${step?destinationCard(state):`<form id="place-search-form" class="floating-search" role="search"><label class="sr-only" for="place-query">${tr('placeSearch')}</label><input id="place-query" name="query" type="search" maxlength="80" value="${e(search.topQuery ?? (search.field ? '' : search.query))}" aria-controls="results-place-query" placeholder="${tr('placeSearch')}" autocomplete="off" enterkeyhint="search"><button type="submit" aria-label="${tr('searchPlaces')}" ${search.status==='loading'?'disabled':''}>${search.status==='loading'?'<span class="spinner"></span>':icon('search',22)}</button></form>`}${renderMenu(state.language)}</div>${step?`<div class="guidance-shortcuts"><button class="map-touch" data-action="facilities" aria-label="${e(facilityText(state.language,'facilities'))}">${icon('help-pin',23)}</button>${step.kind==='ride'?`<button class="map-touch" data-action="scan" aria-label="${tr('showDirection')}">${icon('compass',23)}</button>`:''}${step.kind==='ride'?`<button class="map-touch" data-action="camera" aria-label="${e(cameraText(state.language,'title'))}">${icon('camera',23)}</button>`:''}<button class="map-touch" data-action="help" aria-label="${tr('showQuestion')}">${icon('question-card',23)}</button></div>`:''}
      ${slot("place-query")}
    </section>
    <section class="route-sheet" aria-label="${tr('routePlanner')}">
      <button class="sheet-handle" role="slider" aria-label="${tr('adjustSheet')}" aria-orientation="vertical" aria-valuemin="116" aria-valuemax="680" aria-valuenow="320"><span></span></button>
      <div class="collapsed-summary"><span>${step?placeName(state.route.steps.at(-1).to,state.language):draft.destination?e(fieldValue('destination')):tr('destination')}</span><button data-action="expand-sheet" aria-label="${tr('expandSheet')}">${icon('chevron-up',20)}</button></div>
      <div class="sheet-content">${step?guidancePanel(state,config,ui)+details:`<div class="sheet-title"><h1>${tr('routePlanner')}</h1><button class="swap-button" data-action="swap-places" aria-label="${tr('swapPlaces')}">${icon('swap',20)}</button></div>
        <form id="route-form" class="compact-route-form"><div class="compact-fields"><label class="route-field"><span class="field-symbol origin-symbol">${icon('locate',18)}</span><span class="field-label">${tr('origin')}</span><input aria-controls="results-origin" enterkeyhint="search" id="origin" name="origin" aria-label="${tr('origin')}" ${state.busy?'disabled':''} value="${e(fieldValue('origin'))}" placeholder="${tr('originPlaceholder')}" maxlength="120" required autocomplete="off"><button type="button" data-action="origin-gps" aria-label="${tr('useCurrentLocation')}">${icon('locate',18)}</button></label>${slot("origin")}<label class="route-field"><span class="field-symbol">${icon('pin',18)}</span><span class="field-label">${tr('destination')}</span><input aria-controls="results-destination" enterkeyhint="search" id="destination" name="destination" aria-label="${tr('destination')}" ${state.busy?'disabled':''} value="${e(fieldValue('destination'))}" placeholder="${tr('destinationPlaceholder')}" maxlength="120" required autocomplete="off"></label>${slot("destination")}</div><button class="route-submit" type="submit" ${state.busy?'disabled':''}>${icon('route',20)}${tr(state.busy?'searching':'search')}</button></form>
`}
        ${!step && state.error?`<div class="route-feedback" role="alert"><p>${icon('warning',18)}${tr(state.error)}</p>${action('dismiss','close',null,'text-button')}</div>`:''}
        ${!step && ['denied','unavailable','uncertain','locating'].includes(state.gps.status)?`<p class="gps-feedback" role="status">${tr(state.gps.status)}</p>`:''}
        ${!step && state.offRoute?`<section class="route-feedback" role="alert"><h2>${tr('offRoute')}</h2><p>${tr('offRouteBody')}</p>${action('recover','recover','route')}${action('help','help','help')}</section>`:''}

      </div>
      ${step?sectorDock(state,ui):''}
    </section>
  </main>`;
}
