import { legStyle } from './transitColors.ts';
import type { Coordinate, Geometry } from './navigation.ts';
import type { ErrorCode, Language, Messages } from './i18n.ts';

// 백엔드 /api/routes/search 응답(팀 공통 RoutePlan 후보)
export type LegMode = 'WALK' | 'BUS' | 'SUBWAY';
export type RouteLeg = {
  legId: string;
  mode: LegMode;
  sectionMinutes: number | null;
  distanceMeters: number | null;
  startName: string | null;
  endName: string | null;
  lineName: string | null;
  lineOptions?: { name: string | null; type: number | null; color?: string }[];
  geometryLineType?: number | null;
  directionLabel: string | null;
  stationCount: number | null;
  stations: { name: string; coordinate: Coordinate | null }[];
  start?: Coordinate | null;
  end?: Coordinate | null;
  geometry: Geometry | null;
  geometryStatus: 'VERIFIED' | 'UNAVAILABLE' | 'UNMATCHED';
};
export type RoutePlan = {
  routeId: string;
  origin?: Coordinate;
  source: 'ODSAY';
  pathType: 'SUBWAY' | 'BUS' | 'SUBWAY_BUS' | null;
  totalMinutes: number;
  totalFare: number | null;
  transfers: number;
  totalWalkMeters: number | null;
  legs: RouteLeg[];
};
export type RouteSearchResponse = { routes: RoutePlan[]; selectionRule: string; attribution: string };
export type ApiErrorBody = { code: string; message: string; retryable: boolean; provider: string | null };

const KNOWN_CODES: ErrorCode[] = [
  'NO_ROUTE', 'COMPLIANCE_PENDING', 'QUOTA_EXCEEDED', 'PROVIDER_AUTH_FAILED', 'UPSTREAM_ERROR',
  'UPSTREAM_UNAVAILABLE', 'PROVIDER_NOT_CONFIGURED', 'INVALID_INPUT',
];

function withMinutes(text: string, value: number | null, m: Messages): string {
  return value === null ? text : `${text} · ${m.minutes(value)}`;
}

export function describeLeg(leg: RouteLeg, m: Messages): string {
  if (leg.mode === 'WALK') {
    // 거리 0m 도보는 역·정류장 안 환승 이동으로 안내한다(공급자 값 그대로, 거리를 지어내지 않음).
    if (leg.distanceMeters === 0) return withMinutes(m.transfer, leg.sectionMinutes, m);
    return withMinutes(m.walk(leg.distanceMeters), leg.sectionMinutes, m);
  }
  // 역명·노선명·방면은 공급자 값 그대로 표시한다.
  const from = leg.startName ?? m.startStop;
  const to = leg.endName ?? m.endStop;
  const base = leg.mode === 'SUBWAY'
    ? m.subway(leg.lineName, leg.directionLabel, from, to)
    : m.bus(leg.lineName, from, to);
  const stops = leg.stationCount === null ? base : `${base} · ${m.stops(leg.stationCount, leg.mode === 'SUBWAY')}`;
  return withMinutes(stops, leg.sectionMinutes, m);
}

export function describeRoute(route: RoutePlan, m: Messages, language: Language): string {
  const fare = route.totalFare === null ? null : route.totalFare.toLocaleString(language);
  return m.summary(route.totalMinutes, route.transfers, fare);
}

export function isApiErrorBody(value: unknown): value is ApiErrorBody {
  return typeof value === 'object' && value !== null
    && typeof (value as ApiErrorBody).code === 'string' && typeof (value as ApiErrorBody).message === 'string';
}

// 서버 오류 본문의 code만 사용하고, 표시 문구는 선택 언어의 번역표에서 가져온다.
export function errorCode(status: number, body: unknown): ErrorCode {
  if (isApiErrorBody(body) && (KNOWN_CODES as string[]).includes(body.code)) return body.code as ErrorCode;
  if (status === 401) return 'SESSION_EXPIRED';
  if (status === 429) return 'QUOTA_EXCEEDED';
  if (status === 0 || (status === 200 && !body)) return 'NETWORK';
  if (status >= 500) return 'SERVER_DOWN';
  if (status === 422 || status === 400) return 'BAD_REQUEST';
  return 'GENERIC';
}

export type MapLine = { path: [number, number][]; mode: LegMode; approximate: boolean; color: string; label: string | null };

export function mapLines(plan: RoutePlan | null): MapLine[] {
  return (plan?.legs ?? []).flatMap(leg => {
    const style = legStyle(leg);
    if (leg.geometry && leg.geometryStatus === 'VERIFIED') {
      const paths = leg.geometry.type === 'LineString' ? [leg.geometry.coordinates] : leg.geometry.coordinates;
      return paths.map(path => ({ ...style, path, mode: leg.mode, approximate: false }));
    }
    if (leg.mode === 'WALK') {
      const {start, end} = leg;
      if (!start || !end || leg.distanceMeters === 0 || (start.lat === end.lat && start.lng === end.lng)) return [];
      const path: [number, number][] = [[start.lng, start.lat], [end.lng, end.lat]];
      return [{ ...style, path, mode: leg.mode, approximate: true }];
    }
    // A stop diagram is useful for display only. Keep gaps in provider coordinates.
    const lines: MapLine[] = [];
    let path: [number, number][] = [];
    for (const stop of [...leg.stations, {coordinate: null}]) {
      if (stop.coordinate) path.push([stop.coordinate.lng, stop.coordinate.lat]);
      else {
        if (path.length > 1) lines.push({...style, path, mode: leg.mode, approximate: true});
        path = [];
      }
    }
    return lines;
  });
}

export function mapLegend(lines: MapLine[]) {
  const entries = new Map<string, MapLine>();
  for (const line of lines) {
    const key = JSON.stringify([line.mode, line.label, line.color]);
    if (!entries.has(key)) entries.set(key, line);
  }
  return entries;
}
