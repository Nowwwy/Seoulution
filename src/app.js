import { mountRouteDiagram } from './features/mobile/route-diagram.js';
import { createSurfaceFocus, sectorAction } from './shared/sectors.js';
import { mountSectorSwipe, celebrate } from './features/mobile/sector-motion.js';
import { photoContext, photoJourneyKey, photoDirection } from './features/recognition/photo-card.js';
import { createFacilitySearch, facilityContext, facilityRouteInput } from './shared/facilities.js';
import { createStore } from './shared/store.js';
import { createProviders } from './providers/index.js';
import { request } from './providers/http.js';
import { chooseAdjacent, verifyPhoto, confirmedCurrentLocation, verifyBusStop } from './features/recognition/verification.js';
import { guidanceLocations } from './shared/guidance.js';
import { createGPS, assessPosition } from './features/navigation/gps.js';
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
let config, photo = null, mapCleanup = () => {}, welcomeCleanup = () => {}, showWelcome = !savedLanguage, deviations = 0, lastTimestamp = 0, operation = 0;
let miniRouteCleanup=()=>{},swipeCleanup=()=>{},sectorLockUntil=0;
const surfaceFocus=createSurfaceFocus();
let sheetCleanup = () => {}, placeOperation = 0, originFromGPS = false;
const guidanceView={itineraryOpen:false,expandedLegs:null,photoOpen:false,cameraResult:null,cameraError:null,cameraKey:null,feedbackKey:null};
let photoSelection=0, itineraryRoute=null;
const mapView = {}, panelView = {}, diagramView = {}, placeSearch = { query: '', results: [], status: 'idle' };
const facilities = createFacilitySearch(input=>providers.facilities.search(input),()=>{if(config && store.get().tab==='facilities') render();});
const draft = { origin: '', destination: '' };
function invalidateRoute() {
  if (store.get().route) store.update({ route: null, stepIndex: 0, boarded: false, direction: null, recoveryRequired: false, offRoute: false });
}
const errorKey = code => ({ SERVICE_NOT_CONFIGURED: 'errorConfig', UPSTREAM_UNAVAILABLE: 'errorNetwork', NETWORK_ERROR: 'errorNetwork', INVALID_IMAGE: 'errorImage', BODY_TOO_LARGE: 'errorImage', DEMO_ROUTE_ONLY: 'errorDemo' }[code] || 'errorGeneric');
function render() {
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
  const state = store.get();
  document.documentElement.lang = state.language === 'zh' ? 'zh-Hans' : state.language;
  document.body.classList.toggle('welcome-mode', showWelcome);
  if (showWelcome) {
    root.innerHTML = `<div class="phone-shell">${renderWelcome()}</div>`;
    welcomeCleanup = mountWelcome(root);
    return;
  }
  root.innerHTML = `<div class="phone-shell">${state.tab === 'journey' ? '' : '<div class="secondary-screen">'}${renderApp(state, config, draft, photo, { search: placeSearch, facilities:facilities.state, ...guidanceView })}${state.tab === 'journey' ? '' : '</div>'}</div>`;
  miniRouteCleanup=mountRouteDiagram(root,store.get(),diagramView);
  swipeCleanup=mountSectorSwipe(root.querySelector('.sector-card'),performSector);
  sheetCleanup = mountSheet(root.querySelector('.map-screen'),panelView);
  mapCleanup = mountMap(root.querySelector('#route-map'), state, config.mode, mapView, draft.destinationPlace);
  const target = focused && document.getElementById(focused);
  if (target) { target.focus({ preventScroll: true }); if (typeof selection === 'number' && target.setSelectionRange) target.setSelectionRange(selection, selection); }

  if (menuOpen) root.querySelector('#main-menu').open = true;
}
function chooseLanguage(language, enter = false) {
  if (!['ko','ja','en','zh'].includes(language)) return;
  try { rememberLanguage(localStorage, language); } catch { /* Keep usable without storage. */ }
  if (enter) showWelcome = false;
  placeOperation++; placeSearch.status='idle'; placeSearch.results=[];
  store.update({ language, ...(enter ? { tab: 'journey' } : {}) });
  const menu = root.querySelector('#main-menu'); if (menu) menu.open = false;
  if (enter) { history.replaceState({screen:'journey'},'',location.pathname+location.search); window.scrollTo(0,0); }
}
function acceptPosition(position) {
  const state = store.get();
  if(state.journeyComplete) return;
  const geometry = state.route?.steps[state.stepIndex]?.geometry;
  if (originFromGPS && validPoint(position.coordinates) && position.accuracy <= 80 && Date.now()-position.timestamp < 30000) {
    const name = Object.fromEntries(['ko','en','ja','zh'].map(l=>[l,t(l,'currentLocation')]));
    draft.origin = name.ko; draft.originPlace = { id: 'current', name, coordinates: position.coordinates }; originFromGPS = false;
    store.update({ route: null, stepIndex: 0, boarded: false, direction: null, recoveryRequired: false, offRoute: false, gps: { status: 'tracking', position } }); return;
  }
  if (!geometry) { store.update({ gps: { status: position.accuracy<=80?'tracking':'uncertain', position } }); return; }
  const result = assessPosition(position, geometry);
  if (position.timestamp > lastTimestamp) deviations = result === 'off-route' ? deviations + 1 : 0;
  lastTimestamp = Math.max(lastTimestamp, position.timestamp);
  const offRoute=result==='uncertain'?state.offRoute:deviations>=2;
  const focus=state.tab==='journey'?surfaceFocus.observe({...state,offRoute},position):null;
  store.update({ gps: { status: result === 'uncertain' ? 'uncertain' : 'tracking', position }, offRoute, ...(focus!==null?{timelineFocusIndex:focus}:{}) });
}
const gps = createGPS(acceptPosition, status => { deviations = 0; if (['denied','unavailable'].includes(status)) originFromGPS=false; store.update({ gps: { ...store.get().gps, status } }); });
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
async function findRoute(recover = false) {
  const state = store.get();
  const position = state.gps.position;
  if (recover && (!position || state.gps.status !== 'tracking' || Date.now() - position.timestamp > 30000)) return store.update({ error: 'errorNoPosition' });
  await busy(async () => {
    const routeInput = { origin: draft.origin, destination: draft.destination, language: store.get().language, ...(recover ? { originCoordinates: position.coordinates } : draft.originPlace && (config.mode !== 'demo' || draft.originPlace.id === 'current' || draft.originPlace.id.startsWith('demo:')) ? { originCoordinates: draft.originPlace.coordinates } : {}), ...(draft.destinationPlace ? { destinationCoordinates: draft.destinationPlace.coordinates } : {}) };
    const route = await providers.routes.find(routeInput);
    gps.stop(); deviations = 0; lastTimestamp = 0; photo = null;
    guidanceView.itineraryOpen=false; guidanceView.expandedLegs=null; guidanceView.photoOpen=false;
    store.setRoute(route,{destination:routeInput.destination,...(routeInput.destinationCoordinates?{destinationCoordinates:routeInput.destinationCoordinates}:{})});
    mapView.placeId = draft.destinationPlace?.id;
    panelView.sheetHeight = guidanceSheetBounds(root.querySelector('.phone-shell').clientHeight).base;
    history.replaceState({screen:'journey'},'',location.pathname+location.search);
    store.update({ tab: 'journey', gps: { status: 'idle', position: null } });
  });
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
  if(action==='recover') return state.gps.status==='tracking' && state.gps.position && Date.now()-state.gps.position.timestamp<30000?findRoute(true):tab('help');
  if(action==='review' && state.offRoute && !state.boarded) return findRoute(true);
  if(action==='review') return tab(state.route.steps[state.stepIndex].kind==='ride'?'scan':'help');
  if(action==='safe-alight') { gps.stop();surfaceFocus.reset();store.alight();return; }
  if(action==='restart') {
    gps.stop();surfaceFocus.reset();guidanceView.feedbackKey=null;
    panelView.sheetHeight=sheetBounds(root.querySelector('.phone-shell').clientHeight).base;
    store.update({route:null,stepIndex:0,stopIndex:0,boarded:false,direction:null,location:null,locationEvidence:null,journeyComplete:false,undoSector:null,timelineFocusIndex:null,recoveryRequired:false,offRoute:false});return;
  }
  sectorLockUntil=performance.now()+750;
  const kind=store.completeSector();
  if(!kind) return;
  if(kind==='arrival') gps.stop();
  surfaceFocus.reset();deviations=0;lastTimestamp=0;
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
  if(value==='facilities') loadFacilities();
}
window.addEventListener('popstate',()=> { store.update({tab:['help','scan','facilities','camera','itinerary','route-diagram'].includes(history.state?.screen)?history.state.screen:'journey',error:null}); if(store.get().tab==='facilities') loadFacilities(); });
function loadFacilities(category=facilities.state.category) {
  facilities.state.departError=null;
  return facilities.load(facilityContext(store.get()),category,store.get().language);
}
async function departFacility(index) {
  const previous=store.get(), facility=facilities.state.items[index];
  if(previous.busy || !facility || facilityContext(previous)?.key!==facilities.state.context?.key) return;
  const input=facilityRouteInput(previous,facility);
  facilities.state.departError=null;
  store.update({busy:true,error:null});
  try {
    const route=await providers.routes.find(input);
    // A response for an abandoned/replaced journey cannot overwrite a newer journey.
    if(store.get().route!==previous.route) return;
    gps.stop(); deviations=0; lastTimestamp=0; photo=null;
    draft.origin=facility.name;
    draft.originPlace={id:facility.id,name:Object.fromEntries(['ko','en','ja','zh'].map(l=>[l,facility.name])),coordinates:facility.coordinates};
    draft.destination=input.destination;
    // Keep the originally selected destination and its translations; a route's final stop can differ.
    if (!draft.destinationPlace && input.destinationCoordinates) draft.destinationPlace={id:'original-destination',name:Object.fromEntries(['ko','en','ja','zh'].map(l=>[l,input.destination])),coordinates:input.destinationCoordinates};
    guidanceView.itineraryOpen=false; guidanceView.expandedLegs=null; guidanceView.photoOpen=false;
    panelView.sheetHeight=guidanceSheetBounds(root.querySelector('.phone-shell').clientHeight).base;
    store.setRoute(route,previous.destinationRequest);
    mapView.placeId=null;
    history.replaceState({screen:'journey'},'',location.pathname+location.search);
    store.update({tab:'journey',gps:{status:'idle',position:null}});
  } catch { facilities.state.departError=true; }
  finally { store.update({busy:false}); }
}
async function searchPlaces() {
  const query = placeSearch.query.trim();
  if (!query) return;
  const id = ++placeOperation, language = store.get().language;
  Object.assign(placeSearch,{status:'loading',results:[]}); render();
  try {
    const results = await providers.places.search(query,language);
    if (id !== placeOperation) return;
    Object.assign(placeSearch,{status:'done',results}); render();
  } catch (error) {
    if (id !== placeOperation) return;
    Object.assign(placeSearch,{status:'error',results:[],error:errorKey(error.code || error.message)}); render();
  }
}
root.addEventListener('submit', event => {
  if (event.target.id === 'route-form') { event.preventDefault(); findRoute(); }
  if (event.target.id === 'place-search-form') { event.preventDefault(); searchPlaces(); }
  if (event.target.id === 'bus-stop-form') { event.preventDefault(); const result=verifyBusStop(store.get(),new FormData(event.target).get('stopId')); store.recordDirection(result,result.status==='correct'?store.get().route.steps[store.get().stepIndex].from:null); }
});
root.addEventListener('input', event => {
  if (['origin','destination'].includes(event.target.id)) { draft[event.target.id] = event.target.value; delete draft[`${event.target.id}Place`]; invalidateRoute(); }
  if (event.target.id === 'place-query') {
    placeSearch.query=event.target.value; placeOperation++; placeSearch.status='idle'; placeSearch.results=[];
    const results=root.querySelector('.place-results'); if(results) results.hidden=true;
  }
});
root.addEventListener('change', async event => {
  if (['photo','photo-gallery'].includes(event.target.id)) {
    const file = event.target.files[0];
    if (!file || store.get().busy) return;
    guidanceView.cameraResult=null; guidanceView.cameraError=null;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {guidanceView.cameraError='invalid';render();return;}
    const selected=++photoSelection, key=photoJourneyKey(store.get());
    try {
      const image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
      if(selected!==photoSelection || key!==photoJourneyKey(store.get())) return;
      photo=image;
      store.update({ direction: null, error: null });
    } catch {guidanceView.cameraError='invalid'; render();}
  }
});
root.addEventListener('click', event => {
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
    else store.update({boarded:targetChoice.dataset.boarded==='true',direction:store.get().direction?.status==='wrong'?store.get().direction:null});
    return;
  }
  const placeChoice = event.target.closest('[data-place-index]');
  if (placeChoice && !store.get().busy) {
    const place=placeSearch.results[Number(placeChoice.dataset.placeIndex)];
    if (!place) return;
    draft.destination=localized(place.name,'ko'); draft.destinationPlace=place;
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
  if (state.busy && !['back-guidance','dismiss'].includes(target.dataset.action)) return;
  switch (target.dataset.action) {
    case 'complete-sector': performSector(); break;
    case 'undo-sector': if(store.undoSector()) {sectorLockUntil=0;surfaceFocus.reset();guidanceView.feedbackKey='undone';render();} break;
    case 'focus-current': store.update({timelineFocusIndex:null}); break;
    case 'camera-analyze': analyzeCamera(); break;
    case 'facilities-retry': loadFacilities(); break;
    case 'back-guidance': tab('journey'); break;
    case 'next-stop': photo=null; store.progressRide(); break;
    case 'not-listed': store.recordDirection({status:'uncertain',reason:'not-listed',method:'adjacent',observation:{text:'',nextStops:[],context:'unknown',confidence:0}}); break;
    case 'edit-route': gps.stop();surfaceFocus.reset();invalidateRoute();panelView.sheetHeight=sheetBounds(root.querySelector('.phone-shell').clientHeight).base;history.replaceState({screen:'journey'},'',location.pathname+location.search);store.update({tab:'journey',journeyComplete:false,undoSector:null,timelineFocusIndex:null});break;
    case 'close-results': placeOperation++; placeSearch.status='idle'; placeSearch.results=[]; render(); break;
    case 'expand-sheet': panelView.sheetHeight=(state.route?guidanceSheetBounds:sheetBounds)(root.querySelector('.phone-shell').clientHeight).base; render(); break;
    case 'swap-places': {
      [draft.origin,draft.destination]=[draft.destination,draft.origin];
      [draft.originPlace,draft.destinationPlace]=[draft.destinationPlace,draft.originPlace]; invalidateRoute(); render(); break;
    }
    case 'origin-gps': originFromGPS=true; mapView.followLocation=true; gps.start(); break;
    case 'photo-credits': root.querySelector('#photo-credits').showModal(); break;
    case 'close-credits': root.querySelector('#photo-credits').close(); break;
    case 'journey': case 'scan': case 'help': case 'facilities': case 'camera': case 'itinerary': case 'route-diagram': tab(target.dataset.action); break;
    case 'board': if (!state.recoveryRequired && state.direction?.status!=='wrong') store.update({ boarded: true, direction: null }); break;
    case 'alight': gps.stop(); deviations = 0; lastTimestamp = 0; photo = null; store.alight(); break;
    case 'advance': gps.stop(); deviations = 0; lastTimestamp = 0; photo = null; store.advance(); break;
    case 'reset': gps.stop(); deviations = 0; photo = null; store.update({ route: null, stepIndex: 0, boarded: false, direction: null, location: null, recoveryRequired: false, offRoute: false, gps: { status: 'idle', position: null } }); break;
    case 'gps-start': mapView.followLocation=true; gps.start(); break;
    case 'gps-stop': gps.stop(); store.update({ offRoute: false }); break;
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
      const position = { coordinates, accuracy: target.dataset.action === 'sim-weak' ? 500 : 15, timestamp: Date.now() };
      acceptPosition(position);
      if (target.dataset.action === 'sim-off') acceptPosition({ ...position, timestamp: position.timestamp + 1 });
      break;
    }
  }
});
window.addEventListener('pagehide', () => gps.stop());
try {
  config = await request('/api/config');
  if (!['demo','service'].includes(config.mode)) throw new Error('Invalid configuration');
  if (config.mode === 'demo') Object.assign(draft, { origin: '명동', destination: '성수', originPlace: config.defaultJourney?.origin, destinationPlace: config.defaultJourney?.destination });
  history.replaceState({screen:'journey'},'',location.pathname+location.search);
  store.subscribe(render); render();
} catch {
  root.replaceChildren();
  const p = document.createElement('p'); p.className = 'boot'; p.textContent = t(store.get().language, 'errorNetwork'); root.append(p);
}
