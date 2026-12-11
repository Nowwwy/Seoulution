/** Shared runtime contracts. Coordinates always use [longitude, latitude]. */
export const languages = ['ko', 'en', 'ja', 'zh'];
export function localized(value, language = 'ko') {
  return typeof value === 'string' ? value : value?.[language] || value?.ko || value?.en || '';
}
export function validPoint(p) {
  return Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
}
export function hasGeometry(step) {
  return (step?.geometryStatus ?? 'VERIFIED') === 'VERIFIED' && Array.isArray(step?.geometry) && step.geometry.length >= 2;
}
function names(n) { return n && languages.every(l => typeof n[l] === 'string' && n[l].length > 0 && n[l].length < 300); }
export function validateRoute(route) {
  if (!route || typeof route.id !== 'string' || !Array.isArray(route.steps) || !route.steps.length || route.steps.length > 50) throw new Error('INVALID_ROUTE');
  const ids = new Set();
  for (const s of route.steps) {
    if (typeof s.id !== 'string' || ids.has(s.id) || !['ride', 'transfer', 'walk', 'arrive'].includes(s.kind) || !names(s.title) || !names(s.instruction) || !names(s.from?.name) || !names(s.to?.name) || !validPoint(s.from.coordinates) || !validPoint(s.to.coordinates)) throw new Error('INVALID_ROUTE');
    const path = line => Array.isArray(line) && line.length >= 2 && line.length <= 10000 && line.every(validPoint);
    const status = s.geometryStatus ?? 'VERIFIED';
    if (!['VERIFIED','UNAVAILABLE','UNMATCHED'].includes(status) || (status==='VERIFIED' ? !path(s.geometry) : s.geometry!=null)) throw new Error('INVALID_ROUTE');
    if (s.geometryParts && (!Array.isArray(s.geometryParts) || (status!=='VERIFIED' && s.geometryParts.length) || !s.geometryParts.every(path))) throw new Error('INVALID_ROUTE');
    if (s.kind === 'ride' && (!Array.isArray(s.expectedNext) || (s.transport!=='bus' && !s.expectedNext.length && !Array.isArray(s.orderedStopNames)) || !s.expectedNext.every(names) || !Array.isArray(s.oppositeNext) || !s.oppositeNext.every(names))) throw new Error('INVALID_ROUTE');
    const place=p=>p && typeof p.id==='string' && names(p.name) && validPoint(p.coordinates);
    if(s.transport!==undefined && !['subway','bus'].includes(s.transport)) throw new Error('INVALID_ROUTE');
    if(s.durationMinutes!==undefined && (!Number.isFinite(s.durationMinutes) || s.durationMinutes<0 || s.durationMinutes>1440)) throw new Error('INVALID_ROUTE');
    if(s.stops!==undefined && (!Array.isArray(s.stops) || s.stops.length<2 || s.stops.length>200 || !s.stops.every(place) || s.stops[0].id!==s.from.id || s.stops.at(-1).id!==s.to.id)) throw new Error('INVALID_ROUTE');
    if(s.adjacencies!==undefined && (!Array.isArray(s.adjacencies) || s.adjacencies.length>200 || s.adjacencies.some(a=>typeof a.stationId!=='string' || a.line!==s.line || typeof a.verified!=='boolean' || typeof a.sourceUrl!=='string' || !Array.isArray(a.neighbors) || a.neighbors.length!==2 || !a.neighbors.every(place)))) throw new Error('INVALID_ROUTE');
    if(s.stopVerification!==undefined && (typeof s.stopVerification.verified!=='boolean' || typeof s.stopVerification.sourceUrl!=='string' || (s.stopVerification.boardingStopId!==null && !/^\d{5}$/.test(s.stopVerification.boardingStopId || '')) || !Array.isArray(s.stopVerification.oppositeStopIds) || !s.stopVerification.oppositeStopIds.every(id=>/^\d{5}$/.test(id)))) throw new Error('INVALID_ROUTE');
    ids.add(s.id);
  }
  return route;
}
export function validateObservation(o) {
  if (!o || typeof o.text !== 'string' || o.text.length > 5000 || !Number.isFinite(o.confidence) || o.confidence < 0 || o.confidence > 1 || !['platform', 'onboard', 'unknown'].includes(o.context) || !Array.isArray(o.nextStops) || o.nextStops.length > 20 || !o.nextStops.every(s => typeof s === 'string' && s.length < 300)) throw new Error('INVALID_OBSERVATION');
  for(const key of ['currentStation','stopId','line']) if(o[key]!==undefined && (typeof o[key]!=='string' || o[key].length>300)) throw new Error('INVALID_OBSERVATION');
  return { text: o.text, confidence: o.confidence, context: o.context, nextStops: o.nextStops, ...Object.fromEntries(['currentStation','stopId','line'].filter(key=>o[key]!==undefined).map(key=>[key,o[key]])) };
}
