import { hasGeometry } from '../../shared/contracts.js';
import { assessPosition, measure, initialDeviation } from '../../shared/route-tracking.js';

export function pathsForStep(step) {
  if (step.kind === 'arrive') return [];
  if (hasGeometry(step)) return step.geometryParts?.length ? step.geometryParts : [step.geometry];
  if (step.distanceMeters === 0) return [];
  const points = step.stops?.map(stop=>stop.coordinates) || [step.from.coordinates,step.to.coordinates];
  return [points];
}
const coordinate = ([lng,lat]) => ({lng,lat});
export function trackJourney(previous, position, route, now = Date.now()) {
  const plan = {origin:coordinate(route.origin ?? route.steps[0].from.coordinates),
    legs:route.steps.filter(s=>s.kind!=='arrive').map(s=>({
      start:coordinate(s.from.coordinates), end:coordinate(s.to.coordinates),mode:s.kind==='ride'?s.transport==='bus'?'BUS':'SUBWAY':'WALK',
      distanceMeters:s.distanceMeters, geometryStatus:hasGeometry(s)?'VERIFIED':'UNAVAILABLE',
      geometry:hasGeometry(s)?{type:'MultiLineString',coordinates:pathsForStep(s)}:null
    }))};
  const {distance,detail}=assessPosition(coordinate(position.coordinates),plan,position.accuracy);
  return {...measure(previous || initialDeviation,distance,position.accuracy,position.timestamp,now),distance,detail};
}
