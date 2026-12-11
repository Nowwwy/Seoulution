import { cameraText } from './camera.js';
import { facilityText } from './facilities.js';
import { localized } from '../../shared/contracts.js';
import { t } from './i18n.js';
import { escapeHTML as e, icon } from './html.js';
import { renderMenu } from './menu.js';
import { destinationCard, guidancePanel, sectorDock, placeName } from './guidance-ui.js';

export function renderJourney(state, config, draft, ui = {}) {
  const tr = key => e(t(state.language,key)), loc = names => e(localized(names,state.language));
  const search = ui.search || { query: '', results: [], status: 'idle' };
  const fieldValue = field => draft[`${field}Place`] ? localized(draft[`${field}Place`].name,state.language) : draft[field];
  const step = state.route?.steps[state.stepIndex];
  const action = (name,label,symbol,cls='secondary') => `<button class="${cls}" data-action="${name}" ${state.busy?'disabled':''}>${symbol?icon(symbol,19):''}${tr(label)}</button>`;
  return `<main id="main-content" class="map-screen ${step?'guidance-mode':''}" aria-label="${tr('journey')}">
    <section class="map-pane" aria-label="${tr('map')}"><div id="route-map" class="route-map"></div>
      <div class="map-topbar">${step?destinationCard(state):`<form id="place-search-form" class="floating-search" role="search"><label class="sr-only" for="place-query">${tr('placeSearch')}</label><input id="place-query" name="query" type="search" maxlength="80" value="${e(search.query)}" placeholder="${tr('placeSearch')}" autocomplete="off" enterkeyhint="search"><button type="submit" aria-label="${tr('searchPlaces')}" ${search.status==='loading'?'disabled':''}>${search.status==='loading'?'<span class="spinner"></span>':icon('search',22)}</button></form>`}${renderMenu(state.language)}</div>${step?`<div class="guidance-shortcuts"><button class="map-touch" data-action="facilities" aria-label="${e(facilityText(state.language,'facilities'))}">${icon('help-pin',23)}</button>${step.kind==='ride'?`<button class="map-touch" data-action="scan" aria-label="${tr('showDirection')}">${icon('compass',23)}</button>`:''}${step.kind==='ride'?`<button class="map-touch shortcut-label" data-action="camera" aria-label="${e(cameraText(state.language,'title'))}">${icon('camera',23)}<span>${e(cameraText(state.language,'camera'))}</span></button>`:''}<button class="map-touch shortcut-label" data-action="help" aria-label="${tr('showQuestion')}">${icon('question-card',23)}<span>${e(cameraText(state.language,'card'))}</span></button></div>`:''}
      <section class="place-results" aria-label="${tr('placeResults')}" ${step || search.status==='idle'?'hidden':''}>
        <div class="results-heading"><span aria-live="polite">${tr(search.status==='loading'?'searching':'placeResults')}</span><button data-action="close-results" aria-label="${tr('close')}">${icon('close',18)}</button></div>
        ${search.status==='error'?`<p role="alert">${tr(search.error || 'errorNetwork')}</p>`:search.status==='done'&&!search.results.length?`<p role="status">${tr('noPlaces')}</p>`:search.results.map((place,index)=>`<button class="place-result" data-place-index="${index}">${icon('pin',20)}<span><strong>${loc(place.name)}</strong><small>${e(place.address)}</small></span>${icon('plus',18)}</button>`).join('')}
        ${search.results.length && config.mode==='service' ? '<a class="search-attribution" href="https://map.kakao.com/" target="_blank" rel="noreferrer">Kakao</a>':''}
      </section>
    </section>
    <section class="route-sheet" aria-label="${tr('routePlanner')}">
      <button class="sheet-handle" role="slider" aria-label="${tr('adjustSheet')}" aria-orientation="vertical" aria-valuemin="116" aria-valuemax="680" aria-valuenow="320"><span></span></button>
      <div class="collapsed-summary"><span>${step?placeName(state.route.steps.at(-1).to,state.language):draft.destination?e(fieldValue('destination')):tr('destination')}</span><button data-action="expand-sheet" aria-label="${tr('expandSheet')}">${icon('chevron-up',20)}</button></div>
      <div class="sheet-content">${step?guidancePanel(state,config,ui):`<div class="sheet-title"><h1>${tr('routePlanner')}</h1><button class="swap-button" data-action="swap-places" aria-label="${tr('swapPlaces')}">${icon('swap',20)}</button></div>
        <form id="route-form" class="compact-route-form"><div class="compact-fields"><label class="route-field"><span class="field-symbol origin-symbol">${icon('locate',18)}</span><span class="field-label">${tr('origin')}</span><input id="origin" name="origin" aria-label="${tr('origin')}" ${state.busy?'disabled':''} value="${e(fieldValue('origin'))}" placeholder="${tr('originPlaceholder')}" maxlength="120" required autocomplete="off"><button type="button" data-action="origin-gps" aria-label="${tr('useCurrentLocation')}">${icon('locate',18)}</button></label><label class="route-field"><span class="field-symbol">${icon('pin',18)}</span><span class="field-label">${tr('destination')}</span><input id="destination" name="destination" aria-label="${tr('destination')}" ${state.busy?'disabled':''} value="${e(fieldValue('destination'))}" placeholder="${tr('destinationPlaceholder')}" maxlength="120" required autocomplete="off"></label></div><button class="route-submit" type="submit" ${state.busy?'disabled':''}>${icon('route',20)}${tr(state.busy?'searching':'search')}</button></form>
`}
        ${!step && state.error?`<div class="route-feedback" role="alert"><p>${icon('warning',18)}${tr(state.error)}</p>${action('dismiss','close',null,'text-button')}</div>`:''}
        ${!step && ['denied','unavailable','uncertain','locating'].includes(state.gps.status)?`<p class="gps-feedback" role="status">${tr(state.gps.status)}</p>`:''}
        ${!step && state.offRoute?`<section class="route-feedback" role="alert"><h2>${tr('offRoute')}</h2><p>${tr('offRouteBody')}</p>${action('recover','recover','route')}${action('help','help','help')}</section>`:''}

      </div>
      ${step?sectorDock(state,ui):`<nav class="sheet-nav" aria-label="${tr('navigation')}">${[['journey','journey','route'],['camera','camera','camera'],['help','help','question-card']].map(([tab,label,symbol])=>`<button data-tab="${tab}" ${tab===state.tab?'aria-current="page"':''}>${icon(symbol,21)}<span>${label==='camera'?e(cameraText(state.language,'camera')):label==='help'?e(cameraText(state.language,'card')):tr(label)}</span></button>`).join('')}</nav>`}
    </section>
  </main>`;
}
