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
  const validTimestamp = Number.isFinite(time) && time <= now && time > (state.seenAt ?? -Infinity);
  const next = { ...state, seenAt: validTimestamp ? time : state.seenAt };
  if (!validTimestamp || now - time > 10000 || !Number.isFinite(accuracy) || accuracy < 0
    || accuracy > 30 || distance === null || !Number.isFinite(distance) || distance < 0) {
    return { ...next, phase: state.phase === 'OFF_ROUTE' ? 'OFF_ROUTE' : 'ON_ROUTE', count: 0, uncertain: true };
  }
  next.uncertain = false;
  const offRoute = state.phase === 'OFF_ROUTE';
  const qualifies = offRoute ? distance <= 45 : distance >= 70;
  const phase = offRoute ? 'OFF_ROUTE' : qualifies ? 'SUSPECT' : 'ON_ROUTE';
  if (!qualifies) return { ...next, phase, count: 0 };
  const gap = time - (state.acceptedAt ?? -Infinity);
  if (gap < 2000) return { ...next, phase };
  const count = gap > 10000 ? 1 : state.count + 1;
  const confirmed = count >= (offRoute ? 2 : 3);
  return {
    ...next, phase: confirmed ? (offRoute ? 'ON_ROUTE' : 'OFF_ROUTE') : phase,
    acceptedAt: time, count: confirmed ? 0 : count,
  };
}
