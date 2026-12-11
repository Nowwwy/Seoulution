import { createStore } from './shared/store.js';
import { createProviders } from './providers/index.js';
import { request } from './providers/http.js';
import { judgeDirection } from './features/recognition/direction.js';
import { createGPS, assessPosition } from './features/navigation/gps.js';
import { mountMap } from './features/navigation/map.js';
import { renderApp } from './features/mobile/views.js';
import { t } from './features/mobile/i18n.js';
import { readLanguage, rememberLanguage } from './features/mobile/preferences.js';
import { renderWelcome, mountWelcome } from './features/mobile/welcome.js';

let savedLanguage = null;
try { savedLanguage = readLanguage(localStorage); } catch { /* Storage may be disabled. */ }
const language = savedLanguage || navigator.language.slice(0,2);
const store = createStore(language), providers = createProviders(), root = document.querySelector('#app');
let config, photo = null, mapCleanup = () => {}, welcomeCleanup = () => {}, showWelcome = !savedLanguage, deviations = 0, lastTimestamp = 0, operation = 0;
const draft = { origin: '', destination: '' };
const errorKey = code => ({ SERVICE_NOT_CONFIGURED: 'errorConfig', UPSTREAM_UNAVAILABLE: 'errorNetwork', NETWORK_ERROR: 'errorNetwork', INVALID_IMAGE: 'errorImage', BODY_TOO_LARGE: 'errorImage', DEMO_ROUTE_ONLY: 'errorDemo' }[code] || 'errorGeneric');
function render() {
  const focused = document.activeElement?.id, selection = focused && document.activeElement.selectionStart;
  const openDialog = root.querySelector('#help-dialog')?.open;
  const menuOpen = root.querySelector('#main-menu')?.open;
  mapCleanup(); welcomeCleanup();
  const state = store.get();
  document.documentElement.lang = state.language === 'zh' ? 'zh-Hans' : state.language;
  document.body.classList.toggle('welcome-mode', showWelcome);
  if (showWelcome) {
    root.innerHTML = renderWelcome();
    welcomeCleanup = mountWelcome(root);
    return;
  }
  root.innerHTML = renderApp(state, config, draft, photo);
  mapCleanup = mountMap(root.querySelector('#route-map'), state, config.mode);
  const target = focused && document.getElementById(focused);
  if (target) { target.focus({ preventScroll: true }); if (typeof selection === 'number' && target.setSelectionRange) target.setSelectionRange(selection, selection); }
  if (openDialog) root.querySelector('#help-dialog').showModal();
  if (menuOpen) root.querySelector('#main-menu').open = true;
}
function chooseLanguage(language, enter = false) {
  if (!['ko','ja','en','zh'].includes(language)) return;
  try { rememberLanguage(localStorage, language); } catch { /* Keep usable without storage. */ }
  if (enter) showWelcome = false;
  store.update({ language, ...(enter ? { tab: 'journey' } : {}) });
  const menu = root.querySelector('#main-menu'); if (menu) menu.open = false;
  if (enter) window.scrollTo(0,0);
}
function acceptPosition(position) {
  const state = store.get();
  const geometry = state.route?.steps[state.stepIndex]?.geometry;
  if (!geometry) return;
  const result = assessPosition(position, geometry);
  if (position.timestamp > lastTimestamp) deviations = result === 'off-route' ? deviations + 1 : 0;
  lastTimestamp = Math.max(lastTimestamp, position.timestamp);
  store.update({ gps: { status: result === 'uncertain' ? 'uncertain' : 'tracking', position }, offRoute: result === 'uncertain' ? state.offRoute : deviations >= 2 });
}
const gps = createGPS(acceptPosition, status => { deviations = 0; store.update({ gps: { ...store.get().gps, status } }); });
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
  await busy(async () => {
    const route = await providers.routes.find({ origin: draft.origin, destination: draft.destination, language: store.get().language, ...(recover ? { originCoordinates: position.coordinates } : {}) });
    gps.stop(); deviations = 0; lastTimestamp = 0; photo = null;
    store.setRoute(route);
    store.update({ tab: 'journey', gps: { status: 'idle', position: null } });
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
root.addEventListener('input', event => { if (['origin','destination'].includes(event.target.id)) draft[event.target.id] = event.target.value; });
root.addEventListener('change', async event => {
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
  const choice = event.target.closest('[data-welcome-language], [data-language]');
  if (choice) return chooseLanguage(choice.dataset.welcomeLanguage || choice.dataset.language, Boolean(choice.dataset.welcomeLanguage));
  const target = event.target.closest('[data-action], [data-tab]');
  if (!target || target.disabled) return;
  if (target.dataset.tab) return tab(target.dataset.tab);
  const state = store.get();
  if (state.busy && !['close-dialog','dismiss'].includes(target.dataset.action)) return;
  switch (target.dataset.action) {
    case 'photo-credits': root.querySelector('#photo-credits').showModal(); break;
    case 'close-credits': root.querySelector('#photo-credits').close(); break;
    case 'journey': case 'scan': case 'help': tab(target.dataset.action); break;
    case 'board': if (!state.recoveryRequired) store.update({ boarded: true, direction: null }); break;
    case 'alight': gps.stop(); deviations = 0; lastTimestamp = 0; photo = null; store.alight(); break;
    case 'advance': gps.stop(); deviations = 0; lastTimestamp = 0; photo = null; store.advance(); break;
    case 'reset': gps.stop(); deviations = 0; photo = null; store.update({ route: null, stepIndex: 0, boarded: false, direction: null, location: null, recoveryRequired: false, offRoute: false, gps: { status: 'idle', position: null } }); break;
    case 'gps-start': gps.start(); break;
    case 'gps-stop': gps.stop(); store.update({ offRoute: false }); break;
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
  if (config.mode === 'demo') Object.assign(draft, { origin: '명동', destination: '성수' });
  store.subscribe(render); render();
} catch {
  root.replaceChildren();
  const p = document.createElement('p'); p.className = 'boot'; p.textContent = t(store.get().language, 'errorNetwork'); root.append(p);
}
