import { localized } from '../../shared/contracts.js';
import { escapeHTML as e, icon } from '../mobile/html.js';
import { t } from '../mobile/i18n.js';
const project = (p, z) => {
  const scale = 256 * 2 ** z, s = Math.sin(p[1] * Math.PI / 180);
  return [(p[0] + 180) / 360 * scale, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale];
};
export function mountMap(el, state, mode) {
  if (!el || !state.route) return () => {};
  const { route, language } = state, steps = route.steps, first = steps[0].from, last = steps.at(-1).to;
  if (mode === 'demo') {
    el.innerHTML = `<svg class="schematic" viewBox="0 0 680 300" role="img" aria-label="${e(t(language, 'mapDemo'))}">
      <defs><pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#cdded7"/></pattern></defs>
      <rect width="680" height="300" fill="url(#grid)"/><path d="M-20 246C90 206 160 280 305 244S500 200 710 250" stroke="#d4e9f4" stroke-width="29" fill="none"/>
      <path d="M82 153H230Q260 153 260 122V83" stroke="#1686c6" stroke-width="8" fill="none"/><path d="M260 83H372Q406 83 406 117V158Q406 190 443 190H590" stroke="#25a66a" stroke-width="8" fill="none"/>
      <circle cx="82" cy="153" r="12" fill="white" stroke="#1686c6" stroke-width="5"/><circle cx="170" cy="153" r="5" fill="white"/><circle cx="260" cy="83" r="12" fill="white" stroke="#126b50" stroke-width="5"/><circle cx="590" cy="190" r="12" fill="#126b50" stroke="white" stroke-width="4"/>
      <text x="50" y="119">${e(localized(steps.find(s => s.id === 'ride-4')?.from.name || first.name, language))}</text><text x="270" y="53">${e(localized(steps.find(s => s.id === 'transfer-2')?.from.name || first.name, language))}</text><text x="540" y="227">${e(localized(last.name, language))}</text>
      <rect x="110" y="174" width="28" height="24" rx="8" fill="#1686c6"/><text x="124" y="192" class="line-number">4</text><rect x="455" y="143" width="28" height="24" rx="8" fill="#25a66a"/><text x="469" y="161" class="line-number">2</text>
    </svg><span class="map-caption">${e(t(language, 'mapDemo'))}</span>`;
    return () => {};
  }
  let zoom = 13, center, drag = null;
  const points = steps.flatMap(s => s.geometry);
  const fit = () => {
    for (zoom = 16; zoom > 8; zoom--) {
      const all = points.map(p => project(p, zoom));
      if (Math.max(...all.map(p => p[0])) - Math.min(...all.map(p => p[0])) < (el.clientWidth || 600) - 90 && Math.max(...all.map(p => p[1])) - Math.min(...all.map(p => p[1])) < 200) break;
    }
    const all = points.map(p => project(p, zoom));
    center = [(Math.min(...all.map(p => p[0])) + Math.max(...all.map(p => p[0]))) / 2, (Math.min(...all.map(p => p[1])) + Math.max(...all.map(p => p[1]))) / 2];
  };
  const draw = () => {
    const width = el.clientWidth || 600, height = 300, left = center[0] - width / 2, top = center[1] - height / 2;
    let tiles = '';
    for (let x = Math.floor(left / 256); x <= Math.floor((left + width) / 256); x++) for (let y = Math.floor(top / 256); y <= Math.floor((top + height) / 256); y++) {
      if (y < 0 || y >= 2 ** zoom) continue;
      const wrappedX = ((x % 2 ** zoom) + 2 ** zoom) % 2 ** zoom;
      tiles += `<image href="https://tile.openstreetmap.org/${zoom}/${wrappedX}/${y}.png" x="${x * 256 - left}" y="${y * 256 - top}" width="256" height="256"/>`;
    }
    const screen = p => { const v = project(p, zoom); return [v[0] - left, v[1] - top]; };
    const lines = steps.filter(s => s.kind !== 'arrive').map(s => `<polyline points="${s.geometry.map(p => screen(p).join(',')).join(' ')}" stroke="${/^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#126b50'}" stroke-width="5" fill="none" stroke-linecap="round"/>`).join('');
    const markers = [first, last].map(p => { const v = screen(p.coordinates); return `<circle cx="${v[0]}" cy="${v[1]}" r="8" fill="#126b50" stroke="white" stroke-width="3"/>`; }).join('');
    const gps = state.gps.position && state.gps.status === 'tracking' ? screen(state.gps.position.coordinates) : null;
    el.innerHTML = `<svg class="tile-map" viewBox="0 0 ${width} ${height}" aria-label="${e(t(language, 'map'))}" role="img"><rect width="100%" height="100%" fill="#e7efe9"/>${tiles}${lines}${markers}${gps ? `<circle cx="${gps[0]}" cy="${gps[1]}" r="9" fill="#287be0" stroke="white" stroke-width="4"/>` : ''}</svg><div class="map-controls"><button data-map="in" aria-label="${e(t(language, 'zoomIn'))}">${icon('plus')}</button><button data-map="out" aria-label="${e(t(language, 'zoomOut'))}">${icon('minus')}</button><button data-map="fit" aria-label="${e(t(language, 'recenter'))}">${icon('locate')}</button></div><a class="map-caption" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">${e(t(language, 'mapLive'))}</a><span class="tile-error" hidden>${e(t(language, 'mapUnavailable'))}</span>`;
    el.querySelectorAll('image').forEach(im => im.addEventListener('error', () => { const msg = el.querySelector('.tile-error'); if (msg) msg.hidden = false; }, { once: true }));
  };
  const onClick = event => {
    const action = event.target.closest('[data-map]')?.dataset.map;
    if (!action) return;
    if (action === 'fit') fit();
    else { const old = zoom; zoom = Math.max(8, Math.min(18, zoom + (action === 'in' ? 1 : -1))); center = center.map(x => x * 2 ** (zoom - old)); }
    draw();
  };
  const down = event => { if (event.target.closest('button, a')) return; drag = { x: event.clientX, y: event.clientY, center: [...center] }; el.setPointerCapture(event.pointerId); };
  const move = event => { if (!drag) return; center = [drag.center[0] - event.clientX + drag.x, drag.center[1] - event.clientY + drag.y]; draw(); };
  const up = () => { drag = null; };
  fit(); draw(); el.addEventListener('click', onClick); el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  return () => { el.removeEventListener('click', onClick); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
}
