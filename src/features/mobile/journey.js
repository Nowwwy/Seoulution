import { routeSummary, deviationStatus } from '../navigation/views.js';
import { cameraText } from './camera.js';
import { facilityText } from './facilities.js';
import { localized } from '../../shared/contracts.js';
import { remainingMinutes } from '../../shared/guidance.js';
import { itineraryText } from './itinerary.js';
import { t } from './i18n.js';
import { escapeHTML as e, icon } from './html.js';
import { renderMenu } from './menu.js';
import { destinationCard, guidancePanel, sectorDock, placeName } from './guidance-ui.js';

export function placeResultsBody(state, config, search) {
  const tr = key => e(t(state.language,key));
  const rows = search.results.map((place,index) => {
    const source = place.source || (config.mode==='demo' ? 'demo' : '');
    const info = [place.station ? t(state.language,'stationTag') : '',place.address,
      source==='google'?'Google Maps':source==='odsay'?'ODsay':source==='kakao'?'Kakao':''].filter(Boolean).join(' · ');
    const label = `<span><strong>${e(localized(place.name,state.language))}</strong><small>${e(info)}</small></span>`;
    const attrs = `class="place-result" data-place-source="${e(source)}" data-place-kind="${e(place.kind || 'place')}"`;
    if (search.field || config.mode==='demo') return `<button type="button" ${attrs} data-place-index="${index}">${icon('pin',20)}${label}${icon('plus',18)}</button>`;
    const actions = ['origin','destination'].map(field=>`<button type="button" class="secondary" data-place-index="${index}" data-field="${field}">${tr(field)}</button>`).join('');
    return `<div ${attrs}>${label}${actions}</div>`;
  }).join('');
  const status = search.status==='error' ? `<p role="alert">${tr(search.error || 'errorNetwork')}</p>` :
    search.status==='done' && !rows ? `<p role="status">${tr('noPlaces')}</p>` : '';
  return `<div class="results-heading"><span aria-live="polite">${tr(search.status==='loading'?'placeSearching':'placeResults')}</span><button type="button" data-action="close-results" aria-label="${tr('close')}">${icon('close',18)}</button></div>
    ${status}${rows}
    ${search.results.some(p=>p.source==='kakao') ? '<a class="search-attribution" href="https://map.kakao.com/" target="_blank" rel="noreferrer">Kakao</a>' : ''}
    ${search.results.some(p=>p.source==='osm') ? '<a class="search-attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>' : ''}`;
}

const choiceLabels = {
  ko: { heading: '안내할 경로 선택', route: '경로', resume: '기존 안내로', details: '선택한 경로 상세' },
  en: { heading: 'Choose a route to start', route: 'Route', resume: 'Resume route', details: 'Selected route details' },
  ja: { heading: '案内する経路を選択', route: '経路', resume: '元の案内に戻る', details: '選択した経路の詳細' },
  zh: { heading: '选择路线以开始导航', route: '路线', resume: '返回原路线', details: '已选路线详情' },
};

function routeDuration(route, language) {
  const minutes = Number.isFinite(route.summary?.totalMinutes) ? route.summary.totalMinutes : remainingMinutes({route, stepIndex: 0});
  return minutes === null ? t(language, 'etaUnavailable') :
    new Intl.NumberFormat(language, { style: 'unit', unit: 'minute', unitDisplay: 'short' }).format(minutes);
}

