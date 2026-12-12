import {mergePlaceSuggestions} from './shared/place-query.js';
import { mountRouteDiagram } from './features/mobile/route-diagram.js';
import { createSurfaceFocus, sectorAction } from './shared/sectors.js';
import { mountSectorSwipe, celebrate } from './features/mobile/sector-motion.js';
import { photoContext, photoJourneyKey, photoDirection, prepareSignPhoto } from './features/recognition/photo-card.js';
import {facilitySearchContext,facilityFixAge,facilityGPSReading} from './shared/facility-area.js';
import {renderFacilityPreview} from './features/mobile/facilities.js';
import { createFacilitySearch } from './shared/facilities.js';

import { createStore } from './shared/store.js';
import { createProviders } from './providers/index.js';
import { request } from './providers/http.js';
import { chooseAdjacent, verifyPhoto, confirmedCurrentLocation, verifyBusStop } from './features/recognition/verification.js';
import { guidanceLocations, transferRide } from './shared/guidance.js';
import { trackJourney } from './features/navigation/journey-path.js';
import { deviationDialog, gpsConsentDialog } from './features/navigation/views.js';
import { independentEndpoint, suggestPlaces, createPlaceSession, placesLibrary } from './features/navigation/google.js';
import { createGPS, freshFix } from './features/navigation/gps.js';
import { mountMap } from './features/navigation/map.js';
import {mapDisplayState} from './features/navigation/map-camera.js';
import { renderApp } from './features/mobile/views.js';
import { renderPlaceResults } from './features/mobile/journey.js';
import { icon } from './features/mobile/html.js';
import { t } from './features/mobile/i18n.js';
import { readLanguage, rememberLanguage } from './features/mobile/preferences.js';
import { renderWelcome, mountWelcome } from './features/mobile/welcome.js';
import { mountSheet, sheetBounds, guidanceSheetBounds, trackSearchKeyboard } from './features/mobile/sheet.js';
import { localized, validPoint } from './shared/contracts.js';

let savedLanguage = null;
try { savedLanguage = readLanguage(localStorage); } catch { /* Storage may be disabled. */ }
const language = savedLanguage || navigator.language.slice(0,2);
const store = createStore(language), providers = createProviders(), root = document.querySelector('#app');
trackSearchKeyboard(root);
let config, photo = null, mapCleanup = () => {}, welcomeCleanup = () => {}, showWelcome = !savedLanguage, operation = 0;
let miniRouteCleanup=()=>{},swipeCleanup=()=>{},sectorLockUntil=0;
const surfaceFocus=createSurfaceFocus();
let rerouteController=null, fieldTimer=null, deviation=null, alertArmed=true;
let placeSession=createPlaceSession();
function resetTracking() { deviation=null; alertArmed=true; }

let sheetCleanup = () => {}, placeOperation = 0, originFromGPS = false;
const guidanceView={itineraryOpen:false,expandedLegs:null,photoOpen:false,cameraResult:null,cameraError:null,cameraKey:null,feedbackKey:null};
let photoSelection=0, itineraryRoute=null;
const mapView = {}, panelView = {}, diagramView = {}, placeSearch = { field: null, results: [], status: 'idle' };
let facilityPreview=null, pendingFacilityDestination=null;
let facilityGPS=store.get().gps;
const facilities = createFacilitySearch(input=>providers.facilities.search(input),()=>{if(config && !facilityPreview && store.get().tab==='facilities') render();});
let draft = { mapQuery: '', origin: '', destination: '' };
let routeEditor = null;
let composingInput = null, deferredRender = false;
function invalidateRoute() {
  guidanceView.routeChoices=null;
  if (routeEditor) return;
  if (store.get().recovery) { rerouteController?.abort(); store.update({recovery:null, offRoute:false}); }
  if (store.get().route) store.update({ route: null, routePreview:false, stepIndex: 0, boarded: false, direction: null, recoveryRequired: false, offRoute: false });
}
const errorKey = code => ({ PLACE_NOT_SELECTED:'errorPlaceNotSelected', NO_ROUTE:'errorNoRoute',
  COMPLIANCE_PENDING:'errorCompliance', PROVIDER_AUTH_FAILED:'errorProviderAuth', QUOTA_EXCEEDED:'errorQuota', SERVICE_NOT_CONFIGURED: 'errorConfig', UPSTREAM_UNAVAILABLE: 'errorNetwork', NETWORK_ERROR: 'errorNetwork', INVALID_IMAGE: 'errorImage', BODY_TOO_LARGE: 'errorImage', DEMO_ROUTE_ONLY: 'errorDemo' }[code] || 'errorGeneric');
