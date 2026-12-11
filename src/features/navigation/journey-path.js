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
function trackingLeg(step) {
  const start = coordinate(step.from.coordinates), end = coordinate(step.to.coordinates);
  const parts = hasGeometry(step) ? pathsForStep(step) : null;
  // A transfer represented entirely by one station pin has no missing stretch elsewhere on the map.
  const stationaryTransfer = step.kind === 'transfer' && start.lng === end.lng && start.lat === end.lat
    && parts?.every(line => line.every(([lng,lat]) => lng === start.lng && lat === start.lat));
  return {
    start, end, mode:step.kind === 'ride' ? step.transport === 'bus' ? 'BUS' : 'SUBWAY' : 'WALK',
    distanceMeters:step.distanceMeters ?? (stationaryTransfer ? 0 : null),
    geometryStatus:parts ? 'VERIFIED' : 'UNAVAILABLE',
    geometry:parts ? {type:'MultiLineString',coordinates:parts} : null
  };
}
const routePlans = new WeakMap();
export function trackJourney(previous, position, route, now = Date.now()) {
  if (previous && (position.timestamp <= previous.seenAt || position.timestamp > now)) return previous;
  let plan = routePlans.get(route);
  if (!plan) {
    plan = {origin:coordinate(route.origin ?? route.steps[0].from.coordinates),
      legs:route.steps.filter(step => step.kind !== 'arrive').map(trackingLeg)};
    routePlans.set(route, plan);
  }
  const {distance,detail}=assessPosition(coordinate(position.coordinates),plan,position.accuracy);
  return {...measure(previous || initialDeviation,distance,position.accuracy,position.timestamp,now),distance,detail};
}
