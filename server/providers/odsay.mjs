/**
 * ODsay 대중교통 경로 어댑터 (경로 담당). docs/CONTRACTS.md의 Route 규격으로 정규화한다.
 *
 * - 허용된 엔드포인트(searchPubTransPathT, loadLane)만 호출한다.
 * - 타임아웃 15초, 네트워크 오류·5xx에 최대 2회 재시도, Retry-After 존중. 429·인증·업무 오류는 재시도하지 않는다.
 * - 같은 요청이 동시에 들어오면 한 번만 호출하고 결과를 공유한다. 자체 호출량·예산 제한은 두지 않는다.
 * - 원본 응답·키·좌표를 로그나 파일에 남기지 않는다. 오류 메시지에는 URL(키 포함)을 넣지 않는다.
 * - 도보 구간은 공급자 형상이 없으므로 geometry를 만들지 않는다(geometryStatus: UNAVAILABLE).
 * - 노선 형상(loadLane)은 계약 확인 전이라 ODSAY_GEOMETRY_CONFIRMED=true일 때만 가져온다.
 */
import { request as httpsRequest } from 'node:https';
import {endpointNames} from './transit-places.mjs';
import {railStationNames} from './rail-stations.mjs';
import {railLineLabel} from '../../src/shared/rail-lines.js';
import {localized,validPoint} from '../../src/shared/contracts.js';
import {metersBetween} from '../../src/shared/route-tracking.js';

const BASE_URL = 'https://api.odsay.com/v1/api/';
const ALLOWED = new Set(['searchPubTransPathT', 'loadLane']);
const MAX_RETRIES = 2;
const TIMEOUT_MS = 15000;
const MAX_RETRY_AFTER_SECONDS = 10;
const MAX_BODY_BYTES = 5_000_000;

export class OdsayError extends Error {
  constructor(code, retryAfter = null) { super(code); this.code = code; this.retryAfter = retryAfter; }
}

const flag = (value, fallback) => value === undefined || value === '' ? fallback : ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());

export function odsaySettings(env = process.env) {
  return {
    apiKey: (env.ODSay_API_KEY || '').trim(),
    googleCoordinatesConfirmed: flag(env.ODSAY_GOOGLE_COORDINATES_CONFIRMED, false),
    geometryConfirmed: flag(env.ODSAY_GEOMETRY_CONFIRMED, false),
    forceIPv4: flag(env.ODSAY_FORCE_IPV4, true),
  };
}

export function retryAfterSeconds(value, now = Date.now()) {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds);
  const when = Date.parse(value);
  return Number.isFinite(when) ? Math.max(0, (when - now) / 1000) : null;
}