function routeChoices(options, language) {
  const labels = choiceLabels[language];
  const cards = options.map((route, index) => {
    const rides = route.steps.filter(step => step.kind === 'ride');
    const path = [];
    for (const ride of rides) {
      if (path.length) path.push(localized(ride.from.name, language));
      path.push(ride.line ? itineraryText(language, ride.transport === 'bus' ? 'bus' : 'subway', {line: ride.line}) : localized(ride.title, language));
    }
    const transfers = route.summary?.transfers ?? Math.max(0, rides.length - 1);
    let transferLabel = t(language, 'noTransfer');
    if (transfers) transferLabel = language === 'en' ? `${transfers} transfer${transfers === 1 ? '' : 's'}` : t(language, 'transfers').replace('{count}', transfers);
    const details = [transferLabel];
    if (Number.isFinite(route.summary?.fare)) details.push(t(language, 'fare').replace('{fare}', route.summary.fare.toLocaleString(language)));
    return `<li><button type="button" class="route-choice" data-route-option="${index}">
      <span class="route-choice-title"><span>${e(labels.route)} ${index + 1}</span><strong>${e(routeDuration(route, language))}</strong></span>
      <span class="route-choice-path">${e(path.length ? path.join(' → ') : itineraryText(language, 'walk'))}</span>
      <small>${e(details.join(' · '))}</small>${icon('chevron-right', 18)}
    </button></li>`;
  });
  return `<section id="route-choices" aria-labelledby="route-choices-heading"><h2 id="route-choices-heading" tabindex="-1">${e(labels.heading)}</h2><ol>${cards.join('')}</ol></section>`;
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
  const choices = !step && ui.routeChoices?.options;
  const action = (name,label,symbol,cls='secondary') => `<button class="${cls}" data-action="${name}" ${state.busy?'disabled':''}>${symbol?icon(symbol,19):''}${tr(label)}</button>`;
  const extras = step ? (state.route.provider==='ODsay' ? routeSummary(state) : `<p class="chosen-route-summary">${e(routeDuration(state.route,state.language))}</p>`) : '';
  const detailsLabel = choiceLabels[state.language].details;
  const deviation = deviationStatus(state);
  const details = step ? `<details class="guidance-details" data-has-route-details="${Boolean(extras)}" ${extras || deviation ? '' : 'hidden'} ${ui.routeDetailsOpen?'open':''}><summary>${e(detailsLabel)}</summary>${extras}<div data-deviation-status>${deviation}</div></details>` : '';
  return `<main id="main-content" class="map-screen ${step?'guidance-mode':choices?'choosing-route':''}" aria-label="${tr('journey')}">
    <section class="map-pane" aria-label="${tr('map')}"><div id="route-map" class="route-map"></div>
      ${choices ? routeChoices(choices,state.language) : ''}
      <div class="map-topbar">${step?destinationCard(state):`<form id="place-search-form" class="floating-search" role="search"><label class="sr-only" for="place-query">${tr('placeSearch')}</label><input id="place-query" name="query" type="search" maxlength="80" value="${e(search.topQuery ?? (search.field ? '' : search.query))}" aria-controls="results-place-query" placeholder="${tr('placeSearch')}" autocomplete="off" enterkeyhint="search"><button type="submit" aria-label="${tr('searchPlaces')}" ${search.status==='loading'?'disabled':''}>${search.status==='loading'?'<span class="spinner"></span>':icon('search',22)}</button></form>`}${renderMenu(state.language)}</div>${step?`<div class="guidance-shortcuts"><button class="map-touch" data-action="facilities" aria-label="${e(facilityText(state.language,'facilities'))}">${icon('help-pin',23)}</button>${step.kind==='ride'?`<button class="map-touch" data-action="scan" aria-label="${tr('showDirection')}">${icon('compass',23)}</button>`:''}${step.kind==='ride'?`<button class="map-touch" data-action="camera" aria-label="${e(cameraText(state.language,'title'))}">${icon('camera',23)}</button>`:''}<button class="map-touch" data-action="help" aria-label="${tr('showQuestion')}">${icon('question-card',23)}</button></div>`:''}
      ${slot("place-query")}
    </section>
    <section class="route-sheet" aria-label="${tr('routePlanner')}">
      <button class="sheet-handle" role="slider" aria-label="${tr('adjustSheet')}" aria-orientation="vertical" aria-valuemin="116" aria-valuemax="680" aria-valuenow="320"><span></span></button>
      <div class="collapsed-summary"><span>${step?placeName(state.route.steps.at(-1).to,state.language):draft.destination?e(fieldValue('destination')):tr('destination')}</span><button data-action="expand-sheet" aria-label="${tr('expandSheet')}">${icon('chevron-up',20)}</button></div>
      <div class="sheet-content">${step?guidancePanel(state,config,ui)+details:`<div class="sheet-title"><h1>${tr('routePlanner')}</h1>${ui.canResumeRoute?`<button type="button" class="resume-route" data-action="cancel-route-choices">${e(choiceLabels[state.language].resume)}</button>`:''}<button class="swap-button" data-action="swap-places" aria-label="${tr('swapPlaces')}">${icon('swap',20)}</button></div>
        <form id="route-form" class="compact-route-form"><div class="compact-fields"><label class="route-field"><span class="field-symbol origin-symbol">${icon('locate',18)}</span><span class="field-label">${tr('origin')}${draft.originPlace?.source==='google'?'<small>Google Maps</small>':''}</span><input aria-controls="results-origin" enterkeyhint="search" id="origin" name="origin" aria-label="${tr('origin')}" ${state.busy?'disabled':''} value="${e(fieldValue('origin'))}" placeholder="${tr('originPlaceholder')}" maxlength="80" required autocomplete="off"><button type="button" data-action="origin-gps" aria-label="${tr('useCurrentLocation')}">${icon('locate',18)}</button></label>${slot("origin")}<label class="route-field"><span class="field-symbol">${icon('pin',18)}</span><span class="field-label">${tr('destination')}${draft.destinationPlace?.source==='google'?'<small>Google Maps</small>':''}</span><input aria-controls="results-destination" enterkeyhint="search" id="destination" name="destination" aria-label="${tr('destination')}" ${state.busy?'disabled':''} value="${e(fieldValue('destination'))}" placeholder="${tr('destinationPlaceholder')}" maxlength="80" required autocomplete="off"></label>${slot("destination")}</div><button class="route-submit" type="submit" ${state.busy?'disabled':''}>${icon('route',20)}${tr(state.busy?'searching':'search')}</button></form>
`}
        ${!step && state.error?`<div class="route-feedback" role="alert"><p>${icon('warning',18)}${tr(state.error)}</p>${action('dismiss','close',null,'text-button')}</div>`:''}
        ${!step?`<p class="gps-feedback" role="status" ${['denied','unavailable','uncertain','locating'].includes(state.gps.status)?'':'hidden'}>${tr(state.gps.status)}</p>`:''}
        ${!step && state.offRoute?`<section class="route-feedback" role="alert"><h2>${tr('offRoute')}</h2><p>${tr('offRouteBody')}</p>${action('recover','recover','route')}${action('help','help','help')}</section>`:''}

      </div>
      ${step?sectorDock(state,ui):''}
    </section>
  </main>`;
}
