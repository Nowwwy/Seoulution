import { createStore } from './shared/store.js';
import { createProviders } from './providers/index.js';
import { request } from './providers/http.js';
import { judgeDirection } from './features/recognition/direction.js';
import { createGPS, measureDeviation, initialDeviation, validFix } from './features/navigation/gps.js';
import { placesLibrary, suggestPlaces, createPlaceSession } from './features/navigation/google.js';
import { mountMap } from './features/navigation/map.js';
import { renderApp } from './features/mobile/views.js';
import { t } from './features/mobile/i18n.js';

let language = 'ko';
try { language = localStorage.getItem('seoulution-language') || navigator.language.slice(0,2); } catch { /* Storage may be disabled. */ }
const store = createStore(language), providers = createProviders(), root = document.querySelector('#app');
let config, photo = null, mapCleanup = () => {}, operation = 0;
// places: 자동완성 목록 상태, selected: 목록에서 고른 Google 장소(세션 메모리에서만 유지)
const draft = { origin: '', destination: '', places: null, selected: { origin: null, destination: null } };
const placeSessions = { origin: createPlaceSession(), destination: createPlaceSession() };
let placeTimer = null;
const rerender = () => store.update({});
const errorKey = code => ({ SERVICE_NOT_CONFIGURED: 'errorConfig', UPSTREAM_UNAVAILABLE: 'errorNetwork', NETWORK_ERROR: 'errorNetwork', INVALID_IMAGE: 'errorImage', BODY_TOO_LARGE: 'errorImage', DEMO_ROUTE_ONLY: 'errorDemo', PLACE_NOT_SELECTED: 'errorPlaceNotSelected', NO_ROUTE: 'errorNoRoute', QUOTA_EXCEEDED: 'errorQuota', PROVIDER_AUTH_FAILED: 'errorProviderAuth', COMPLIANCE_PENDING: 'errorCompliance' }[code] || 'errorGeneric');
function render() {
  const focused = document.activeElement?.id, selection = focused && document.activeElement.selectionStart;
  const openDialog = root.querySelector('#help-dialog')?.open;
  mapCleanup();
  const state = store.get();
  document.documentElement.lang = state.language === 'zh' ? 'zh-Hans' : state.language;
  root.innerHTML = renderApp(state, config, draft, photo);
  mapCleanup = mountMap(root.querySelector('#route-map'), state, config);
  const target = focused && document.getElementById(focused);
  if (target) { target.focus({ preventScroll: true }); if (typeof selection === 'number' && target.setSelectionRange) target.setSelectionRange(selection, selection); }
  if (openDialog) root.querySelector('#help-dialog').showModal();
  const deviationDialog = root.querySelector('#deviation-dialog');
  if (deviationDialog && !deviationDialog.open) deviationDialog.showModal();
}
let eventId = 0;
/** 70m·3회 이탈 판정(gps.js). 확정 순간 eventId당 한 번만 모달과 진동을 띄운다. GPS 갱신마다 외부 API를 부르지 않는다. */
function acceptPosition(position, now = Date.now()) {
  const state = store.get(), step = state.route?.steps[state.stepIndex];
  const gpsState = { status: validFix(position, now) ? 'tracking' : 'uncertain', position };
  if (!step) return store.update({ gps: gpsState });
  const previous = state.deviation || initialDeviation;
  // 지하철 탑승 중에는 GPS로 이탈을 확정하지 않는다(역 순서·표지로 방향 확인). 버스는 형상이 확인된 경우만 판정한다.
  if (step.kind === 'ride' && state.boarded && step.mode !== 'BUS') return store.update({ gps: gpsState, deviation: { ...previous, count: 0, uncertain: true, distance: null, excluded: true } });
  const next = measureDeviation(previous, position, step, now);
  const confirmed = previous.phase !== 'OFF_ROUTE' && next.phase === 'OFF_ROUTE';
  if (confirmed) { eventId += 1; navigator.vibrate?.([200, 100, 200]); }
  store.update({ gps: gpsState, deviation: { ...next, eventId: confirmed ? eventId : previous.eventId }, offRoute: next.phase === 'OFF_ROUTE', deviationDialog: confirmed ? true : next.phase === 'OFF_ROUTE' && state.deviationDialog });
}
const gps = createGPS(acceptPosition, status => {
  const { deviation } = store.get();
  store.update({ gps: { ...store.get().gps, status }, ...(status !== 'tracking' && deviation ? { deviation: { ...deviation, count: 0, uncertain: true } } : {}) });
});
const clearDeviation = () => ({ offRoute: false, deviation: null, deviationDialog: false });
async function busy(action) {
  if (store.get().busy) return;
  const id = ++operation;
  store.update({ busy: true, error: null });
  try { await action(); } catch (error) { if (id === operation) store.update({ error: errorKey(error.code || error.message) }); }
  finally { if (id === operation) store.update({ busy: false }); }
}
async function findRoute(recover = false) {
  const state = store.get();
  const position = state.gps.position;
  if (recover && (!position || state.gps.status !== 'tracking' || Date.now() - position.timestamp > 30000)) return store.update({ error: 'errorNoPosition' });
  const { origin, destination } = draft.selected;
  const usePlaces = config.mode === 'service' && Boolean(config.maps);
  if (usePlaces && !destination || usePlaces && !recover && !origin) return store.update({ error: 'errorPlaceNotSelected' });
  const input = { origin: draft.origin, destination: draft.destination, language: state.language };
  if (destination) Object.assign(input, { destination: destination.name, destinationCoordinates: destination.coordinates, destinationSource: 'google' });
  // 재탐색: 최신 유효 GPS를 출발지로, 목적지·언어는 그대로 유지한다.
  if (recover) Object.assign(input, { originCoordinates: position.coordinates, originSource: 'gps', ...(config.mode === 'service' ? { origin: t(state.language, 'mapCurrent') } : {}) });
  else if (origin) Object.assign(input, { origin: origin.name, originCoordinates: origin.coordinates, originSource: 'google' });
  await busy(async () => {
    const id = operation;
    const route = await providers.routes.find(input);
    if (id !== operation) return; // 늦게 도착한 이전 응답은 무시
    photo = null;
    if (!recover) gps.stop();
    store.setRoute(route); // 성공한 뒤에만 기존 경로를 교체한다
    store.update({ tab: 'journey', ...(recover ? {} : { gps: { status: 'idle', position: null } }) });
  });
}
async function analyze(demoCase) {
  const state = store.get(), step = state.route?.steps[state.stepIndex];
  if (step?.kind !== 'ride' || (!demoCase && !photo)) return;
  await busy(async () => {
    const observation = await providers.signs.read({ ...(config.mode === 'demo' ? { demoCase, step: step.id } : { image: photo }), language: state.language });
    const direction = judgeDirection(observation, state.recoveryRequired ? null : step, state.boarded);
    store.update({ direction });
  });
}
function tab(value) { store.update({ tab: value, error: null }); window.scrollTo({ top: 0, behavior: 'smooth' }); }
root.addEventListener('submit', event => { if (event.target.id === 'route-form') { event.preventDefault(); findRoute(); } });
root.addEventListener('input', event => {
  const field = event.target.id;
  if (!['origin','destination'].includes(field)) return;
  draft[field] = event.target.value;
  if (config.mode !== 'service' || !config.maps) return;
  draft.selected[field] = null;
  clearTimeout(placeTimer);
  const query = event.target.value.trim();
  if (query.length < 2) { if (draft.places) { draft.places = null; rerender(); } return; }
  placeTimer = setTimeout(() => searchPlaces(field, query), 400); // 입력마다 검색하지 않는다(debounce·최소 2글자)
});
async function searchPlaces(field, query) {
  const language = store.get().language;
  draft.places = { field, status: 'loading' }; rerender();
  try {
    const items = await suggestPlaces(query, language, placeSessions[field], () => placesLibrary(config.maps.key, language));
    if (draft[field].trim() !== query) return; // 그사이 입력이 바뀌었으면 버린다
    draft.places = { field, status: items.length ? 'ready' : 'empty', items };
  } catch { draft.places = { field, status: 'error', error: 'errorPlaces' }; }
  rerender();
}
async function selectPlace(field, index) {
  const item = draft.places?.field === field ? draft.places.items?.[index] : null;
  if (!item) return;
  try {
    const place = await item.resolve();
    draft.selected[field] = place; draft[field] = place.name; draft.places = null;
    placeSessions[field] = createPlaceSession(); // 선택으로 자동완성 세션 종료
  } catch { draft.places = { field, status: 'error', error: 'errorPlaces' }; }
  rerender();
}
root.addEventListener('cancel', event => { if (event.target.id === 'deviation-dialog') { event.preventDefault(); store.update({ deviationDialog: false }); } }, true);
root.addEventListener('change', async event => {
  if (event.target.id === 'language') {
    try { localStorage.setItem('seoulution-language', event.target.value); } catch { /* Optional preference persistence only. */ }
    store.update({ language: event.target.value });
  }
  if (event.target.id === 'photo') {
    const file = event.target.files[0];
    if (!file) return;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 4 * 1024 * 1024) return store.update({ error: 'errorImage' });
    try {
      photo = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
      store.update({ direction: null, error: null });
    } catch { store.update({ error: 'errorImage' }); }
  }
});
root.addEventListener('click', event => {
  const place = event.target.closest('[data-place-field]');
  if (place) return selectPlace(place.dataset.placeField, Number(place.dataset.placeIndex));
  const target = event.target.closest('[data-action], [data-tab]');
  if (!target || target.disabled) return;
  if (target.dataset.tab) return tab(target.dataset.tab);
  const state = store.get();
  if (state.busy && !['close-dialog','dismiss','close-deviation'].includes(target.dataset.action)) return;
  switch (target.dataset.action) {
    case 'journey': case 'scan': case 'help': tab(target.dataset.action); break;
    case 'board': if (!state.recoveryRequired) store.update({ boarded: true, direction: null }); break;
    case 'alight': gps.stop(); photo = null; store.alight(); break;
    case 'advance': gps.stop(); photo = null; store.advance(); break;
    case 'reset': gps.stop(); photo = null; store.update({ route: null, stepIndex: 0, boarded: false, direction: null, location: null, recoveryRequired: false, ...clearDeviation(), gps: { status: 'idle', position: null } }); break;
    case 'gps-start': gps.start(); break;
    case 'gps-stop': gps.stop(); store.update(clearDeviation()); break;
    case 'close-deviation': store.update({ deviationDialog: false }); break;
    case 'recover': findRoute(true); break;
    case 'analyze': analyze(); break;
    case 'sample-correct': analyze('correct'); break;
    case 'sample-wrong': analyze('wrong'); break;
    case 'sample-uncertain': analyze('uncertain'); break;
    case 'retry': photo = null; store.update({ direction: null }); break;
    case 'dismiss': store.update({ error: null }); break;
    case 'enlarge': root.querySelector('#help-dialog').showModal(); break;
    case 'close-dialog': root.querySelector('#help-dialog').close(); break;
    case 'sim-on': case 'sim-off': case 'sim-weak': {
      if (config.mode !== 'demo') return;
      // 시연 위치(SIMULATION 표시). 실제 판정과 같은 규칙으로 2초 간격 측정을 넣는다: 이탈 3회, 복귀 2회, 약한 GPS 1회.
      gps.stop();
      const point = state.route.steps[state.stepIndex].from.coordinates;
      const kind = target.dataset.action;
      const coordinates = kind === 'sim-off' ? [point[0] + 0.02, point[1] + 0.02] : point;
      const start = Math.max(Date.now(), (store.get().deviation?.seenAt ?? 0) + 2000);
      for (let i = 0; i < { 'sim-off': 3, 'sim-on': 2, 'sim-weak': 1 }[kind]; i++) {
        const timestamp = start + i * 2000;
        acceptPosition({ coordinates, accuracy: kind === 'sim-weak' ? 500 : 15, timestamp, source: 'SIMULATION' }, timestamp);
      }
      break;
    }
  }
});
window.addEventListener('pagehide', () => gps.stop());
try {
  config = await request('/api/config');
  if (!['demo','service'].includes(config.mode)) throw new Error('Invalid configuration');
  if (config.mode === 'demo') Object.assign(draft, { origin: '명동', destination: '성수' });
  store.subscribe(render); render();
} catch {
  root.replaceChildren();
  const p = document.createElement('p'); p.className = 'boot'; p.textContent = t(store.get().language, 'errorNetwork'); root.append(p);
}
