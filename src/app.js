import { placeResultsBody } from './features/mobile/journey.js';
import { mountRouteDiagram } from './features/mobile/route-diagram.js';
import { browseSectorIndex, createSurfaceFocus, displayedSector, sectorAction } from './shared/sectors.js';
import { mountSectorSwipe, enableSectorNavigationTaps, celebrate } from './features/mobile/sector-motion.js';
import { photoContext, photoJourneyKey, photoDirection, prepareSignPhoto } from './features/recognition/photo-card.js';
import { createFacilitySearch, facilityContext, facilityRouteInput } from './shared/facilities.js';
import { createStore } from './shared/store.js';
import { createProviders } from './providers/index.js';
import { request } from './providers/http.js';
import { chooseAdjacent, verifyPhoto, confirmedCurrentLocation, verifyBusStop } from './features/recognition/verification.js';
import { guidanceLocations } from './shared/guidance.js';
import { trackJourney } from './features/navigation/journey-path.js';
import { destinationCard, gpsMode, guidancePanel, sectorDock } from './features/mobile/guidance-ui.js';
import { deviationDescription, deviationDialog, deviationStatus } from './features/navigation/views.js';
import { placeTerm } from './shared/place-query.js';
import { suggestPlaces, createPlaceSession, placesLibrary, independentEndpoint, translatedGoogleName } from './features/navigation/google.js';
import { createGPS, freshFix } from './features/navigation/gps.js';
import { mountMap } from './features/navigation/map.js';
import { renderApp } from './features/mobile/views.js';
import { t } from './features/mobile/i18n.js';
import { readLanguage, rememberLanguage } from './features/mobile/preferences.js';
import { renderWelcome, mountWelcome } from './features/mobile/welcome.js';
import { mountSheet, sheetBounds, guidanceSheetBounds } from './features/mobile/sheet.js';
import { localized, validPoint } from './shared/contracts.js';

let savedLanguage = null;
try { savedLanguage = readLanguage(localStorage); } catch { /* Storage may be disabled. */ }
const language = savedLanguage || navigator.language.slice(0,2);
const store = createStore(language), providers = createProviders(), root = document.querySelector('#app');
let config, photo = null, mapCleanup = () => {}, welcomeCleanup = () => {}, showWelcome = !savedLanguage, operation = 0;
let miniRouteCleanup=()=>{},swipeCleanup=()=>{},sectorLockUntil=0;
const surfaceFocus=createSurfaceFocus();
let rerouteController=null, autoTimer=null, fieldTimer=null, deviation=null, autoArmed=true;
let placeSession=createPlaceSession(), placeController=null;
let pendingRecovery=null;
function cancelRecovery() { clearTimeout(autoTimer); autoTimer=null; pendingRecovery=null; }
function resetTracking() { cancelRecovery(); deviation=null; autoArmed=true; }

let sheetCleanup = () => {}, placeOperation = 0, originFromGPS = false;
const guidanceView={itineraryOpen:false,expandedLegs:null,photoOpen:false,cameraResult:null,cameraError:null,cameraKey:null,feedbackKey:null};
let photoSelection=0, itineraryRoute=null;
const mapView = {}, panelView = {}, diagramView = {}, placeSearch = { query: '', results: [], status: 'idle' };
const facilities = createFacilitySearch(input=>providers.facilities.search(input),()=>{if(config && store.get().tab==='facilities') render();});
const draft = { origin: '', destination: '' };
let plannerController = null;
let suspendedJourney = null, facilityController = null;
function invalidateRoute() {
  plannerController?.abort();
  if (guidanceView.routeChoices) {
    guidanceView.routeChoices = null;
    // Keep the focused input and any in-progress IME composition intact.
    root.querySelector('#route-choices')?.remove();
    root.querySelector('.choosing-route')?.classList.remove('choosing-route');
  }
  if (store.get().route) store.update({ route: null, stepIndex: 0, boarded: false, direction: null, recoveryRequired: false, offRoute: false });
}
const errorKey = code => ({ PLACE_NOT_SELECTED:'errorPlaceNotSelected', NO_ROUTE:'errorNoRoute',
  COMPLIANCE_PENDING:'errorCompliance', PROVIDER_AUTH_FAILED:'errorProviderAuth', QUOTA_EXCEEDED:'errorQuota', SERVICE_NOT_CONFIGURED: 'errorConfig', UPSTREAM_UNAVAILABLE: 'errorNetwork', NETWORK_ERROR: 'errorNetwork', INVALID_IMAGE: 'errorImage', BODY_TOO_LARGE: 'errorImage', DEMO_ROUTE_ONLY: 'errorDemo' }[code] || 'errorGeneric');
