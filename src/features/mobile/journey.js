import { localized } from '../../shared/contracts.js';
import { t } from './i18n.js';
import { escapeHTML as e, icon } from './html.js';
import { renderMenu } from './menu.js';

export function renderJourney(state, config, draft, ui = {}) {
  const tr = key => e(t(state.language,key)), loc = names => e(localized(names,state.language));
  const search = ui.search || { query: '', results: [], status: 'idle' };
  const fieldValue = field => draft[`${field}Place`] ? localized(draft[`${field}Place`].name,state.language) : draft[field];
  const step = state.route?.steps[state.stepIndex];
  const action = (name,label,symbol,cls='secondary') => `<button class="${cls}" data-action="${name}" ${state.busy?'disabled':''}>${symbol?icon(symbol,19):''}${tr(label)}</button>`;
  return `<main id="main-content" class="map-screen" aria-label="${tr('journey')}">
    <section class="map-pane" aria-label="${tr('map')}"><div id="route-map" class="route-map"></div>
      <div class="map-topbar"><form id="place-search-form" class="floating-search" role="search"><label class="sr-only" for="place-query">${tr('placeSearch')}</label><input id="place-query" name="query" type="search" maxlength="80" value="${e(search.query)}" placeholder="${tr('placeSearch')}" autocomplete="off" enterkeyhint="search"><button type="submit" aria-label="${tr('searchPlaces')}" ${search.status==='loading'?'disabled':''}>${search.status==='loading'?'<span class="spinner"></span>':icon('search',22)}</button></form>${renderMenu(state.language)}</div>
      <section class="place-results" aria-label="${tr('placeResults')}" ${search.status==='idle'?'hidden':''}>
        <div class="results-heading"><span aria-live="polite">${tr(search.status==='loading'?'searching':'placeResults')}</span><button data-action="close-results" aria-label="${tr('close')}">${icon('close',18)}</button></div>
        ${search.status==='error'?`<p role="alert">${tr(search.error || 'errorNetwork')}</p>`:search.status==='done'&&!search.results.length?`<p role="status">${tr('noPlaces')}</p>`:search.results.map((place,index)=>`<button class="place-result" data-place-index="${index}">${icon('pin',20)}<span><strong>${loc(place.name)}</strong><small>${e(place.address)}</small></span>${icon('plus',18)}</button>`).join('')}
        ${search.results.length && config.mode==='service' ? '<a class="search-attribution" href="https://map.kakao.com/" target="_blank" rel="noreferrer">Kakao</a>':''}
      </section>
    </section>
    <section class="route-sheet" aria-label="${tr('routePlanner')}">
      <button class="sheet-handle" role="slider" aria-label="${tr('adjustSheet')}" aria-orientation="vertical" aria-valuemin="116" aria-valuemax="680" aria-valuenow="320"><span></span></button>
      <div class="collapsed-summary"><span>${draft.destination?e(fieldValue('destination')):tr('destination')}</span><button data-action="expand-sheet" aria-label="${tr('expandSheet')}">${icon('chevron-up',20)}</button></div>
      <div class="sheet-content"><div class="sheet-title"><h1>${tr('routePlanner')}</h1><button class="swap-button" data-action="swap-places" aria-label="${tr('swapPlaces')}">${icon('swap',20)}</button></div>
        <form id="route-form" class="compact-route-form"><div class="compact-fields"><label class="route-field"><span class="field-symbol origin-symbol">${icon('locate',18)}</span><span class="field-label">${tr('origin')}</span><input id="origin" name="origin" aria-label="${tr('origin')}" ${state.busy?'disabled':''} value="${e(fieldValue('origin'))}" placeholder="${tr('originPlaceholder')}" maxlength="120" required autocomplete="off"><button type="button" data-action="origin-gps" aria-label="${tr('useCurrentLocation')}">${icon('locate',18)}</button></label><label class="route-field"><span class="field-symbol">${icon('pin',18)}</span><span class="field-label">${tr('destination')}</span><input id="destination" name="destination" aria-label="${tr('destination')}" ${state.busy?'disabled':''} value="${e(fieldValue('destination'))}" placeholder="${tr('destinationPlaceholder')}" maxlength="120" required autocomplete="off"></label></div><button class="route-submit" type="submit" ${state.busy?'disabled':''}>${icon('route',20)}${tr(state.busy?'searching':'search')}</button></form>
        ${state.error?`<div class="route-feedback" role="alert"><p>${icon('warning',18)}${tr(state.error)}</p>${action('dismiss','close',null,'text-button')}</div>`:''}
        ${['denied','unavailable','uncertain','locating'].includes(state.gps.status)?`<p class="gps-feedback" role="status">${tr(state.gps.status)}</p>`:''}
        ${state.offRoute?`<section class="route-feedback" role="alert"><h2>${tr('offRoute')}</h2><p>${tr('offRouteBody')}</p>${action('recover','recover','route')}${action('help','help','help')}</section>`:''}
        ${step?`<section class="sheet-journey"><div class="journey-status"><span>${tr(step.kind==='arrive'?'done':'nextAction')}</span>${config.mode==='demo'&&state.route.source==='demo'?`<span class="route-demo-label">${tr('routeExample')}</span>`:''}</div><h2>${loc(step.title)}</h2><p>${state.recoveryRequired?tr('recoveryBody'):loc(step.instruction)}</p>${state.direction?`<p class="inline-result ${e(state.direction.status)}">${icon(state.direction.status==='correct'?'check':'warning',18)}${tr(state.direction.status==='uncertain'?'resultUncertain':state.direction.status)}</p>`:''}<div class="action-row">${step.kind==='ride'?action('scan','checkSign','scan')+(state.boarded?action('alight','alighted',null):!state.recoveryRequired?action('board','boarded',null):action('help','help','help')):step.kind==='arrive'?action('reset','restart','check'):action('advance','stepDone','check')}</div><ol class="sheet-itinerary">${state.route.steps.map((s,i)=>`<li ${i===state.stepIndex?'aria-current="step"':''}>${icon(i<state.stepIndex?'check':s.kind==='ride'?'train':'walk',17)}<span>${loc(s.title)}</span></li>`).join('')}</ol></section>`:''}
      </div>
      <nav class="sheet-nav" aria-label="${tr('navigation')}">${[['journey','journey','route'],['scan','scan','scan'],['help','help','help']].map(([tab,label,symbol])=>`<button data-tab="${tab}" ${tab===state.tab?'aria-current="page"':''}>${icon(symbol,21)}<span>${tr(label)}</span></button>`).join('')}</nav>
    </section>
  </main>`;
}