function render() {
  if (composingInput?.isConnected) { deferredRender = true; return; }
  deferredRender = false;
  const key=photoJourneyKey(store.get());
  if(guidanceView.cameraKey!==key) { photo=null; guidanceView.cameraResult=null; guidanceView.cameraError=null; guidanceView.cameraKey=key; photoSelection++; }
  const focused = document.activeElement?.id;
  const selection = ['origin','destination','place-query'].includes(focused) ? document.activeElement.selectionStart : null;
  const itinerary=root.querySelector('.journey-itinerary'), photoPanel=root.querySelector('#photo-verification');
  if(itineraryRoute!==store.get().route) { guidanceView.itineraryOpen=false; guidanceView.expandedLegs=null; guidanceView.feedbackKey=null; itineraryRoute=store.get().route; }
  else if(itinerary) { guidanceView.itineraryOpen=true; guidanceView.expandedLegs=Object.fromEntries([...itinerary.querySelectorAll('[data-route-leg]')].map(leg=>[leg.dataset.routeLeg,leg.open])); }
  if(photoPanel) guidanceView.photoOpen=photoPanel.open;
  const menuOpen = root.querySelector('#main-menu')?.open;
  mapCleanup(); welcomeCleanup(); sheetCleanup(); swipeCleanup(); miniRouteCleanup();
  const active = store.get();
  const state = routeEditor ? { ...active, route:null, routePreview:false, journeyComplete:false, offRoute:false, deviationDialog:false } : active;
  document.documentElement.lang = state.language === 'zh' ? 'zh-Hans' : state.language;
  document.body.classList.toggle('welcome-mode', showWelcome);
  if (showWelcome) {
    root.innerHTML = `<div class="phone-shell">${renderWelcome()}</div>`;
    welcomeCleanup = mountWelcome(root);
    return;
  }
  const preview=state.tab==='facilities' && facilityPreview;
  root.innerHTML = `<div class="phone-shell">${state.tab === 'journey' ? '' : '<div class="secondary-screen">'}${preview ? renderFacilityPreview(state,preview) : renderApp(state, config, draft, photo, { editingRoute:Boolean(routeEditor), search: placeSearch, facilities:facilities.state, ...guidanceView })}${state.gpsConsent ? gpsConsentDialog(state.language) : deviationDialog(state)}${state.tab === 'journey' ? '' : '</div>'}</div>`;
  const dialog=root.querySelector('#deviation-dialog');
  if(dialog) {dialog.showModal();dialog.addEventListener('cancel',e=>{e.preventDefault();closeDeviation();});}
  const consent=root.querySelector('#gps-consent');
  if (consent) {
    consent.showModal();
    consent.addEventListener('cancel',event=>{event.preventDefault();store.update({gpsConsent:false});});
  }
  miniRouteCleanup=mountRouteDiagram(root,store.get(),diagramView);
  swipeCleanup=mountSectorSwipe(root.querySelector('.sector-card'),performSector);
  sheetCleanup = mountSheet(root.querySelector('.map-screen'),panelView);
  const display=preview ? {...state,route:preview.route,routePreview:Boolean(preview.route),stepIndex:0,stopIndex:0,
    previewRoutes:undefined,location:null,timelineFocusIndex:null,journeyComplete:false} : mapDisplayState(state,guidanceView.routeChoices);
  mapCleanup = mountMap(root.querySelector('#route-map'),display,config,preview ? preview.mapView : mapView,
    preview ? preview.place : draft.destinationPlace);
  const target = focused && document.getElementById(focused);
  if (target) { target.focus({ preventScroll: true }); if (typeof selection === 'number' && target.setSelectionRange) target.setSelectionRange(selection, selection); }

  if (menuOpen && root.querySelector('#main-menu')) root.querySelector('#main-menu').open = true;
}
function chooseLanguage(language, enter = false) {
  if (!['ko','ja','en','zh'].includes(language)) return;
  try { rememberLanguage(localStorage, language); } catch { /* Keep usable without storage. */ }
  if (enter) showWelcome = false;
  clearTimeout(fieldTimer);placeOperation++; placeSearch.status='idle'; placeSearch.results=[];
  store.update({ language, ...(enter ? { tab: 'journey' } : {}) });
  const menu = root.querySelector('#main-menu'); if (menu) menu.open = false;
  if (enter) { history.replaceState({screen:'journey'},'',location.pathname+location.search); window.scrollTo(0,0); }
}
function acceptPosition(position) {
  const state = store.get();
  if(state.gpsConsent || (state.journeyComplete && !routeEditor)) return;
  const age = Date.now() - position.timestamp;
  if (!validPoint(position.coordinates) || !Number.isFinite(age) || age < 0 || age > 10000
    || !Number.isFinite(position.accuracy) || position.accuracy < 0) return;
  if (originFromGPS && position.source === 'GPS' && position.accuracy<=80) {
    draft.originPlace=gpsOrigin(position);
    draft.origin=draft.originPlace.name.ko;
    originFromGPS=false;invalidateRoute();
    const origin = root.querySelector('#origin');
    if (origin) origin.value = draft.originPlace.name[state.language];
  }
  if(routeEditor || !state.route || state.routePreview || store.get().route!==state.route) {
    store.update({gps:{status:position.accuracy<=80?'tracking':'uncertain',position}});
    if (state.recovery && state.error === 'errorNoPosition' && freshFix(store.get().gps)) recoverRoute();
    return;
  }
  deviation=trackJourney(deviation,position,state.route);
  const offRoute=deviation.phase==='OFF_ROUTE';
  const status=deviation.uncertain && (position.accuracy>30 || Date.now()-position.timestamp>10000)?'uncertain':'tracking';
  const focus=state.tab==='journey'?surfaceFocus.observe({...state,offRoute},position):null;
  const shouldOpen=offRoute && !deviation.uncertain && alertArmed && !state.deviationDialog && !state.busy && !state.journeyComplete;
  if (deviation.phase === 'ON_ROUTE' && !deviation.uncertain) alertArmed = true;
  if (shouldOpen) alertArmed = false;
  store.update({gps:{status,position},deviation,offRoute,deviationDialog:offRoute && (shouldOpen || state.deviationDialog),
    ...(focus!==null?{timelineFocusIndex:focus}:{})});
}
function closeDeviation() {
  store.update({deviationDialog:false});
}
const gps=createGPS(acceptPosition,status=>{
  if (['denied','idle'].includes(status) || (status === 'unavailable' && !gps.active)) originFromGPS=false;
  const idle=status==='idle';
  const clearDeviation=idle && !routeEditor;
  if(clearDeviation) resetTracking();
  store.update({gps:{status,position:idle?null:store.get().gps.position},...(clearDeviation?{offRoute:false,deviation:null,deviationDialog:false}:{})});
}, (heading) => {
  mapView.heading = heading;
  if(facilityPreview) facilityPreview.mapView.heading=heading;
  mapCleanup.updateHeading?.();
});
function askForGuidanceGPS() {
  gps.stop();
  store.update({gpsConsent:true, gps:{status:'idle',position:null}, deviationDialog:false});
}
async function busy(action) {
  if (store.get().busy) return;
  const id = ++operation;
  store.update({ busy: true, error: null });
  try { await action(); } catch (error) {
    if (id === operation) {
      const screen=root.querySelector('.phone-shell');
      if (store.get().tab==='journey' && (routeEditor || !store.get().route) && screen) panelView.sheetHeight=sheetBounds(screen.clientHeight).max;
      store.update({ error: errorKey(error.code || error.message) });
    }
  }
  finally { if (id === operation) store.update({ busy: false }); }
}
async function recoverRoute() {
  const state = store.get();
  if (state.busy || (!state.route && !state.recovery)) return;
  let context = state.recovery || {
    previousRouteId: state.route.id,
    destination: state.destinationRequest,
  };
  if (!state.recovery) {
    guidanceView.routeChoices = null;
    originFromGPS = false;
    surfaceFocus.reset();
    if (history.state?.screen !== 'journey') history.replaceState({screen:'journey'}, '', location.pathname + location.search);
    // Drop the old itinerary and its overlays before waiting for the provider.
    store.beginRecovery(context.previousRouteId, context.destination);
    context = store.get().recovery;
  }
  if (!freshFix(state.gps, 20000)) {
    store.update({error:'errorNoPosition'});
    gps.start();
    return;
  }

  const {coordinates} = state.gps.position;
  draft.originPlace = gpsOrigin(state.gps.position);
  draft.origin = draft.originPlace.name[state.language];
  const input = {...context.destination, language:state.language, origin:draft.origin,
    originCoordinates:coordinates, originSource:'gps', previousRouteId:context.previousRouteId,
    eventId:globalThis.crypto.randomUUID?.() || String(Date.now())};

  await busy(async () => {
    const controller = new AbortController();
    rerouteController = controller;
    try {
      const result = await providers.routes.find(input, controller.signal);
      if (controller.signal.aborted || store.get().recovery !== context) return;
      const {alternatives, ...recommended} = result;
      photo=null; resetTracking(); surfaceFocus.reset();
      guidanceView.itineraryOpen=false; guidanceView.expandedLegs=null; guidanceView.photoOpen=false;
      panelView.sheetHeight=guidanceSheetBounds(root.querySelector('.phone-shell').clientHeight).base;
      store.setRoute(recommended, context.destination, [recommended]);
      const latest = store.get().gps;
      if (freshFix(latest)) acceptPosition(latest.position);
    } finally {
      if (rerouteController === controller) rerouteController = null;
    }
  });
}
async function findRoute(walkingPreview) {
  const state = store.get();
  if (state.recovery) return recoverRoute();
  const editor = routeEditor;
  originFromGPS=false;
  resetPlaceSearch();
  await busy(async () => {
    if(config.mode==='service' && (!draft.originPlace || !draft.destinationPlace)) throw new Error('PLACE_NOT_SELECTED');
    const useOriginCoordinates=config.mode!=='demo' || draft.originPlace?.id==='current'
      || (editor && draft.originPlace?.id!==config.defaultJourney?.origin?.id);
    const routeInput={origin:draft.origin, destination:draft.destination, language:state.language,
      ...(draft.originPlace && useOriginCoordinates?{originCoordinates:draft.originPlace.coordinates,originSource:draft.originPlace.source}:{}),
      ...(draft.destinationPlace?{destinationCoordinates:draft.destinationPlace.coordinates,destinationSource:draft.destinationPlace.source}:{})};
    const walk=walkingPreview===undefined && draft.destinationPlace?.helpFacility
      ? await fetchFacilityWalk(draft.originPlace,draft.destinationPlace,editor?.controller.signal) : walkingPreview;
    const route=walk || await providers.routes.find(routeInput,editor?.controller.signal);
    if (editor !== routeEditor) return;
    const {destination, destinationCoordinates, destinationSource}=routeInput;
    guidanceView.routeChoices={options:[route,...(route.alternatives || [])],destinationRequest:{destination,destinationCoordinates,destinationSource}};
    panelView.sheetHeight=sheetBounds(root.querySelector('.phone-shell').clientHeight).max;
  });
}
function gpsOrigin(position) {
  const name=Object.fromEntries(['ko','en','ja','zh'].map(lang=>[lang,t(lang,'currentLocation')]));
  return {id:'current',name,coordinates:position.coordinates,source:'gps'};
}
function openRouteEditor() {
  const state=store.get();
  if (!state.route || state.busy || routeEditor) return;
  const menu=root.querySelector('#main-menu');
  if (menu) menu.open=false;
  routeEditor={previousDraft:draft,sheetHeight:panelView.sheetHeight,previousError:state.error,controller:new AbortController()};
  const fix=state.gps.position;
  const {current,currentSource}=guidanceLocations(state);
  let originPlace;
  if (freshFix(state.gps) && fix.source==='GPS' && fix.accuracy<=80) originPlace=gpsOrigin(fix);
  else if (currentSource==='sign' || (!state.offRoute && !state.recoveryRequired && state.direction?.status!=='wrong')) originPlace=current;
  draft={mapQuery:'',origin:localized(originPlace?.name,'ko'),originPlace,
    destination:state.destinationRequest?.destination || draft.destination,destinationPlace:draft.destinationPlace};
  resetPlaceSearch();
  originFromGPS=false;
  guidanceView.routeChoices=null;
  panelView.sheetHeight=sheetBounds(root.querySelector('.phone-shell').clientHeight).base;
  if (history.state?.screen==='journey') history.pushState({screen:'edit-route'},'','#edit-route');
  else history.replaceState({screen:'edit-route'},'','#edit-route');
  store.update({tab:'journey',error:null});
}
function cancelRouteEdit() {
  if (!routeEditor) return;
  const {controller,previousDraft,sheetHeight,previousError}=routeEditor;
  controller.abort();
  operation++;
  composingInput=null;
  resetPlaceSearch();
  originFromGPS=false;
  guidanceView.routeChoices=null;
  draft=previousDraft;
  panelView.sheetHeight=sheetHeight;
  routeEditor=null;
  store.update({busy:false,error:previousError});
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
function performSector() {
  const state=store.get();
  if(state.busy || performance.now()<sectorLockUntil) return;
  const action=sectorAction(state).action;
  if(action==='recover') return tab('help');
  if(action==='review' && state.offRoute && !state.boarded) return store.update({deviationDialog:true});
  if(action==='review') return tab(state.route.steps[state.stepIndex].kind==='ride'?'scan':'help');
  if(action==='safe-alight') { gps.stop();surfaceFocus.reset();store.alight();return; }
  if(action==='restart') {
    gps.stop();surfaceFocus.reset();guidanceView.feedbackKey=null;
    panelView.sheetHeight=sheetBounds(root.querySelector('.phone-shell').clientHeight).base;
    store.update({route:null,routePreview:false,stepIndex:0,stopIndex:0,boarded:false,direction:null,location:null,locationEvidence:null,journeyComplete:false,undoSector:null,timelineFocusIndex:null,recoveryRequired:false,offRoute:false});return;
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
  let verdict;
  await busy(async()=>{
    guidanceView.cameraError=null;
    guidanceView.cameraResult=null;
    try {
      const result=await providers.camera.check({image,context});
      if(photoJourneyKey(store.get())!==key || photo!==image) return;
      if (!transferRide(state)) {
        const mapped=photoDirection(store.get(),result);
        store.recordDirection(mapped.direction,mapped.current);
        photo=image;
      }
      guidanceView.cameraKey=photoJourneyKey(store.get());
      verdict={...result,language:context.lang};
      guidanceView.cameraResult=verdict;
    } catch(error) {
      if(photoJourneyKey(store.get())===key && photo===image) guidanceView.cameraError=error.code==='SERVICE_NOT_CONFIGURED'?'unavailable':error.code==='INVALID_IMAGE' || error.code==='BODY_TOO_LARGE'?'invalid':'failed';
    }
  });
  if (verdict && guidanceView.cameraResult===verdict && store.get().tab==='camera') {
    root.querySelector('.camera-screen')?.scrollTo(0,0);
    root.querySelector('#camera-verdict')?.focus({preventScroll:true});
  }
}
function tab(value) {
  const menu=root.querySelector('#main-menu');if(menu)menu.open=false;
  if(value==='journey') {
    if(['help','scan','facilities','camera','itinerary','route-diagram'].includes(history.state?.screen)) { history.back(); return; }
  } else {
    const next={screen:value}, hash=value==='help'?'#question':value==='facilities'?'#facilities':value==='camera'?'#camera':value==='itinerary'?'#itinerary':value==='route-diagram'?'#route-diagram':'#direction';
    if(['help','scan','facilities','camera','itinerary','route-diagram'].includes(history.state?.screen)) history.replaceState(next,'',hash);
    else history.pushState(next,'',hash);
  }
  store.update({tab:value,error:null});
}
window.addEventListener('popstate',()=> {
  if (pendingFacilityDestination) {
    const destination=pendingFacilityDestination;
    pendingFacilityDestination=null;
    setFacilityDestination(destination);
    return;
  }
  if(facilityPreview) {
    const preview=facilityPreview;
    facilityPreview=null;
    preview.controller.abort();
    if(history.state?.screen==='facilities') {
      if(preview.confirmed) {
        pendingFacilityDestination=preview;
        history.back();
      }
      else { render(); refreshFacilityLocation(); }
      return;
    }
  }
  if(history.state?.screen==='facility-preview') {
    const facility=facilities.state.items.find(item=>item.id===history.state.facilityId);
    if(facility && store.get().tab==='facilities') { openFacilityPreview(facility,false); return; }
    history.replaceState({screen:'facilities'},'','#facilities');
  }
  if (routeEditor && history.state?.screen==='edit-route') {
    store.update({tab:'journey',error:null});
    return;
  }
  if (routeEditor && history.state?.screen==='journey') { cancelRouteEdit(); return; }
  if (history.state?.screen==='edit-route') {
    if (store.get().route && !store.get().busy) { openRouteEditor(); return; }
    history.replaceState({screen:'journey'},'',location.pathname+location.search);
  }
  store.update({tab:['help','scan','facilities','camera','itinerary','route-diagram'].includes(history.state?.screen)?history.state.screen:'journey',error:null});

});
let facilityExpiry;
function currentFacilityContext() {
  return facilitySearchContext(facilityGPS,mapView.facilityViewport);
}
function loadFacilities(category=facilities.state.category) {
  return facilities.load(currentFacilityContext(),category,store.get().language);
}
function refreshFacilityLocation(force=false) {
  clearTimeout(facilityExpiry);
  const context=currentFacilityContext();
  if(context?.scope==='gps') {
    const expires=facilityGPS.position.timestamp+facilityFixAge+1-Date.now();
    facilityExpiry=setTimeout(()=>{if(store.get().tab==='facilities') refreshFacilityLocation();},Math.max(1,expires));
  }
  if(force || context?.key!==facilities.state.context?.key) loadFacilities();
}
function facilityOrigin(state) {
  if(currentFacilityContext()?.scope==='gps') return gpsOrigin(facilityGPS.position);
  if(routeEditor || !state.route) return draft.originPlace;
  const {current,currentSource}=guidanceLocations(state);
  if(currentSource==='sign' || (!state.offRoute && !state.recoveryRequired && state.direction?.status!=='wrong')) return current;
}
async function fetchFacilityWalk(origin,place,signal) {
  if(!origin || !validPoint(origin.coordinates)) return null;
  try {
    const {route}=await request('/api/facilities/walk',{origin:localized(origin.name,'ko'),originSource:origin.source,
      originCoordinates:origin.coordinates,destination:place.name.ko,destinationCoordinates:place.coordinates},signal);
    return route;
  } catch(error) { if(signal?.aborted) throw error; return null; }
}
function openFacilityPreview(facility,push=true) {
  if(!facility || facilityPreview || store.get().busy) return;
  const origin=facilityOrigin(store.get());
  const place={id:facility.id,coordinates:facility.coordinates,helpFacility:true,source:facilities.state.source==='osm'?'osm':undefined,
    name:Object.fromEntries(['ko','en','ja','zh'].map(lang=>[lang,facility.name]))};
  const preview={facility,origin,place,route:null,loading:Boolean(origin),mapView:{heading:mapView.heading},controller:new AbortController()};
  if(push) history.pushState({screen:'facility-preview',facilityId:facility.id},'','#facility-preview');
  facilityPreview=preview;
  clearTimeout(facilityExpiry);
  if(origin) loadFacilityWalk(preview,origin);
  else render();
}
async function loadFacilityWalk(preview,origin) {
  preview.origin=origin;
  preview.loading=true;
  render();
  try { preview.route=await fetchFacilityWalk(origin,preview.place,preview.controller.signal); }
  catch(error) { if(!preview.controller.signal.aborted) throw error; }
  if(facilityPreview!==preview) return;
  preview.loading=false;
  render();
}
function setFacilityDestination(preview) {
  const state=store.get();
  if(state.busy) {render();return;}
  if (!preview.route && state.route && !routeEditor) openRouteEditor();
  if (preview.route) {
    routeEditor?.controller.abort();
    routeEditor=null;
    history.replaceState({screen:'journey'},'',location.pathname+location.search);
  }
  originFromGPS=false;
  resetPlaceSearch();
  guidanceView.routeChoices=null;
  draft.originPlace=preview.origin;
  draft.origin=localized(preview.origin?.name,'ko');
  draft.destinationPlace=preview.place;
  draft.destination=preview.facility.name;
  if(preview.route) {
    resetTracking();surfaceFocus.reset();photo=null;
    panelView.sheetHeight=guidanceSheetBounds(root.querySelector('.phone-shell').clientHeight).base;
    store.setRoute(preview.route,{destination:draft.destination,destinationCoordinates:preview.place.coordinates,
      destinationSource:preview.place.source},[preview.route]);
    store.update({tab:'journey',error:null});
    if(freshFix(state.gps)) acceptPosition(state.gps.position);
    else if (!gps.active) askForGuidanceGPS();
    return;
  }
  invalidateRoute();
  surfaceFocus.reset();
  store.update({tab:'journey',error:null});
  if(preview.origin) findRoute(preview.loading ? undefined : null);
  else root.querySelector('#origin')?.focus();
}
// Keep the native input and its IME composition alive while suggestions change.
function updatePlaceResults() {
  const screen = root.querySelector('.map-screen');
  if (!screen) return;
  screen.querySelector('.place-results')?.remove();
  const field = placeSearch.field;
  const anchor = field ? screen.querySelector('#' + field)?.closest('.route-field') : screen.querySelector('#place-search-form')?.closest('.map-topbar');
  if (anchor && placeSearch.status !== 'idle') {
    anchor.insertAdjacentHTML('afterend', renderPlaceResults(store.get().language,config,placeSearch));
  }
  const button = screen.querySelector('#place-search-form button');
  const loading = !field && placeSearch.status === 'loading';
  if (button && button.disabled !== loading) {
    button.disabled = loading;
    button.innerHTML = loading ? '<span class="spinner"></span>' : icon('search',22);
  }
  sheetCleanup.fitPlanner?.();
}
function resetPlaceSearch(field = null) {
  clearTimeout(fieldTimer);
  placeOperation++;
  Object.assign(placeSearch,{field,status:'idle',results:[]});
}
async function searchPlaces() {
  const query = draft[placeSearch.field || 'mapQuery'].trim();
  if (!query) return;
  const id = ++placeOperation, language = store.get().language;
  Object.assign(placeSearch,{status:'loading',results:[]}); updatePlaceResults();
  try {
    const groups = new Map();
    const collect = (key, promise) => promise.then(rows => {
      groups.set(key, rows);
      if (id !== placeOperation) return;
      const results = mergePlaceSuggestions(query, groups);
      if (results.length) {
        Object.assign(placeSearch, {status:'done', results});
        updatePlaceResults();
      }
    });
    const local = collect('local',providers.places.search(query,language,config.mode==='service'?'local':undefined));
    const online = config.mode==='service' && config.onlinePlaces ? collect('online',providers.places.search(query,language,'online')) : null;
    const google = config.mode==='service' && config.maps ? collect('google',
      suggestPlaces(query,language,placeSession,()=>placesLibrary(config.maps.key,language))
        .then(items=>items.map(item=>({...item,id:item.placeId,name:{ko:item.mainText},address:item.secondaryText || '',source:'google'})))) : null;
    placeSearch.independent = Promise.allSettled([local,online].filter(Boolean)).then(()=>[...(groups.get('local') || []),...(groups.get('online') || [])]);
    const outcomes = await Promise.allSettled([local,online,google].filter(Boolean));
    if (id !== placeOperation || placeSearch.results.length) return;
    const failure = outcomes.find(result => result.status === 'rejected');
    if (failure) throw failure.reason;
    placeSearch.status = 'done';
    updatePlaceResults();
  } catch (error) {
    if (id !== placeOperation) return;
    Object.assign(placeSearch,{status:'error',results:[],error:errorKey(error.code || error.message)}); updatePlaceResults();
  }
}
root.addEventListener('submit', event => {
  if (composingInput && event.target === composingInput.form) { event.preventDefault(); return; }
  if (event.target.id === 'route-form') { event.preventDefault(); findRoute(); }
  if (event.target.id === 'place-search-form') { event.preventDefault(); resetPlaceSearch(); searchPlaces(); }
  if (event.target.id === 'bus-stop-form') { event.preventDefault(); const result=verifyBusStop(store.get(),new FormData(event.target).get('stopId')); store.recordDirection(result,result.status==='correct'?store.get().route.steps[store.get().stepIndex].from:null); }
});
const searchInputs = ['place-query','origin','destination'];
function editPlace(input) {
  if (!searchInputs.includes(input.id)) return;
  const field = input.id === 'place-query' ? null : input.id;
  const key = field || 'mapQuery';
  if (placeSearch.field === field && draft[key] === input.value && !draft[key+'Place']) return;
  draft[key] = input.value;
  if (field) {
    if (field==='origin') originFromGPS=false;
    delete draft[field+'Place'];
    invalidateRoute();
  }
  resetPlaceSearch(field);
  updatePlaceResults();
  if (input.value.trim().length >= 2) fieldTimer = setTimeout(searchPlaces, field ? 400 : 350);
}
root.addEventListener('focusin', ({target}) => {
  if (!searchInputs.includes(target.id)) return;
  const field = target.id === 'place-query' ? null : target.id;
  if (field !== placeSearch.field) { resetPlaceSearch(field); updatePlaceResults(); }
});
root.addEventListener('compositionstart', ({target}) => {
  if (searchInputs.includes(target.id)) composingInput = target;
});
root.addEventListener('input', ({target}) => editPlace(target));
root.addEventListener('compositionend', ({target}) => {
  if (target !== composingInput) return;
  composingInput = null;
  editPlace(target);
  if (deferredRender) queueMicrotask(render);
});
root.addEventListener('change', async event => {
  if(event.target.matches('[data-route-choice]')) {
    if(store.get().busy)return;
    const state=store.get(),route=state.routeOptions?.[Number(event.target.value)];
    if(route && route!==state.route) {resetTracking();photo=null;store.setRoute(route,state.destinationRequest,state.routeOptions,state.routePreview);if(freshFix(state.gps))acceptPosition(state.gps.position);}
    return;
  }
  if (['photo','photo-gallery'].includes(event.target.id)) {
    const file = event.target.files[0];
    if (!file || store.get().busy) return;
    const selected=++photoSelection, key=photoJourneyKey(store.get());
    guidanceView.cameraResult=null; guidanceView.cameraError=null;
    photo=null;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {guidanceView.cameraError='invalid';render();return;}
    try {
      const image=await prepareSignPhoto(file);
      if(selected!==photoSelection || key!==photoJourneyKey(store.get())) return;
      photo=image;
      store.update(transferRide(store.get()) ? {error:null} : {direction:null,error:null});
    } catch {
      if(selected===photoSelection && key===photoJourneyKey(store.get())) {guidanceView.cameraError='invalid'; render();}
    }
  }
});
root.addEventListener('click', async event => {
  const facilityChoice=event.target.closest('[data-facility-category], [data-facility-preview]');
  if(facilityChoice && !store.get().busy) {
    if(facilityChoice.dataset.facilityCategory) loadFacilities(facilityChoice.dataset.facilityCategory);
    else openFacilityPreview(facilities.state.items[Number(facilityChoice.dataset.facilityPreview)]);
    return;
  }
  const targetChoice=event.target.closest('[data-help-target], [data-adjacent], [data-boarded]');
  if(targetChoice && !store.get().busy) {
    if(targetChoice.dataset.helpTarget) store.update({helpTarget:targetChoice.dataset.helpTarget});
    else if(targetChoice.dataset.adjacent) store.recordDirection(chooseAdjacent(store.get(),targetChoice.dataset.adjacent));
    else {
      if (store.get().tab==='camera') {
        guidanceView.cameraKey=photoJourneyKey({...store.get(),boarded:targetChoice.dataset.boarded==='true'});
        guidanceView.cameraResult=null; guidanceView.cameraError=null;
      }
      store.update({boarded:targetChoice.dataset.boarded==='true',direction:store.get().direction?.status==='wrong'?store.get().direction:null});
    }
    return;
  }
  const option=event.target.closest('[data-route-option]');
  if(option && !store.get().busy) {
    const choices=guidanceView.routeChoices;
    const state=store.get(),route=(choices?.options || state.routeOptions)?.[Number(option.dataset.routeOption)];
    if(route) {
      if (routeEditor) {
        routeEditor=null;
        surfaceFocus.reset();
        sectorLockUntil=0;
        guidanceView.photoOpen=false;
        history.back();
      }
      guidanceView.routeChoices=null;resetTracking();photo=null;
      panelView.sheetHeight=guidanceSheetBounds(root.querySelector('.phone-shell').clientHeight).base;
      store.setRoute(route,choices?.destinationRequest || state.destinationRequest,choices?.options || state.routeOptions);
      askForGuidanceGPS();
    }
    return;
  }
  const placeChoice = event.target.closest('[data-place-index]');
  if (placeChoice && !store.get().busy) {
    let place=placeSearch.results[Number(placeChoice.dataset.placeIndex)];
    if (!place) return;
    const field=placeChoice.dataset.field || placeSearch.field || 'destination';
    if(place.resolve){
      const version=++placeOperation;
      try {const resolved=await place.resolve();if(version!==placeOperation)return;
        const endpoint=config.googleCoordinatesToOdsay ? null : independentEndpoint(place,resolved,await placeSearch.independent || []);
        if(version!==placeOperation)return;
        place=endpoint || {...place,name:{ko:resolved.name},coordinates:resolved.coordinates,address:resolved.address || place.address};
        placeSession=createPlaceSession();
      }catch{if(version===placeOperation){Object.assign(placeSearch,{status:'error',error:'errorPlaces'});updatePlaceResults();}return;}
    }
    if (field==='origin') originFromGPS=false;
    draft[field]=localized(place.name,'ko');draft[field+'Place']=place;placeSearch.field=null;
    placeSearch.status='idle'; placeSearch.results=[]; placeOperation++;
    panelView.sheetHeight=sheetBounds(root.querySelector('.phone-shell').clientHeight).base;
    invalidateRoute(); render(); return;
  }
  const choice = event.target.closest('[data-welcome-language], [data-language]');
  if (choice) return chooseLanguage(choice.dataset.welcomeLanguage || choice.dataset.language, Boolean(choice.dataset.welcomeLanguage));
  const target = event.target.closest('[data-action], [data-tab]');
  if (!target || target.disabled) return;
  if (target.dataset.tab) return tab(target.dataset.tab);
  const state = store.get();
  if (state.busy && !['back-guidance','dismiss','cancel-route-edit'].includes(target.dataset.action)) return;
  switch (target.dataset.action) {
    case 'start-selected-route': store.update({routePreview:false});askForGuidanceGPS();break;
    case 'edit-preview': invalidateRoute();store.update({routePreview:false});break;
    case 'complete-sector': performSector(); break;
    case 'undo-sector': if(store.undoSector()) {sectorLockUntil=0;surfaceFocus.reset();guidanceView.feedbackKey='undone';render();} break;
    case 'focus-current': store.update({timelineFocusIndex:null}); break;
    case 'camera-analyze': analyzeCamera(); break;
    case 'transfer-camera':
      tab('camera');
      root.querySelector('#photo')?.click();
      break;
    case 'facility-confirm':
    case 'facility-list':
      if(facilityPreview && !facilityPreview.leaving) {
        facilityPreview.leaving=true;
        facilityPreview.confirmed=target.dataset.action==='facility-confirm';
        history.back();
      }
      break;
    case 'facilities-retry': loadFacilities(); break;
    case 'back-guidance': tab('journey'); break;
    case 'next-stop': photo=null; store.progressRide(); break;
    case 'not-listed': store.recordDirection({status:'uncertain',reason:'not-listed',method:'adjacent',observation:{text:'',nextStops:[],context:'unknown',confidence:0}}); break;
    case 'edit-route': openRouteEditor();break;
    case 'cancel-route-edit': if (routeEditor) history.back();break;
    case 'edit-route-choices': guidanceView.routeChoices=null;panelView.sheetHeight=sheetBounds(root.querySelector('.phone-shell').clientHeight).base;render();break;
    case 'close-results': resetPlaceSearch(placeSearch.field); updatePlaceResults(); break;
    case 'expand-sheet': panelView.sheetHeight=(state.route && !routeEditor?guidanceSheetBounds:sheetBounds)(root.querySelector('.phone-shell').clientHeight).base; render(); break;
    case 'swap-places': {
      originFromGPS=false;
      [draft.origin,draft.destination]=[draft.destination,draft.origin];
      [draft.originPlace,draft.destinationPlace]=[draft.destinationPlace,draft.originPlace]; invalidateRoute(); render(); break;
    }
    case 'origin-gps': originFromGPS=true;mapView.followLocation=true;mapView.cameraPaused=false;mapCleanup.recenter?.();if(freshFix(state.gps))acceptPosition(state.gps.position);else gps.start();break;
    case 'photo-credits': root.querySelector('#photo-credits').showModal(); break;
    case 'close-credits': root.querySelector('#photo-credits').close(); break;
    case 'journey': case 'scan': case 'help': case 'facilities': case 'camera': case 'itinerary': case 'route-diagram': tab(target.dataset.action); break;
    case 'board': if (!state.recoveryRequired && state.direction?.status!=='wrong') store.update({ boarded: true, direction: null }); break;
    case 'alight': gps.stop(); resetTracking(); photo = null; store.alight(); break;
    case 'advance': gps.stop(); resetTracking(); photo = null; store.advance(); break;
    case 'reset': gps.stop(); resetTracking(); photo = null; store.update({ route: null, routePreview:false, stepIndex: 0, boarded: false, direction: null, location: null, recoveryRequired: false, offRoute: false, gps: { status: 'idle', position: null } }); break;
    case 'allow-guidance-gps': store.update({gpsConsent:false});gps.start();break;
    case 'skip-guidance-gps': store.update({gpsConsent:false});break;
    case 'gps-start': mapView.followLocation=true;mapView.cameraPaused=false;mapCleanup.recenter?.();gps.start();break;
    case 'close-deviation': closeDeviation();break;
    case 'gps-stop': mapView.followLocation=false;gps.stop();if (!routeEditor) store.update({offRoute:false});break;
    case 'recover': recoverRoute(); break;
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
      if (target.dataset.action === 'sim-off') acceptPosition({ ...position, timestamp: position.timestamp + 1 });
      break;
    }
  }
});
window.addEventListener('pagehide', () => {clearTimeout(facilityExpiry);clearTimeout(fieldTimer);facilityPreview?.controller.abort();rerouteController?.abort();gps.stop();});
try {
  config = await request('/api/config');
  if (!['demo','service'].includes(config.mode)) throw new Error('Invalid configuration');
  if (config.mode === 'demo') Object.assign(draft, { origin: '명동', destination: '성수', originPlace: config.defaultJourney?.origin, destinationPlace: config.defaultJourney?.destination });
  history.replaceState({screen:'journey'},'',location.pathname+location.search);
  let renderedState=store.get(), renderedEditor=routeEditor;
  store.subscribe(state=>{
    const previous=renderedState;renderedState=state;
    if (previous.gps!==state.gps) facilityGPS=facilityGPSReading(state.gps,facilityGPS);
    if (previous.busy && !state.busy && state.route && state.offRoute && alertArmed && freshFix(state.gps)) {
      queueMicrotask(() => { if (store.get()===state) acceptPosition(state.gps.position); });
    }
    const gpsOnly=renderedEditor===routeEditor && Object.keys(state).every(key=>['gps','deviation'].includes(key) || state[key]===previous[key]);
    renderedEditor=routeEditor;
    // A GPS refresh must not detach the file input while the device camera is open.
    if (gpsOnly && state.tab==='camera' && previous.gps!==state.gps) return;
    if(state.tab==='facilities' && facilityPreview) {
      if(!facilityPreview.origin && currentFacilityContext()?.scope==='gps') loadFacilityWalk(facilityPreview,gpsOrigin(facilityGPS.position));
      else if(gpsOnly) mapCleanup.updateGPS?.(state.gps);
      else render();
      return;
    }
    if(state.tab==='facilities') {
      const entering=previous.tab!=='facilities', changedLanguage=previous.language!==state.language;
      if(entering) render(); // Capture the last map viewport before looking up facilities.
      refreshFacilityLocation(entering || changedLanguage);
      if(entering || (gpsOnly && !changedLanguage)) return;
    } else if(previous.tab==='facilities') clearTimeout(facilityExpiry);
    if(gpsOnly && root.querySelector('#route-map') && !showWelcome) {
      mapCleanup.updateGPS?.(state.gps);
      const message=root.querySelector('.gps-feedback');if(message)message.textContent=t(state.language,state.gps.status);
      let notice=root.querySelector('.map-gps-status');
      if(!notice){notice=document.createElement('p');notice.className='map-gps-status';notice.setAttribute('role','status');root.querySelector('#route-map').append(notice);}
      notice.hidden=!['locating','denied','unavailable','uncertain'].includes(state.gps.status);notice.textContent=t(state.language,state.gps.status);
      return;
    }
    render();
  }); render();
} catch {
  root.replaceChildren();
  const p = document.createElement('p'); p.className = 'boot'; p.textContent = t(store.get().language, 'errorNetwork'); root.append(p);
}