function render() {
  const key=photoJourneyKey(store.get());
  if(guidanceView.cameraKey!==key) { photo=null; guidanceView.cameraResult=null; guidanceView.cameraError=null; guidanceView.cameraKey=key; photoSelection++; }
  const focused = document.activeElement?.id;
  const selection = ['origin','destination','place-query'].includes(focused) ? document.activeElement.selectionStart : null;
  const itinerary=root.querySelector('.journey-itinerary'), photoPanel=root.querySelector('#photo-verification');
  const oldDetails = root.querySelector('.guidance-details');
  guidanceView.routeDetailsOpen = itineraryRoute === store.get().route && Boolean(oldDetails?.open);
  if(itineraryRoute!==store.get().route) { guidanceView.itineraryOpen=false; guidanceView.expandedLegs=null; guidanceView.feedbackKey=null; itineraryRoute=store.get().route; }
  else if(itinerary) { guidanceView.itineraryOpen=true; guidanceView.expandedLegs=Object.fromEntries([...itinerary.querySelectorAll('[data-route-leg]')].map(leg=>[leg.dataset.routeLeg,leg.open])); }
  if(photoPanel) guidanceView.photoOpen=photoPanel.open;
  const menuOpen = root.querySelector('#main-menu')?.open;
  mapCleanup(); welcomeCleanup(); sheetCleanup(); swipeCleanup(); miniRouteCleanup();
  const state = store.get();
  document.documentElement.lang = state.language === 'zh' ? 'zh-Hans' : state.language;
  document.body.classList.toggle('welcome-mode', showWelcome);
  if (showWelcome) {
    root.innerHTML = `<div class="phone-shell">${renderWelcome()}</div>`;
    welcomeCleanup = mountWelcome(root);
    return;
  }
  root.innerHTML = `<div class="phone-shell">${state.tab === 'journey' ? '' : '<div class="secondary-screen">'}${renderApp(state, config, draft, photo, { search: placeSearch, facilities:facilities.state, ...guidanceView, canResumeRoute: Boolean(suspendedJourney) })}${state.tab === 'journey' ? '' : '</div>'}</div>`;
  syncDeviationDialog(state);
  syncGPSMenu(state);
  miniRouteCleanup=mountRouteDiagram(root,store.get(),diagramView);
  swipeCleanup=mountSectorSwipe(root.querySelector('.sector-card'),browseSector);
  sheetCleanup = mountSheet(root.querySelector('.map-screen'),panelView);
  mapCleanup = mountMap(root.querySelector('#route-map'), state, config, mapView, draft.destinationPlace);
  const target = focused && document.getElementById(focused);
  if (target) { target.focus({ preventScroll: true }); if (typeof selection === 'number' && target.setSelectionRange) target.setSelectionRange(selection, selection); }

  if (menuOpen && root.querySelector('#main-menu')) root.querySelector('#main-menu').open = true;
}
function syncGPSMenu(state) {
  const button = root.querySelector('[data-action="gps-stop"]');
  if (button) button.hidden = !(gps.active || ['locating', 'tracking', 'uncertain'].includes(state.gps.status));
}
function syncDeviationDialog(state) {
  const dialog = root.querySelector('#deviation-dialog');
  if (!state.deviationDialog || !state.deviation) {
    if (dialog) { dialog.close(); dialog.remove(); }
    return;
  }
  if (dialog) {
    const body = dialog.querySelector('#deviation-body');
    const description = deviationDescription(state);
    if (body.textContent !== description) body.textContent = description;
    return;
  }
  const parent = root.querySelector('.secondary-screen') || root.querySelector('.phone-shell');
  parent.insertAdjacentHTML('beforeend', deviationDialog(state));
  const opened = parent.querySelector('#deviation-dialog');
  opened.showModal();
  opened.addEventListener('cancel', e => { e.preventDefault(); closeDeviation(); });
}
function updateGPSView(previous, state) {
  if(previous.gps!==state.gps) mapCleanup.updateGPS?.(state.gps);
  syncGPSMenu(state);
  if (showWelcome) return;
  const message = root.querySelector('.gps-feedback');
  if (message && previous.gps.status !== state.gps.status) {
    message.hidden = !['denied','unavailable','uncertain','locating'].includes(state.gps.status);
    message.textContent = t(state.language, state.gps.status);
  }
  const status = root.querySelector('[data-deviation-status]');
  if (status) {
    const html = deviationStatus(state);
    if (status.innerHTML !== html) status.innerHTML = html;
    const details = status.closest('details');
    details.hidden = details.dataset.hasRouteDetails !== 'true' && !html;
  }
  const bus = root.querySelector('.bus-gps-status');
  if (bus) {
    bus.querySelector('p').textContent = t(state.language, state.gps.status);
    bus.querySelector('.route-feedback').hidden = !state.offRoute;
  }
  if (state.route && state.tab === 'journey') {
    if (previous.offRoute !== state.offRoute || previous.timelineFocusIndex !== state.timelineFocusIndex) {
      const active=document.activeElement;
      const restoreFocus=active?.matches('.sector-card,.sector-browse,.sector-complete');
      const action=active?.dataset?.action;
      swipeCleanup();
      const next=document.createRange().createContextualFragment(guidancePanel(state,config,guidanceView));
      const heading=root.querySelector('.guidance-step');
      heading.replaceChildren(...next.querySelector('.guidance-step').childNodes);
      root.querySelector('.sector-card').replaceWith(next.querySelector('.sector-card'));
      root.querySelector('.sector-dock').outerHTML = sectorDock(state, guidanceView);
      if(previous.offRoute!==state.offRoute) root.querySelector('.destination-card').outerHTML=destinationCard(state);
      swipeCleanup = mountSectorSwipe(root.querySelector('.sector-card'), browseSector);
      if(restoreFocus) {
        const button=action && root.querySelector(`.sector-dock [data-action="${action}"]:not(:disabled)`);
        (button || root.querySelector('.sector-card')).focus({preventScroll:true});
      }
    } else if (state.recoveryRequired && previous.gps.status !== state.gps.status) {
      root.querySelector('.sector-dock').outerHTML = sectorDock(state, guidanceView);
    } else {
      const mode = root.querySelector('.sector-mode'), html = gpsMode(state);
      if (mode && mode.outerHTML !== html) mode.outerHTML = html;
    }
  }
  syncDeviationDialog(state);
}
async function updateGoogleLabels(language) {
  for (const field of ['origin','destination']) {
    const place=draft[field+'Place'];
    if (!place || place.source!=='google') continue;
    try {
      const label=place.googleNames[language] || await translatedGoogleName(config.maps.key,place.googlePlaceId,language);
      if (label && draft[field+'Place']===place && store.get().language===language) {
        place.googleNames[language]=label;
        if (place.name===label) continue;
        place.name=label; draft[field]=label;
        const input=root.querySelector('#'+field);
        if (input) input.value=label;
        if (!document.activeElement?.matches(searchInputSelector) && placeSearch.status==='idle') render();
      }
    } catch { /* Keep the selected place's last available display name. */ }
  }
}
function chooseLanguage(language, enter = false) {
  if (!['ko','ja','en','zh'].includes(language)) return;
  try { rememberLanguage(localStorage, language); } catch { /* Keep usable without storage. */ }
  if (enter) showWelcome = false;
  cancelPlaceLookups(); placeSession=createPlaceSession(); placeSearch.status='idle'; placeSearch.results=[];
  store.update({ language, ...(enter ? { tab: 'journey' } : {}) });
  updateGoogleLabels(language);
  const menu = root.querySelector('#main-menu'); if (menu) menu.open = false;
  if (enter) { history.replaceState({screen:'journey'},'',location.pathname+location.search); window.scrollTo(0,0); }
}
function acceptPosition(position) {
  const state = store.get();
  if(state.journeyComplete) return;
  const age = Date.now() - position.timestamp;
  if (!validPoint(position.coordinates) || !Number.isFinite(age) || age < 0 || age > 10000
    || !Number.isFinite(position.accuracy) || position.accuracy < 0) return;
  if (originFromGPS && position.source === 'GPS' && position.accuracy<=80) {
    const name=Object.fromEntries(['ko','en','ja','zh'].map(l=>[l,t(l,'currentLocation')]));
    draft.origin=name.ko; draft.originPlace={id:'current',name,coordinates:position.coordinates,source:'gps'};
    originFromGPS=false;invalidateRoute();
    const origin = root.querySelector('#origin');
    if (origin) origin.value = name[state.language];
  }
  if(!state.route || store.get().route!==state.route) {
    store.update({gps:{status:position.accuracy<=80?'tracking':'uncertain',position}});return;
  }
  const wasOff=deviation?.phase==='OFF_ROUTE';
  deviation=trackJourney(deviation,position,state.route);
  const offRoute=deviation.phase==='OFF_ROUTE';
  const status=deviation.uncertain && (position.accuracy>30 || Date.now()-position.timestamp>10000)?'uncertain':'tracking';
  const focus=state.tab==='journey'?surfaceFocus.observe({...state,offRoute},position):null;
  const shouldOpen=offRoute && !deviation.uncertain && autoArmed && !state.deviationDialog && !state.busy && !state.journeyComplete;
  if(!offRoute) {cancelRecovery();if(wasOff)rerouteController?.abort();if(deviation.phase==='ON_ROUTE' && !deviation.uncertain)autoArmed=true;}
  store.update({gps:{status,position},deviation,offRoute,deviationDialog:offRoute && (shouldOpen || state.deviationDialog),
    ...(focus!==null?{timelineFocusIndex:focus}:{})});
  if(shouldOpen) autoArmed=false;
  if(shouldOpen && !state.boarded && position.source!=='SIMULATION') pendingRecovery={route:state.route,dueAt:Date.now()+5000};
  continueRecovery();
}
function continueRecovery() {
  if(!pendingRecovery || autoTimer!==null) return;
  const state=store.get();
  if(state.route!==pendingRecovery.route || !state.offRoute || !state.deviationDialog || state.boarded) return cancelRecovery();
  const remaining=pendingRecovery.dueAt-Date.now();
  if(remaining>0) {
    autoTimer=setTimeout(()=>{autoTimer=null;continueRecovery();},remaining);
  } else if(!state.busy && !state.deviation?.uncertain && freshFix(state.gps)
      && state.deviation.distance - state.gps.position.accuracy >= 70) {
    findRoute(true);
  }
}
function closeDeviation() {
  rerouteController?.abort();cancelRecovery();store.update({deviationDialog:false});
}
const gps=createGPS(acceptPosition,status=>{
  if (status === 'denied') { cancelRecovery(); rerouteController?.abort(); }
  if (['denied','idle'].includes(status) || (status === 'unavailable' && !gps.active)) originFromGPS=false;
  const idle=status==='idle';
  if(idle) {rerouteController?.abort();resetTracking();}
  store.update({gps:{status,position:idle?null:store.get().gps.position},...(idle?{offRoute:false,deviation:null,deviationDialog:false}:{})});
}, (heading, source, status) => {
  mapView.heading = heading;
  mapView.headingSource = source;
  mapView.headingStatus = status;
  mapCleanup.updateHeading?.();
});
function locate(setOrigin = false) {
  if (setOrigin) originFromGPS = true;
  mapView.followLocation = true;
  gps.start();
  const current = store.get().gps;
  if (freshFix(current) && current.position.source === 'GPS') {
    if (setOrigin) acceptPosition(current.position);
    else mapCleanup.updateGPS?.(current);
  }
}
async function busy(action) {
  if (store.get().busy) return;
  const id = ++operation;
  store.update({ busy: true, error: null });
  try { await action(); } catch (error) {
    if (id === operation) {
      const screen=root.querySelector('.phone-shell');
      if (store.get().tab==='journey' && !store.get().route && screen) panelView.sheetHeight=sheetBounds(screen.clientHeight).max;
      store.update({ error: errorKey(error.code || error.message) });
    }
  }
  finally { if (id === operation) store.update({ busy: false }); }
}
function enterRoutePlanner(choices = null, nextDraft = {}) {
  const state = store.get();
  if (state.route) {
    suspendedJourney = { state, draft: {...draft} };
    cancelRecovery();
    autoArmed = false;
    const updateHistory = history.state?.screen === 'journey' ? 'pushState' : 'replaceState';
    history[updateHistory]({ screen: 'route-planner' }, '', '#routes');
  }
  originFromGPS = false;
  Object.assign(draft, nextDraft);
  guidanceView.routeChoices = choices;
  panelView.sheetHeight = sheetBounds(root.querySelector('.phone-shell').clientHeight).base;
  store.planRoute();
}
function cancelRoutePlanner(fromHistory = false) {
  if (!suspendedJourney) return;
  const saved = suspendedJourney, current = store.get();
  suspendedJourney = null;
  guidanceView.routeChoices = null;
  plannerController?.abort();
  operation++;
  dismissSearch();
  originFromGPS = false;
  Object.assign(draft, {originPlace:null, destinationPlace:null}, saved.draft);
  panelView.sheetHeight = guidanceSheetBounds(root.querySelector('.phone-shell').clientHeight).base;
  cancelRecovery();
  autoArmed = !saved.state.offRoute;
  store.resumeRoute(saved.state);
  deviation = store.get().deviation;
  if (!fromHistory && history.state?.screen === 'route-planner') history.back();
  if (freshFix(current.gps)) acceptPosition(current.gps.position);
}
function showRouteChoices(result, destinationRequest, mode, nextDraft) {
  const {alternatives = [], ...first} = result;
  enterRoutePlanner({ options: [first, ...alternatives], destinationRequest, mode }, nextDraft);
}
function startRoute(route, choices) {
  const recovering = choices.mode === 'recovery' || suspendedJourney?.state.offRoute;
  suspendedJourney = null;
  guidanceView.routeChoices = null;
  originFromGPS = false;
  guidanceView.itineraryOpen = false;
  guidanceView.expandedLegs = null;
  guidanceView.photoOpen = false;
  photo = null;
  if (choices.mode === 'facility') gps.stop();
  resetTracking();
  surfaceFocus.reset();
  if (recovering) autoArmed = false;
  mapView.placeId = draft.destinationPlace?.id;
  panelView.sheetHeight = guidanceSheetBounds(root.querySelector('.phone-shell').clientHeight).base;
  store.setRoute(route, choices.destinationRequest);
  if (history.state?.screen === 'route-planner') history.back();
}
async function findRoute(recover = false) {
  const state = store.get();
  if (state.busy) return;
  const position = state.gps.position;
  cancelRecovery();
  if (recover && (!state.route || state.boarded)) return;
  if (recover && !freshFix(state.gps,20000)) return store.update({ error: 'errorNoPosition' });
  guidanceView.routeChoices = null;
  await busy(async () => {
    if(config.mode==='service' && !recover && (!draft.originPlace || !draft.destinationPlace)) throw new Error('PLACE_NOT_SELECTED');
    const end=recover?state.destinationRequest:null;
    const routeInput={origin:recover?t(state.language,'currentLocation'):draft.origin,destination:end?.destination ?? draft.destination,
      language:state.language,...(recover?{originCoordinates:position.coordinates,originSource:'gps',previousRouteId:state.route.id,eventId:globalThis.crypto.randomUUID?.() || String(Date.now())}:
      draft.originPlace && (config.mode!=='demo' || draft.originPlace.id==='current' || draft.originPlace.kind==='facility')?{originCoordinates:draft.originPlace.coordinates,originSource:draft.originPlace.source}:{}),
      ...(end || (draft.destinationPlace?{destinationCoordinates:draft.destinationPlace.coordinates,destinationSource:draft.destinationPlace.source}:{}))};
    const controller=new AbortController();
    if(recover)rerouteController=controller;
    else plannerController=controller;
    let route;
    try {route=await providers.routes.find(routeInput,controller.signal);}
    catch(error) {if(controller.signal.aborted)return;throw error;}
    finally {
      if(rerouteController===controller)rerouteController=null;
      if(plannerController===controller)plannerController=null;
    }
    if(controller.signal.aborted || store.get().tab!==state.tab || store.get().route!==state.route) return;
    if(recover && (store.get().route!==state.route || store.get().boarded || !freshFix(store.get().gps,20000))) return;
    const destinationRequest = {destination:routeInput.destination,destinationCoordinates:routeInput.destinationCoordinates,destinationSource:routeInput.destinationSource};
    if (recover) {
      const name = Object.fromEntries(['ko','en','ja','zh'].map(language => [language,t(language,'currentLocation')]));
      showRouteChoices(route, state.destinationRequest || destinationRequest, 'recovery', {
        origin: routeInput.origin, originPlace: {id:'current',name,coordinates:position.coordinates,source:'gps'}
      });
    } else {
      showRouteChoices(route, destinationRequest, 'search');
    }
  });
  if (guidanceView.routeChoices) root.querySelector('#route-choices-heading')?.focus({ preventScroll: true });
  if(store.get().route && freshFix(store.get().gps))acceptPosition(store.get().gps.position);
}
async function analyze(demoCase) {
  const state = store.get(), step = state.route?.steps[state.stepIndex];
  if (step?.kind !== 'ride' || (!demoCase && !photo)) return;
  await busy(async () => {
    const observation = await providers.signs.read({ ...(config.mode === 'demo' ? { demoCase, step: step.id, stationId: guidanceLocations(state).current?.id } : { image: photo }), language: state.language });
    const latest=store.get();
    if(latest.route?.id!==state.route.id || latest.stepIndex!==state.stepIndex || latest.stopIndex!==state.stopIndex) return;
    const confirmed=confirmedCurrentLocation(latest,observation);
    const index=confirmed?step.stops?.findIndex(p=>p.id===confirmed.id):-1;
    const position=confirmed?{...latest,...(index>=0?{stopIndex:index}:{}),location:confirmed,locationEvidence:{source:'sign',location:confirmed}}:latest;
    const direction=observation.currentStation && !confirmed?{status:'uncertain',reason:'unknown-current',method:'photo',observation}:verifyPhoto(position,observation);
    store.recordDirection(direction,confirmed || (step.transport==='bus' && direction.status==='correct'?step.from:null));
  });
}
function browseSector(direction) {
  const state=store.get();
  if(!state.route || state.tab!=='journey' || state.deviationDialog) return;
  const index=browseSectorIndex(state,direction);
  if(index!==displayedSector(state)) store.update({timelineFocusIndex:index});
}
function focusCurrentSector() {
  store.update({timelineFocusIndex:store.get().stepIndex});
}
function performSector() {
  const state=store.get();
  if(displayedSector(state)!==state.stepIndex) return focusCurrentSector();
  if(state.busy || performance.now()<sectorLockUntil) return;
  const action=sectorAction(state).action;
  if(action==='recover') return freshFix(state.gps,20000)?findRoute(true):tab('help');
  if(action==='review' && state.offRoute && !state.boarded) return findRoute(true);
  if(action==='review') return tab(state.route.steps[state.stepIndex].kind==='ride'?'scan':'help');
  if(action==='safe-alight') { cancelRecovery(); surfaceFocus.reset(); store.alight(); closeDeviation(); return; }
  if(action==='restart') {
    gps.stop();surfaceFocus.reset();guidanceView.feedbackKey=null;
    panelView.sheetHeight=sheetBounds(root.querySelector('.phone-shell').clientHeight).base;
    store.update({route:null,stepIndex:0,stopIndex:0,boarded:false,direction:null,location:null,locationEvidence:null,journeyComplete:false,undoSector:null,timelineFocusIndex:null,recoveryRequired:false,offRoute:false});return;
  }
  sectorLockUntil=performance.now()+750;
  const kind=store.completeSector();
  if(!kind) return;
  if(kind==='arrival') gps.stop();
  surfaceFocus.reset();resetTracking();
  guidanceView.feedbackKey=kind==='board'?'boardDone':kind==='arrival'?'arrived':'done';
  render();celebrate(root,kind);
}
async function analyzeCamera() {
  const state=store.get(), context=photoContext(state), image=photo, key=photoJourneyKey(state);
  if(!context || !image || !config.photoOCR) return;
  await busy(async()=>{
    guidanceView.cameraError=null;
    try {
      const result=await providers.camera.check({image,context});
      if(photoJourneyKey(store.get())!==key || photo!==image) return;
      const mapped=photoDirection(store.get(),result);
      store.recordDirection(mapped.direction,mapped.current);
      guidanceView.cameraKey=photoJourneyKey(store.get());
      guidanceView.cameraResult={...result,language:context.lang};
      render();
    } catch(error) { guidanceView.cameraError=error.code==='SERVICE_NOT_CONFIGURED'?'unavailable':error.code==='INVALID_IMAGE' || error.code==='BODY_TOO_LARGE'?'invalid':'failed'; }
  });
  if (store.get().tab==='camera' && guidanceView.cameraResult) {
    const card=root.querySelector('.camera-result');
    card?.focus({preventScroll:true});
    card?.scrollIntoView({block:'start'});
  }
}
function tab(value) {
  if (value !== 'journey') plannerController?.abort();
  if (value !== 'facilities') facilityController?.abort();
  const menu=root.querySelector('#main-menu');if(menu)menu.open=false;
  if(value==='journey') {
    if(['help','scan','facilities','camera','itinerary','route-diagram'].includes(history.state?.screen)) { history.back(); return; }
  } else {
    const next={screen:value}, hash=value==='help'?'#question':value==='facilities'?'#facilities':value==='camera'?'#camera':value==='itinerary'?'#itinerary':value==='route-diagram'?'#route-diagram':'#direction';
    if(['help','scan','facilities','camera','itinerary','route-diagram'].includes(history.state?.screen)) history.replaceState(next,'',hash);
    else history.pushState(next,'',hash);
  }
  store.update({tab:value,error:null});
  if(value==='facilities') loadFacilities();
}
window.addEventListener('popstate',()=> {
  const screen = history.state?.screen;
  if (!['journey','route-planner'].includes(screen)) plannerController?.abort();
  if (screen !== 'facilities') facilityController?.abort();
  if (screen === 'journey' && suspendedJourney) { cancelRoutePlanner(true); return; }
  store.update({tab:['help','scan','facilities','camera','itinerary','route-diagram'].includes(screen)?screen:'journey',error:null});
  if(store.get().tab==='facilities') loadFacilities();
});
function loadFacilities(category=facilities.state.category) {
  facilities.state.departError=null;
  return facilities.load(facilityContext(store.get()),category,store.get().language);
}
async function departFacility(index) {
  const previous=store.get(), facility=facilities.state.items[index];
  if(previous.busy || !facility || facilityContext(previous)?.key!==facilities.state.context?.key) return;
  const input=facilityRouteInput(previous,facility);
  if (facilities.state.source === 'kakao') input.originSource = 'kakao';
  const controller = new AbortController();
  facilityController = controller;
  facilities.state.departError=null;
  store.update({busy:true,error:null});
  try {
    const route=await providers.routes.find(input,controller.signal);
    if(controller.signal.aborted || store.get().route!==previous.route || store.get().tab!=='facilities') return;
    const {destination,destinationCoordinates,destinationSource} = input;
    const destinationRequest = previous.destinationRequest || {destination,destinationCoordinates,destinationSource};
    showRouteChoices(route, destinationRequest, 'facility', {
      origin:facility.name, originPlace:{id:facility.id,kind:'facility',name:facility.name,coordinates:facility.coordinates,source:input.originSource},
      destination, destinationPlace:draft.destinationPlace || {id:'original-destination',name:destination,coordinates:destinationCoordinates,source:destinationSource}
    });
  } catch { if (!controller.signal.aborted) facilities.state.departError=true; }
  finally {
    if (facilityController === controller) facilityController = null;
    store.update({busy:false});
    if (guidanceView.routeChoices) root.querySelector('#route-choices-heading')?.focus({preventScroll:true});
  }
}
const searchInputSelector = '#origin, #destination, #place-query';
function paintResults() {
  const owner = placeSearch.field || 'place-query';
  for (const slot of root.querySelectorAll('[data-place-results]')) {
    const visible = slot.dataset.placeResults === owner && placeSearch.status !== 'idle';
    slot.hidden = !visible;
    slot.innerHTML = visible ? placeResultsBody(store.get(),config,placeSearch) : '';
  }
}
function cancelPlaceLookups() {
  clearTimeout(fieldTimer);
  placeOperation++;
  placeController?.abort();
  placeController=null;
}
function dismissSearch() {
  cancelPlaceLookups();
  placeSession=createPlaceSession();
  Object.assign(placeSearch,{status:'idle',field:null,results:[],independent:null});
  if(document.activeElement?.matches(searchInputSelector)) document.activeElement.blur();
  paintResults();
}
document.addEventListener('pointerdown',event=>{
  if (!event.target.closest(searchInputSelector+', [data-place-results], #place-search-form') &&
      (placeSearch.field || placeSearch.status !== 'idle' || document.activeElement?.matches(searchInputSelector))) dismissSearch();
},true);
root.addEventListener('keydown',event=>{
  if(event.isComposing || !event.target.matches(searchInputSelector)) return;
  if(event.key === 'Escape'){event.preventDefault();dismissSearch();}
  if(event.key === 'Enter' && event.target.id !== 'place-query' && !draft[event.target.id+'Place']){
    event.preventDefault();clearTimeout(fieldTimer);
    placeSearch.field=event.target.id;placeSearch.query=event.target.value;
    searchPlaces();
  }
});
root.addEventListener('focusin',event=>{
  if (event.target.matches(searchInputSelector) && (placeSearch.field || 'place-query') !== event.target.id){
    cancelPlaceLookups(); placeSession=createPlaceSession();
    Object.assign(placeSearch,{field:event.target.id==='place-query'?null:event.target.id,query:event.target.value,status:'idle',results:[]});
    paintResults();
  }
});
function searchPlaces() {
  cancelPlaceLookups();
  const query = placeSearch.query.trim(), language = store.get().language, id = placeOperation;
  if (!query) return;
  placeController=new AbortController();
  const signal=AbortSignal.any([placeController.signal,AbortSignal.timeout(12000)]);
  const groups={local:[],google:[],online:[]};
  let pending=0, error=null;
  Object.assign(placeSearch,{status:'loading',results:[]});
  paintResults();

  function collect(group, request) {
    pending++;
    return request.then(items => { groups[group]=items; }).catch(reason => { error=reason; }).finally(() => {
      pending--;
      if (id!==placeOperation) return;
      // Keep an exact official station near the top and surface Google's general places alongside it.
      const exact = groups.local.filter(p=>p.kind==='rail' && Object.values(p.name).some(n=>placeTerm(n)===placeTerm(query)));
      const all = [...exact,...groups.google,...groups.online,...groups.local];
      const results = [...new Map(all.map(p=>[p.id,p])).values()];
      const status = pending ? 'loading' : error && !results.length ? 'error' : 'done';
      Object.assign(placeSearch,{status,results,error:error && errorKey(error.code || error.message)});
      paintResults();
    });
  }

  const local = collect('local',providers.places.search(query,language,'local',signal));
  const online = config.mode==='service' && config.onlinePlaces && query.length>=2
    ? collect('online',providers.places.search(query,language,'online',signal)) : Promise.resolve();
  placeSearch.independent=Promise.all([local,online]).then(()=>[...groups.local,...groups.online]);

  if (config.mode==='service' && config.googlePlaces && config.maps) {
    collect('google',suggestPlaces(query,language,placeSession,()=>placesLibrary(config.maps.key,language))
      .then(items=>items.map(item=>({id:'google:'+item.placeId,name:item.mainText,mainText:item.mainText,
        address:item.secondaryText || '',kind:item.station?'rail':item.bus?'bus':'place',station:item.station,bus:item.bus,source:'google',resolve:item.resolve}))));
  }
}
root.addEventListener('submit', event => {
  if (event.target.id === 'route-form') { event.preventDefault(); dismissSearch(); findRoute(); }
  if (event.target.id === 'place-search-form') { event.preventDefault(); clearTimeout(fieldTimer);placeSearch.field=null;placeSearch.query=root.querySelector('#place-query').value;searchPlaces(); }
  if (event.target.id === 'bus-stop-form') { event.preventDefault(); const result=verifyBusStop(store.get(),new FormData(event.target).get('stopId')); store.recordDirection(result,result.status==='correct'?store.get().route.steps[store.get().stepIndex].from:null); }
});
function updateSearchInput(event) {
  const input=event.target;
  if(!input.matches(searchInputSelector))return;
  cancelPlaceLookups();
  const field=input.id==='place-query'?null:input.id;
  if(field==='origin') originFromGPS=false;
  if(field){draft[field]=input.value;delete draft[field+'Place'];invalidateRoute();}
  else placeSearch.topQuery=input.value;
  Object.assign(placeSearch,{field,query:input.value,status:'idle',results:[]});
  paintResults();
  if(!event.isComposing && input.value.trim())fieldTimer=setTimeout(searchPlaces,250);
}
root.addEventListener('input',updateSearchInput);
root.addEventListener('compositionend',updateSearchInput);
root.addEventListener('change', async event => {
  if (['photo','photo-gallery'].includes(event.target.id)) {
    const file = event.target.files[0];
    if (!file || store.get().busy) return;
    const selected=++photoSelection, key=photoJourneyKey(store.get());
    photo=null;
    guidanceView.cameraResult=null; guidanceView.cameraError=null;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {guidanceView.cameraError='invalid';render();return;}
    render();
    try {
      const image=await prepareSignPhoto(file);
      if(selected!==photoSelection || key!==photoJourneyKey(store.get())) return;
      photo=image;
      store.update({ direction: null, error: null });
    } catch {if(selected===photoSelection && key===photoJourneyKey(store.get())) {guidanceView.cameraError='invalid'; render();}}
  }
});
enableSectorNavigationTaps(root);
root.addEventListener('click', async event => {
  const facilityChoice=event.target.closest('[data-facility-category], [data-facility-depart]');
  if(facilityChoice && !store.get().busy) {
    if(facilityChoice.dataset.facilityCategory) loadFacilities(facilityChoice.dataset.facilityCategory);
    else departFacility(Number(facilityChoice.dataset.facilityDepart));
    return;
  }
  const targetChoice=event.target.closest('[data-help-target], [data-adjacent], [data-boarded]');
  if(targetChoice && !store.get().busy) {
    if(targetChoice.dataset.helpTarget) store.update({helpTarget:targetChoice.dataset.helpTarget});
    else if(targetChoice.dataset.adjacent) store.recordDirection(chooseAdjacent(store.get(),targetChoice.dataset.adjacent));
    else {
      const state=store.get(), boarded=targetChoice.dataset.boarded==='true';
      if (state.boarded===boarded) return;
      if (state.tab==='camera') {
        // Keep the chosen image, but judge it again for the newly selected boarding state.
        guidanceView.cameraKey=photoJourneyKey({...state,boarded});
        guidanceView.cameraResult=null;
        guidanceView.cameraError=null;
      }
      store.update({boarded,direction:state.tab!=='camera' && state.direction?.status==='wrong'?state.direction:null});
    }
    return;
  }
  const option=event.target.closest('[data-route-option]');
  if(option && !store.get().busy) {
    const choices=guidanceView.routeChoices;
    const route=choices?.options[Number(option.dataset.routeOption)];
    if (route && !store.get().route && store.get().tab === 'journey') {
      startRoute(route, choices);
      if(freshFix(store.get().gps))acceptPosition(store.get().gps.position);
    }
    return;
  }
  const placeChoice = event.target.closest('[data-place-index]');
  if (placeChoice && !store.get().busy) {
    let place=placeSearch.results[Number(placeChoice.dataset.placeIndex)];
    if (!place) return;
    const field=placeChoice.dataset.field || placeSearch.field || 'destination';
    if(field==='origin') originFromGPS=false;
    if(document.activeElement?.matches(searchInputSelector))document.activeElement.blur();
    if(place.resolve){
      const version=++placeOperation, independent=placeSearch.independent;
      placeSearch.status='loading'; paintResults();
      try {
        const resolved=await place.resolve();
        if(version!==placeOperation)return;
        let endpoint=null;
        if(!config.googleCoordinatesToOdsay) {
          endpoint=independentEndpoint(place,resolved,placeSearch.results);
          if(!endpoint) {
            const name=place.mainText.slice(0,80);
            // A partial typed query may omit the selected POI. Only its chosen name is sent to search.
            const more=placeTerm(name)!==placeTerm(placeSearch.query)
              ? providers.places.search(name,store.get().language,undefined,
                AbortSignal.any([placeController.signal,AbortSignal.timeout(6500)])).catch(()=>[]) : [];
            const lists=await Promise.all([independent,more]);
            endpoint=independentEndpoint(place,resolved,lists.flat());
          }
        }
        if(version!==placeOperation)return;
        place=endpoint || {id:place.id,source:'google',googlePlaceId:resolved.placeId,googleNames:{[store.get().language]:place.name},
          name:place.name,coordinates:resolved.coordinates,address:place.address};
      } catch {
        if(version===placeOperation){Object.assign(placeSearch,{status:'error',error:'errorPlaces'});paintResults();}
        return;
      }
    }
    draft[field]=localized(place.name,store.get().language); draft[field+'Place']=place; placeSearch.field=null;
    dismissSearch();
    panelView.sheetHeight=sheetBounds(root.querySelector('.phone-shell').clientHeight).base;
    const requiresAlternative = !config.googleCoordinatesToOdsay && [draft.originPlace,draft.destinationPlace].some(p=>p?.source==='google');
    invalidateRoute(); store.update({error:requiresAlternative?'errorCompliance':null}); return;
  }
  const choice = event.target.closest('[data-welcome-language], [data-language]');
  if (choice) return chooseLanguage(choice.dataset.welcomeLanguage || choice.dataset.language, Boolean(choice.dataset.welcomeLanguage));
  const target = event.target.closest('[data-action], [data-tab]');
  if (!target || target.disabled) return;
  if (target.dataset.tab) return tab(target.dataset.tab);
  const state = store.get();
  if (state.busy && !['back-guidance','dismiss','close-deviation','cancel-route-choices','retry-compass','browse-prev','browse-next','focus-current'].includes(target.dataset.action)) return;
  switch (target.dataset.action) {
    case 'complete-sector': performSector(); break;
    case 'undo-sector': if(store.undoSector()) {sectorLockUntil=0;surfaceFocus.reset();guidanceView.feedbackKey='undone';render();} break;
    case 'browse-prev': browseSector(-1); break;
    case 'browse-next': browseSector(1); break;
    case 'focus-current': focusCurrentSector(); break;
    case 'camera-analyze': analyzeCamera(); break;
    case 'facilities-retry': loadFacilities(); break;
    case 'back-guidance': tab('journey'); break;
    case 'next-stop': photo=null; store.progressRide(); break;
    case 'not-listed': store.recordDirection({status:'uncertain',reason:'not-listed',method:'adjacent',observation:{text:'',nextStops:[],context:'unknown',confidence:0}}); break;
    case 'edit-route': enterRoutePlanner(); break;
    case 'cancel-route-choices': cancelRoutePlanner(); break;
    case 'close-results': dismissSearch(); break;
    case 'expand-sheet': panelView.sheetHeight=(state.route?guidanceSheetBounds:sheetBounds)(root.querySelector('.phone-shell').clientHeight).base; render(); break;
    case 'swap-places': {
      originFromGPS = false;
      [draft.origin,draft.destination]=[draft.destination,draft.origin];
      [draft.originPlace,draft.destinationPlace]=[draft.destinationPlace,draft.originPlace]; invalidateRoute(); render(); break;
    }
    case 'origin-gps': locate(true); break;
    case 'photo-credits': root.querySelector('#photo-credits').showModal(); break;
    case 'close-credits': root.querySelector('#photo-credits').close(); break;
    case 'journey': case 'scan': case 'help': case 'facilities': case 'camera': case 'itinerary': case 'route-diagram': tab(target.dataset.action); break;
    case 'board': if (!state.recoveryRequired && state.direction?.status!=='wrong') store.update({ boarded: true, direction: null }); break;
    case 'alight': cancelRecovery(); surfaceFocus.reset(); photo = null; store.alight(); closeDeviation(); break;
    case 'advance': gps.stop(); resetTracking(); photo = null; store.advance(); break;
    case 'reset': gps.stop(); resetTracking(); photo = null; store.update({ route: null, stepIndex: 0, boarded: false, direction: null, location: null, recoveryRequired: false, offRoute: false, gps: { status: 'idle', position: null } }); break;
    case 'gps-start': locate(); break;
    case 'retry-compass': gps.retryCompass(); break;
    case 'close-deviation': closeDeviation();break;
    case 'gps-stop': gps.stop(); break;
    case 'recover': findRoute(true); break;
    case 'analyze': analyze(); break;
    case 'sample-correct': analyze('correct'); break;
    case 'sample-wrong': analyze('wrong'); break;
    case 'sample-uncertain': analyze('uncertain'); break;
    case 'retry': photo = null; store.update({ direction: null }); break;
    case 'dismiss': store.update({ error: null }); break;
    case 'sim-on': case 'sim-off': case 'sim-weak': {
      if (config.mode !== 'demo') return;
      gps.stop();
      const point = state.route.steps[state.stepIndex].from.coordinates;
      const coordinates = target.dataset.action === 'sim-off' ? [point[0] + 0.02, point[1] + 0.02] : point;
      const position = { coordinates, source:'SIMULATION', accuracy: target.dataset.action === 'sim-weak' ? 500 : 15, timestamp: Date.now() };
      acceptPosition(position);
      break;
    }
  }
});
window.addEventListener('pagehide', () => {cancelPlaceLookups();cancelRecovery();gps.stop();});
try {
  config = await request('/api/config');
  if (!['demo','service'].includes(config.mode)) throw new Error('Invalid configuration');
  if (config.mode === 'demo') Object.assign(draft, { origin: '명동', destination: '성수', originPlace: config.defaultJourney?.origin, destinationPlace: config.defaultJourney?.destination });
  history.replaceState({screen:'journey'},'',location.pathname+location.search);
  let previous = store.get();
  const gpsKeys = new Set(['gps','deviation','offRoute','deviationDialog','timelineFocusIndex']);
  store.subscribe(state => {
    const before = previous;
    previous = state;
    const changed = Object.keys(state).filter(key => state[key] !== before[key]);
    if (changed.length && changed.every(key => gpsKeys.has(key))) updateGPSView(before, state);
    else render();
  });
  render();
} catch {
  root.replaceChildren();
  const p = document.createElement('p'); p.className = 'boot'; p.textContent = t(store.get().language, 'errorNetwork'); root.append(p);
}