/** 기본 전송: ODsay 서버 키는 등록한 IP에서만 동작하므로 등록한 IPv4로 나간다(제한 우회가 아니라 등록 주소 사용). */
function httpsGet(url, { forceIPv4 }) {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(url, { method: 'GET', family: forceIPv4 ? 4 : undefined, headers: { Accept: 'application/json' }, timeout: TIMEOUT_MS }, res => {
      const chunks = []; let size = 0;
      res.on('data', chunk => { size += chunk.length; if (size > MAX_BODY_BYTES) req.destroy(new Error('oversized')); else chunks.push(chunk); });
      res.on('end', () => resolve({ status: res.statusCode, headers: { 'retry-after': res.headers['retry-after'] }, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', () => reject(new Error('network')));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', () => reject(new Error('network'))); // 원래 오류 메시지(URL 포함 가능)는 버린다
    req.end();
  });
}

function businessError(data) {
  if (!data || typeof data !== 'object' || !('error' in data)) return null;
  let error = data.error;
  if (Array.isArray(error)) error = error[0] || {};
  if (!error || typeof error !== 'object') return { code: null, message: '' };
  return { code: error.code == null ? null : String(error.code), message: String(error.message || error.msg || '') };
}

function throwBusinessError({ code, message }) {
  if (message.includes('ApiKeyAuthFailed')) throw new OdsayError('PROVIDER_AUTH_FAILED');
  // 공식 문서상 검색 결과 없음/출도착지 관련 코드 계열. 세부 의미는 단정하지 않는다.
  if (['-98', '-99', '3', '4', '5', '6'].includes(code)) throw new OdsayError('NO_ROUTE');
  if (/limit|quota/i.test(message)) throw new OdsayError('QUOTA_EXCEEDED');
  throw new OdsayError('UPSTREAM_UNAVAILABLE');
}

export function createOdsayClient({ apiKey, forceIPv4 = true, get = httpsGet, sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const inFlight = new Map();
  const callCounts = {}; // 관측용 호출 수(엔드포인트별). 키·좌표·응답은 담지 않는다.
  async function call(endpoint, params) {
    const url = new URL(endpoint, BASE_URL);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    url.searchParams.set('apiKey', apiKey);
    for (let attempt = 0; ; attempt++) {
      callCounts[endpoint] = (callCounts[endpoint] || 0) + 1;
      let response;
      try { response = await get(url, { forceIPv4 }); }
      catch {
        if (attempt < MAX_RETRIES) { await sleep(500 * (attempt + 1)); continue; }
        throw new OdsayError('UPSTREAM_UNAVAILABLE');
      }
      const wait = retryAfterSeconds(response.headers?.['retry-after']);
      if (response.status === 429) throw new OdsayError('QUOTA_EXCEEDED', wait);
      if (response.status === 401 || response.status === 403) throw new OdsayError('PROVIDER_AUTH_FAILED');
      if (response.status >= 500) {
        if (attempt < MAX_RETRIES && (wait === null || wait <= MAX_RETRY_AFTER_SECONDS)) { await sleep(wait !== null ? wait * 1000 : 500 * (attempt + 1)); continue; }
        throw new OdsayError('UPSTREAM_UNAVAILABLE', wait);
      }
      if (response.status !== 200) throw new OdsayError('UPSTREAM_UNAVAILABLE');
      let data;
      try { data = JSON.parse(response.text); } catch { throw new OdsayError('UPSTREAM_UNAVAILABLE'); }
      const error = businessError(data);
      if (error) throwBusinessError(error); // HTTP 200이어도 본문 오류는 실패로 처리
      if (!data || typeof data.result !== 'object' || data.result === null) throw new OdsayError('UPSTREAM_UNAVAILABLE');
      return data;
    }
  }
  return {
    callCounts,
    get(endpoint, params) {
      if (!ALLOWED.has(endpoint)) return Promise.reject(new OdsayError('INVALID_INPUT'));
      if (!apiKey) return Promise.reject(new OdsayError('SERVICE_NOT_CONFIGURED'));
      const key = endpoint + '\u0000' + JSON.stringify(Object.entries(params).sort());
      if (inFlight.has(key)) return inFlight.get(key); // 동일 요청의 동시 중복 방지
      const promise = call(endpoint, params).finally(() => inFlight.delete(key));
      inFlight.set(key, promise);
      return promise;
    },
  };
}

// ---------- 정규화 ----------
const num = v => { const n = Number(v); return v === null || v === undefined || v === '' || !Number.isFinite(n) ? null : n; };
const text = v => { if (v === null || v === undefined) return null; const s = String(v).trim(); return s ? s.slice(0, 120) : null; };
const point = (x, y) => { const lng = num(x), lat = num(y); return lng === null || lat === null || Math.abs(lng) > 180 || Math.abs(lat) > 90 ? null : [lng, lat]; };
// Keep the published name when a localized name is unavailable.
const same = value => ({ ko: value, en: value, ja: value, zh: value });

export const TEXT = {
  subwayTitle: (line, way) => {
    const towards=way && railStationNames(way,line);
    return Object.fromEntries(['ko','en','ja','zh'].map(lang=>{
      const label=railLineLabel(line,lang);
      if (!towards) return [lang,label];
      const name=towards[lang];
      return [lang,label+{ko:' · '+name+' 방면',en:' · toward '+name,ja:'・'+name+'方面',zh:' · '+name+'方向'}[lang]];
    }));
  },
  busTitle: bus => ({ ko: `${bus}번 버스`, en: `Bus ${bus}`, ja: `${bus}番バス`, zh: `${bus}路公交` }),
  rideInstruction: (subway, next, end, count) => ({
    ko: `다음 ${subway ? '역' : '정류장'}이 ${localized(next,'ko')}인지 확인하고 탑승하세요. ${localized(end,'ko')}에서 내리세요.${count ? ` (${count}개 ${subway ? '역' : '정류장'})` : ''}`,
    en: `Check that the next ${subway ? 'station' : 'stop'} is ${localized(next,'en')} before boarding. Get off at ${localized(end,'en')}.${count ? ` (${count} ${subway ? 'stations' : 'stops'})` : ''}`,
    ja: `次の${subway ? '駅' : '停留所'}が${localized(next,'ja')}か確認して乗車してください。${localized(end,'ja')}で降りてください。${count ? `（${count}${subway ? '駅' : '停留所'}）` : ''}`,
    zh: `确认下一${subway ? '站' : '个站点'}是${localized(next,'zh')}后上车。在${localized(end,'zh')}下车。${count ? `（${count}${subway ? '站' : '个站点'}）` : ''}`,
  }),
  walkTitle: meters => ({ ko: `도보 ${meters}m`, en: `Walk ${meters} m`, ja: `徒歩${meters}m`, zh: `步行${meters}米` }),
  walkInstruction: (to, minutes) => ({
    ko: `${localized(to,'ko')}까지 걸어가세요.${minutes ? ` 약 ${minutes}분.` : ''}`,
    en: `Walk to ${localized(to,'en')}.${minutes ? ` About ${minutes} min.` : ''}`,
    ja: `${localized(to,'ja')}まで歩いてください。${minutes ? `約${minutes}分。` : ''}`,
    zh: `步行前往${localized(to,'zh')}。${minutes ? `约${minutes}分钟。` : ''}`,
  }),
  transferTitle: { ko: '환승 이동', en: 'Transfer', ja: '乗り換え', zh: '换乘' },
  transferInstruction: to => ({ ko: `${localized(to,'ko')} 승강장으로 이동하세요.`, en: `Go to the platform for ${localized(to,'en')}.`, ja: `${localized(to,'ja')}のホームへ移動してください。`, zh: `前往${localized(to,'zh')}站台。` }),
  arriveTitle: to => ({ ko: `${localized(to,'ko')} 도착`, en: `Arrive at ${localized(to,'en')}`, ja: `${localized(to,'ja')}に到着`, zh: `到达${localized(to,'zh')}` }),
  arriveInstruction: { ko: '목적지에 도착했습니다. 주변 표지를 확인하세요.', en: 'You have arrived. Check the signs around you.', ja: '目的地に到着しました。周囲の案内を確認してください。', zh: '已到达目的地，请确认周围标志。' },
  currentLocation: { ko: '현재 위치', en: 'Current location', ja: '現在地', zh: '当前位置' },
};

const coordinate = ([lng,lat]) => ({lng,lat});
export function walkingGate(station, number, coordinates) {
  if (!/^[0-9]+(?:-[0-9]+)?$/.test(number) || !validPoint(coordinates)) return station;
  if (metersBetween(coordinate(station.coordinates),coordinate(coordinates)) > 1500) return station;
  return {id:station.id+'-exit-'+number, coordinates, name:{
    ko:station.name.ko+' '+number+'번 출구', en:station.name.en+' Exit '+number,
    ja:station.name.ja+' '+number+'番出口', zh:station.name.zh+' '+number+'号出口'
  }};
}

function lineName(subway, lanes) {
  const names = [];
  for (const lane of Array.isArray(lanes) ? lanes : []) {
    const name = text(subway ? lane?.name : lane?.busNo);
    if (name && !names.includes(name)) names.push(name);
  }
  return names.join(' / ') || null;
}

/** ODsay path 1건 → 팀 Route steps. 정의되지 않은 교통 유형이 있으면 null. */
export function normalizePath(path, input) {
  const subs = Array.isArray(path?.subPath) ? path.subPath : [];
  const totalMinutes = num(path?.info?.totalTime);
  if (!subs.length || totalMinutes === null) return null;
  const origin = { id: 'origin', name: input.originSource === 'gps' ? TEXT.currentLocation : endpointNames(input.origin,input.originCoordinates), coordinates: input.originCoordinates };
  const destination = { id: 'destination', name: endpointNames(input.destination,input.destinationCoordinates), coordinates: input.destinationCoordinates };
  const rides = [];
  for (const [index, sub] of subs.entries()) {
    const type = num(sub?.trafficType);
    if (![1, 2, 3].includes(type)) return null;
    if (type === 3) continue;
    const subway = type === 1;
    const stations = (Array.isArray(sub.passStopList?.stations) ? sub.passStopList.stations : []).map(s => ({ name: text(s?.stationNameKor) || text(s?.stationName), coordinates: point(s?.x, s?.y) })).filter(s => s.name);
    const start = point(sub.startX, sub.startY) || stations[0]?.coordinates;
    const end = point(sub.endX, sub.endY) || stations.at(-1)?.coordinates;
    const startName = text(sub.startNameKor) || text(sub.startName) || stations[0]?.name;
    const endName = text(sub.endNameKor) || text(sub.endName) || stations.at(-1)?.name;
    const next = stations[1]?.name; // 탑승 지점 다음 역(진행 방향). 없으면 방향 확인 근거가 없으므로 안내하지 않는다.
    if (!start || !end || !startName || !endName || !next) return null;
    rides.push({ index, subway, sub, stations, start, end, startName, endName, next, line: lineName(subway, sub.lane) });
  }
  if (!rides.length) return null;
  const steps = [];
  let previous = origin;
  for (const [index, sub] of subs.entries()) {
    const ride = rides.find(r => r.index === index);
    if (ride) {
      const from = { id: `stop-${index}-from`, name: ride.subway?railStationNames(ride.startName,ride.line):same(ride.startName), coordinates: ride.start };
      const to = { id: `stop-${index}-to`, name: ride.subway?railStationNames(ride.endName,ride.line):same(ride.endName), coordinates: ride.end };
      const next = ride.subway ? railStationNames(ride.next,ride.line) : same(ride.next);
      const lineLabel = ride.line || (ride.subway ? '지하철' : '버스');
      steps.push({
        id: `step-${index}`, kind: 'ride', transport:ride.subway?'subway':'bus', mode: ride.subway ? 'SUBWAY' : 'BUS', from, to, line: ride.line || undefined,
        title: ride.subway ? TEXT.subwayTitle(lineLabel, text(sub.way)) : TEXT.busTitle(lineLabel),
        instruction: TEXT.rideInstruction(ride.subway, next, to.name, num(sub.stationCount)),
        orderedStopNames:ride.stations.map(station=>station.name),
        expectedNext: [next],
        oppositeNext: [], // 반대 방향 다음 역은 경로 응답에 없으므로 지어내지 않는다
        geometry: null, geometryStatus: 'UNAVAILABLE',
      });
      previous = to;
      continue;
    }
    // 도보: 다음 탑승 지점 또는 목적지까지. 공급자 형상이 없으므로 geometry를 만들지 않는다.
    const nextRide = rides.find(r => r.index > index);
    let to = nextRide ? { id: `stop-${nextRide.index}-from`, name: nextRide.subway?railStationNames(nextRide.startName,nextRide.line):same(nextRide.startName), coordinates: nextRide.start } : destination;
    const meters = Math.round(num(sub.distance) ?? 0);
    const minutes = num(sub.sectionTime);
    const previousRide = rides.findLast(r => r.index < index);
    const between = previousRide && nextRide;
    if (meters === 0 && !between) continue; // 출발·도착 지점의 0m 도보는 생략
    const transfer=meters===0 && between;
    let from = previous;
    if (meters > 0 && !(previousRide?.subway && nextRide?.subway) &&
        metersBetween(coordinate(from.coordinates),coordinate(to.coordinates)) > 35) {
      if (previousRide?.subway) {
        const {endExitNo,endExitX,endExitY} = previousRide.sub;
        from = walkingGate(from,endExitNo,point(endExitX,endExitY));
      }
      if (nextRide?.subway) {
        const {startExitNo,startExitX,startExitY} = nextRide.sub;
        to = walkingGate(to,startExitNo,point(startExitX,startExitY));
      }
    }
    steps.push({id:`step-${index}`,kind:transfer?'transfer':'walk',from,to,
      title:transfer?TEXT.transferTitle:TEXT.walkTitle(meters),
      instruction:transfer?TEXT.transferInstruction(to.name):TEXT.walkInstruction(to.name,minutes),
      distanceMeters:meters,durationMinutes:minutes ?? undefined,geometry:null,geometryStatus:'UNAVAILABLE'});
    previous = to;
  }
  steps.push({ id: 'arrive', kind: 'arrive', from: destination, to: destination, title: TEXT.arriveTitle(destination.name), instruction: TEXT.arriveInstruction, geometry: null, geometryStatus: 'UNAVAILABLE' });
  const transfers = Math.max(0, rides.length - 1);
  return { totalMinutes, transfers, fare: num(path.info.payment), mapObj: text(path.info.mapObj), rideIndexes: rides.map(r => r.index), steps };
}

/** loadLane 결과를 탑승 구간에 대응. lane 수와 탑승 구간 수가 다르거나 section이 끊기면 UNMATCHED. */
export function attachLaneGeometry(steps, lanes) {
  const rides = steps.filter(s => s.kind === 'ride');
  if (!Array.isArray(lanes) || lanes.length !== rides.length) {
    for (const ride of rides) ride.geometryStatus = 'UNMATCHED';
    return steps;
  }
  rides.forEach((ride, i) => {
    const sections = Array.isArray(lanes[i]?.section) ? lanes[i].section : [];
    const line = [];
    let broken = false;
    for (const section of sections) {
      const points = (Array.isArray(section?.graphPos) ? section.graphPos : []).map(p => point(p?.x, p?.y));
      if (points.some(p => !p)) { broken = true; break; }
      const last = line.at(-1), first = points[0];
      if (last && first && Math.hypot((last[0] - first[0]) * 88000, (last[1] - first[1]) * 111000) > 30) { broken = true; break; } // 불연속 section은 하나로 잇지 않는다
      for (const p of points) { const prev = line.at(-1); if (!prev || prev[0] !== p[0] || prev[1] !== p[1]) line.push(p); } // 중복 점 제거
    }
    if (broken || line.length < 2) ride.geometryStatus = 'UNMATCHED';
    else { ride.geometry = line; ride.geometryStatus = 'VERIFIED'; }
  });
  return steps;
}

export function checkCoordinatePolicy(input, settings) {
  const fromGoogle = input.originSource === 'google' || input.destinationSource === 'google';
  if (fromGoogle && !settings.googleCoordinatesConfirmed) throw new OdsayError('COMPLIANCE_PENDING');
}

export function createOdsayRouteProvider(settings = odsaySettings(), client = createOdsayClient({ apiKey: settings.apiKey, forceIPv4: settings.forceIPv4 })) {
  return {
    configured: Boolean(settings.apiKey),
    client,
    async route(input) {
      if (!input.originCoordinates || !input.destinationCoordinates) throw new OdsayError('PLACE_NOT_SELECTED');
      checkCoordinatePolicy(input, settings);
      const [sx, sy] = input.originCoordinates, [ex, ey] = input.destinationCoordinates;
      const data = await client.get('searchPubTransPathT', { SX: sx, SY: sy, EX: ex, EY: ey });
      const candidates = (Array.isArray(data.result.path) ? data.result.path : []).map(p => normalizePath(p, input)).filter(Boolean)
        .sort((a, b) => a.totalMinutes - b.totalMinutes || a.transfers - b.transfers); // 총 소요시간, 같으면 환승 적은 순
      const best = candidates[0];
      if (!best) throw new OdsayError('NO_ROUTE');
      if (settings.geometryConfirmed && best.mapObj) {
        try {
          const lane = await client.get('loadLane', { mapObject: best.mapObj.startsWith('0:0@') ? best.mapObj : `0:0@${best.mapObj}` });
          attachLaneGeometry(best.steps, lane.result.lane);
        } catch { /* 형상을 못 받아도 경로 안내는 유지한다(해당 구간 이탈 감지만 비활성) */ }
      }
      return {
        id: `odsay-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        source: 'service', provider: 'ODsay',
        summary: { totalMinutes: best.totalMinutes, transfers: best.transfers, fare: best.fare, selectionRule: 'shortest-time-then-fewest-transfers' },
        steps: best.steps,
      };
    },
  };
}
