/** Shared runtime contracts. Coordinates always use [longitude, latitude]. */
export const languages = ['ko', 'en', 'ja', 'zh'];
/** geometry가 없는 구간(공급자 형상 없음/대응 실패)은 null로 두고 이탈 자동 감지를 하지 않는다. */
export const geometryStatuses = ['VERIFIED', 'UNAVAILABLE', 'UNMATCHED'];
export function hasGeometry(step) {
  return (step?.geometryStatus ?? 'VERIFIED') === 'VERIFIED' && Array.isArray(step.geometry) && step.geometry.length >= 2;
}
export function localized(value, language = 'ko') {
  return typeof value === 'string' ? value : value?.[language] || value?.ko || value?.en || '';
}
export function validPoint(p) {
  return Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
}
function names(n) { return n && languages.every(l => typeof n[l] === 'string' && n[l].length > 0 && n[l].length < 300); }
export function validateRoute(route) {
  if (!route || typeof route.id !== 'string' || !Array.isArray(route.steps) || !route.steps.length || route.steps.length > 50) throw new Error('INVALID_ROUTE');
  const ids = new Set();
  for (const s of route.steps) {
    if (typeof s.id !== 'string' || ids.has(s.id) || !['ride', 'transfer', 'walk', 'arrive'].includes(s.kind) || !names(s.title) || !names(s.instruction) || !names(s.from?.name) || !names(s.to?.name) || !validPoint(s.from.coordinates) || !validPoint(s.to.coordinates)) throw new Error('INVALID_ROUTE');
    const status = s.geometryStatus ?? 'VERIFIED';
    if (!geometryStatuses.includes(status)) throw new Error('INVALID_ROUTE');
    if (status === 'VERIFIED' ? !Array.isArray(s.geometry) || s.geometry.length < 2 || s.geometry.length > 10000 || !s.geometry.every(validPoint) : s.geometry != null) throw new Error('INVALID_ROUTE');
    if (s.kind === 'ride' && (!Array.isArray(s.expectedNext) || !s.expectedNext.length || !s.expectedNext.every(names) || !Array.isArray(s.oppositeNext) || !s.oppositeNext.every(names))) throw new Error('INVALID_ROUTE');
    ids.add(s.id);
  }
  return route;
}
export function validateObservation(o) {
  if (!o || typeof o.text !== 'string' || o.text.length > 5000 || !Number.isFinite(o.confidence) || o.confidence < 0 || o.confidence > 1 || !['platform', 'onboard', 'unknown'].includes(o.context) || !Array.isArray(o.nextStops) || o.nextStops.length > 20 || !o.nextStops.every(s => typeof s === 'string' && s.length < 300)) throw new Error('INVALID_OBSERVATION');
  return { text: o.text, confidence: o.confidence, context: o.context, nextStops: o.nextStops };
}
