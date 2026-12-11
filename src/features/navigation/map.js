import { hasGeometry, localized } from '../../shared/contracts.js';
import { escapeHTML as e } from '../mobile/html.js';
import { t } from '../mobile/i18n.js';
import { loadGoogleMaps, googleAuthFailed } from './google.js';

/**
 * 경로 지도. 시연 모드는 팀의 노선 개요도(실제 지도 아님), 서비스 모드는 Google 지도.
 * Google 지도는 한 번만 만들고(지도 로드 횟수 최소화) 화면을 다시 그릴 때 같은 요소를 옮겨 붙인다.
 * 경로선은 공급자 형상이 확인된(VERIFIED) 구간만 그린다. 도보 등 형상 없는 구간을 직선으로 그리지 않는다.
 */
let shared = null; // { holder, map, overlays, routeId, libs }

function schematic(el, state) {
  const { route, language } = state, steps = route.steps, first = steps[0].from, last = steps.at(-1).to;
  el.innerHTML = `<svg class="schematic" viewBox="0 0 680 300" role="img" aria-label="${e(t(language, 'mapDemo'))}">
      <defs><pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#cdded7"/></pattern></defs>
      <rect width="680" height="300" fill="url(#grid)"/><path d="M-20 246C90 206 160 280 305 244S500 200 710 250" stroke="#d4e9f4" stroke-width="29" fill="none"/>
      <path d="M82 153H230Q260 153 260 122V83" stroke="#1686c6" stroke-width="8" fill="none"/><path d="M260 83H372Q406 83 406 117V158Q406 190 443 190H590" stroke="#25a66a" stroke-width="8" fill="none"/>
      <circle cx="82" cy="153" r="12" fill="white" stroke="#1686c6" stroke-width="5"/><circle cx="170" cy="153" r="5" fill="white"/><circle cx="260" cy="83" r="12" fill="white" stroke="#126b50" stroke-width="5"/><circle cx="590" cy="190" r="12" fill="#126b50" stroke="white" stroke-width="4"/>
      <text x="50" y="119">${e(localized(steps.find(s => s.id === 'ride-4')?.from.name || first.name, language))}</text><text x="270" y="53">${e(localized(steps.find(s => s.id === 'transfer-2')?.from.name || first.name, language))}</text><text x="540" y="227">${e(localized(last.name, language))}</text>
      <rect x="110" y="174" width="28" height="24" rx="8" fill="#1686c6"/><text x="124" y="192" class="line-number">4</text><rect x="455" y="143" width="28" height="24" rx="8" fill="#25a66a"/><text x="469" y="161" class="line-number">2</text>
    </svg><span class="map-caption">${e(t(language, 'mapDemo'))}</span>`;
}

const latLng = p => ({ lat: p[1], lng: p[0] });
const lineColor = step => /^#[0-9a-f]{6}$/i.test(step.color || '') ? step.color : step.kind === 'ride' ? '#126b50' : '#5b6b63';

function marker(libs, map, position, label, color) {
  const pin = new libs.PinElement({ background: color, borderColor: '#ffffff', glyphColor: '#ffffff' });
  return new libs.AdvancedMarkerElement({ map, position, content: pin.element, title: label });
}

function drawOverlays(state) {
  const { map, libs } = shared, { route, language } = state;
  for (const overlay of shared.overlays) { if (typeof overlay.setMap === 'function') overlay.setMap(null); else overlay.map = null; }
  shared.overlays = [];
  const first = route.steps[0].from.coordinates, last = route.steps.at(-1).to.coordinates;
  shared.overlays.push(marker(libs, map, latLng(first), t(language, 'mapStart'), '#1686c6'));
  shared.overlays.push(marker(libs, map, latLng(last), t(language, 'mapEnd'), '#126b50'));
  const bounds = new libs.LatLngBounds();
  bounds.extend(latLng(first)); bounds.extend(latLng(last));
  for (const [index, step] of route.steps.entries()) {
    if (!hasGeometry(step)) continue;
    const active = index === state.stepIndex;
    shared.overlays.push(new libs.Polyline({ map, path: step.geometry.map(latLng), strokeColor: lineColor(step), strokeOpacity: active ? 0.95 : 0.55, strokeWeight: active ? 7 : 5 }));
    step.geometry.forEach(p => bounds.extend(latLng(p)));
  }
  const position = state.gps.position;
  if (position && ['tracking', 'uncertain'].includes(state.gps.status)) {
    const center = latLng(position.coordinates);
    shared.overlays.push(new libs.Circle({ map, center, radius: Math.max(5, position.accuracy || 0), strokeColor: '#287be0', strokeOpacity: 0.6, strokeWeight: 1, fillColor: '#287be0', fillOpacity: 0.15, clickable: false }));
    const dot = document.createElement('div');
    dot.className = 'gps-dot' + (position.source === 'SIMULATION' ? ' simulated' : '');
    dot.title = t(language, 'mapCurrent');
    shared.overlays.push(new libs.AdvancedMarkerElement({ map, position: center, content: dot, title: t(language, 'mapCurrent') }));
  }
  if (shared.routeId !== route.id) { shared.routeId = route.id; map.fitBounds(bounds, 48); }
}

function googleMap(el, state, config) {
  const { language } = state;
  if (!config.maps?.key) { el.innerHTML = `<p class="map-message">${e(t(language, 'mapKeyMissing'))}</p>`; return; }
  if (!shared) {
    const holder = document.createElement('div');
    holder.className = 'google-map';
    shared = { holder, map: null, overlays: [], routeId: null, libs: null, failed: false, pending: null };
  }
  el.append(shared.holder);
  const caption = document.createElement('span');
  caption.className = 'map-caption';
  caption.textContent = `${t(language, 'routeSource')} · ${t(language, 'mapNoLine')}`;
  el.append(caption);
  if (shared.failed || googleAuthFailed()) { el.innerHTML = `<p class="map-message">${e(t(language, 'mapLoadFailed'))}</p>`; return; }
  if (shared.map) return drawOverlays(state);
  shared.latest = state;
  shared.pending ??= loadGoogleMaps(config.maps.key, language)
    .then(() => Promise.all([google.maps.importLibrary('maps'), google.maps.importLibrary('marker'), google.maps.importLibrary('core')]))
    .then(([maps, markerLib, core]) => {
      shared.libs = { Polyline: maps.Polyline, Circle: maps.Circle, AdvancedMarkerElement: markerLib.AdvancedMarkerElement, PinElement: markerLib.PinElement, LatLngBounds: core.LatLngBounds };
      shared.map = new maps.Map(shared.holder, { center: { lat: 37.5665, lng: 126.978 }, zoom: 13, mapId: config.maps.mapId, clickableIcons: false, streetViewControl: false, mapTypeControl: false, fullscreenControl: false, gestureHandling: 'cooperative' });
      if (shared.latest?.route) drawOverlays(shared.latest);
    })
    .catch(() => {
      shared.failed = true;
      const message = document.querySelector('#route-map');
      if (message) message.innerHTML = `<p class="map-message">${e(t(language, 'mapLoadFailed'))}</p>`;
    });
}

export function mountMap(el, state, config) {
  if (!el || !state.route) return () => {};
  const mode = typeof config === 'string' ? config : config?.mode;
  if (mode === 'demo') schematic(el, state);
  else googleMap(el, state, typeof config === 'object' ? config : { mode });
  return () => {};
}
