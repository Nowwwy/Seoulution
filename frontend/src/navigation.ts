import type { RoutePlan } from './routeView.ts';

export type Coordinate = { lat: number; lng: number };
type Position = [number, number];
export type Geometry =
  | { type: 'LineString'; coordinates: Position[] }
  | { type: 'MultiLineString'; coordinates: Position[][] };

export function distanceToRoute(point: Coordinate, geometry: Geometry | null): number | null {
  if (!geometry) return null;
  const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
  const metersPerDegree = 6371008.8 * Math.PI / 180;
  const longitudeScale = metersPerDegree * Math.cos(point.lat * Math.PI / 180);
  let closest = Infinity;
  for (const line of lines) {
    for (let index = 1; index < line.length; index++) {
      const [start, end] = [line[index - 1], line[index]];
      if (![start, end].every(([lng, lat]) => Number.isFinite(lng) && Math.abs(lng) <= 180
        && Number.isFinite(lat) && Math.abs(lat) <= 90)) continue;
      const x = (start[0] - point.lng) * longitudeScale;
      const y = (start[1] - point.lat) * metersPerDegree;
      const dx = (end[0] - start[0]) * longitudeScale;
      const dy = (end[1] - start[1]) * metersPerDegree;
      const lengthSquared = dx * dx + dy * dy;
      if (lengthSquared === 0) continue;
      const fraction = Math.max(0, Math.min(1, -(x * dx + y * dy) / lengthSquared));
      closest = Math.min(closest, Math.hypot(x + fraction * dx, y + fraction * dy));
    }
  }
  return Number.isFinite(closest) ? closest : null;
}

export type Deviation = {
  phase: 'ON_ROUTE' | 'SUSPECT' | 'OFF_ROUTE';
  count: number;
  seenAt: number | null;
  acceptedAt: number | null;
  uncertain: boolean;
};

export const initialDeviation: Deviation = {
  phase: 'ON_ROUTE', count: 0, seenAt: null, acceptedAt: null, uncertain: true,
};

export function measure(
  state: Deviation, distance: number | null, accuracy: number, time: number, now: number,
): Deviation {
  if (!Number.isFinite(time) || time > now || time <= (state.seenAt ?? -Infinity)) return state;
  const next = { ...state, seenAt: time };
  const offRoute = state.phase === 'OFF_ROUTE';
  const uncertain = () => ({ ...next, phase: offRoute ? 'OFF_ROUTE' as const : 'ON_ROUTE' as const, count: 0, uncertain: true });
  if (now - time > 10000 || !Number.isFinite(accuracy) || accuracy < 0
    || distance === null || !Number.isFinite(distance) || distance < 0) return uncertain();
  // A first position far outside the whole route is sufficient even while the user is stationary.
  // Wi-Fi fixes are usable here only when the separation clearly exceeds their own uncertainty.
  const clearlyFar = accuracy <= 1000 && distance - accuracy >= Math.max(250, 2 * accuracy);
  if (accuracy > 30 && !clearlyFar) return uncertain();
  if (clearlyFar && !offRoute && state.acceptedAt === null && state.uncertain) {
    return { ...next, phase: 'OFF_ROUTE', count: 0, acceptedAt: time, uncertain: false };
  }
  // Require the GPS uncertainty circle to clear the boundary in full.
  const qualifies = offRoute ? distance + accuracy <= 45 : distance - accuracy >= 70;
  if (!qualifies && !offRoute && distance + accuracy >= 70) return uncertain();
  next.uncertain = false;
  const phase = offRoute ? 'OFF_ROUTE' : qualifies ? 'SUSPECT' : 'ON_ROUTE';
  if (!qualifies) return { ...next, phase, count: 0 };
  const gap = time - (state.acceptedAt ?? -Infinity);
  if (gap < 2000) return { ...next, phase };
  const count = gap > 15000 ? 1 : state.count + 1;
  const confirmed = count >= (offRoute ? 2 : 3);
  return {
    ...next, phase: confirmed ? (offRoute ? 'ON_ROUTE' : 'OFF_ROUTE') : phase,
    acceptedAt: time, count: confirmed ? 0 : count,
  };
}

export function metersBetween(a: Coordinate, b: Coordinate): number {
  return 111195 * Math.hypot(a.lat - b.lat, (a.lng-b.lng) * Math.cos((a.lat+b.lat) * Math.PI/360));
}

type Assessment = { distance: number | null; detail: 'origin' | 'walkGap' | 'transitGap' | null };

export function assessPosition(point: Coordinate, plan: RoutePlan, accuracy: number): Assessment {
  const origin = plan.origin ?? plan.legs[0]?.start;
  const fromOrigin = origin ? metersBetween(point, origin) : Infinity;
  if (fromOrigin + accuracy <= 35) return {distance: fromOrigin, detail: 'origin'};
  let closest = Infinity;
  let unmeasured = Infinity;
  let gap: Assessment['detail'] = null;
  function recordGap(lowerBound: number, detail: 'walkGap' | 'transitGap') {
    if (lowerBound < unmeasured) { unmeasured = lowerBound; gap = detail; }
  }
  for (const leg of plan.legs) {
    const distance = leg.geometryStatus === 'VERIFIED' ? distanceToRoute(point, leg.geometry) : null;
    if (distance !== null) {
      closest = Math.min(closest, distance);
      if (leg.geometry?.type === 'MultiLineString') {
        const parts = leg.geometry.coordinates;
        for (let i = 1; i < parts.length; i++) {
          const a = parts[i-1].at(-1), b = parts[i][0];
          if (!a || !b) continue;
          const first = {lng:a[0], lat:a[1]}, last = {lng:b[0], lat:b[1]};
          const gap = metersBetween(first, last);
          if (gap > 30) {
            // Stay uncertain inside the gap's neighborhood; never draw a bridge.
            const margin = Math.max(0, Math.min(metersBetween(point, first), metersBetween(point, last)) - gap);
            recordGap(margin, 'transitGap');
          }
        }
      }
      continue;
    }
    // Endpoints are known positions on the itinerary even if the streets between them are unknown.
    for (const anchor of [leg.start, leg.end]) {
      if (anchor) closest = Math.min(closest, metersBetween(point, anchor));
    }
    const detail = leg.mode === 'WALK' ? 'walkGap' : 'transitGap';
    if (!leg.start || !leg.end || leg.distanceMeters == null) { recordGap(0, detail); continue; }
    // A walk without geometry may bend away from its endpoints. The triangle
    // inequality bounds how close ANY path of the reported length could come.
    const budget = Math.max(metersBetween(leg.start, leg.end), leg.distanceMeters);
    const lowerBound = (metersBetween(point, leg.start) + metersBetween(point, leg.end) - budget) / 2;
    recordGap(Math.max(0, lowerBound), detail);
  }
  if (!Number.isFinite(closest) || (closest > 45 && unmeasured < 70 + accuracy)) return {distance: null, detail: gap};
  return {distance: closest <= 45 ? closest : Math.min(closest, unmeasured), detail: null};
}

export function distanceToPlan(point: Coordinate, plan: RoutePlan, accuracy: number): number | null {
  return assessPosition(point, plan, accuracy).distance;
}
