/**
 * Google Maps JavaScript API 로더와 신규 Places 자동완성(AutocompleteSuggestion).
 * 레거시 PlacesService·Routes API는 쓰지 않는다. 후보 목록에는 자동완성 문구만 쓰고,
 * 사용자가 고른 1건만 최소 필드(id/displayName/location)를 조회한다. 결과는 세션 메모리에서만 쓴다.
 */
import { withoutStationSuffix, placeTerm } from '../../shared/place-query.js';

const PLACE_FIELDS = ['id', 'displayName', 'location'];
const SEOUL_BOUNDS = { north: 37.715, south: 37.413, east: 127.184, west: 126.764 };
// Google은 지하철역을 '명동'처럼 '역' 없이 등록해 일반 상위 후보에서 밀릴 때가 있어 역 후보를 따로 요청한다.
const STATION_TYPES = ['subway_station', 'train_station'];
const LOAD_TIMEOUT_MS = 15000;

export class GoogleError extends Error { constructor(code) { super(code); this.code = code; } }
export const googleLanguage = language => (language === 'zh' ? 'zh-CN' : language);

let scriptLoader = null, authFailed = false;
export const googleAuthFailed = () => authFailed;

/** 스크립트는 한 번만 넣는다. 언어는 첫 로딩 때 정해지며, 자동완성 요청마다 language를 따로 지정한다. */
export function loadGoogleMaps(key, language) {
  if (!key) return Promise.reject(new GoogleError('NO_KEY'));
  if (scriptLoader) return scriptLoader;
  scriptLoader = new Promise((resolve, reject) => {
    if (typeof globalThis.google?.maps?.importLibrary === 'function') return resolve();
    window.gm_authFailure = () => { authFailed = true; window.dispatchEvent(new Event('seoulution-maps-auth-error')); }; // 키 값은 기록하지 않는다
    const timer = setTimeout(() => reject(new GoogleError('LOAD_FAILED')), LOAD_TIMEOUT_MS);
    window.__seoulutionMapsReady = () => { clearTimeout(timer); resolve(); };
    const params = new URLSearchParams({ key, v: 'weekly', loading: 'async', language: googleLanguage(language), region: 'KR', callback: '__seoulutionMapsReady' });
    const script = document.createElement('script');
    script.src = 'https://maps.googleapis.com/maps/api/js?' + params;
    script.async = true;
    script.onerror = () => { clearTimeout(timer); reject(new GoogleError('LOAD_FAILED')); };
    document.head.append(script);
  }).catch(error => { scriptLoader = null; throw error; }); // 다음 사용자 동작에서 다시 시도(자동 재시도 아님)
  return scriptLoader;
}

const point = location => {
  const lng = location?.lng?.(), lat = location?.lat?.();
  return Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90 ? [lng, lat] : null;
};

/** fetchFields 결과 → { name, coordinates([경도, 위도]), placeId } */
export function toPlace(result) {
  const name = result?.displayName?.trim(), coordinates = point(result?.location);
  if (!result?.id || !name || !coordinates) return null;
  return { name: name.slice(0, 100), coordinates, placeId: result.id };
}

export function toSuggestion(prediction, station = false) {
  if (!prediction?.placeId) return null;
  const mainText = (prediction.mainText?.text ?? prediction.text?.text ?? '').trim();
  if (!mainText) return null;
  const secondaryText = prediction.secondaryText?.text?.trim() || null;
  return {
    placeId: prediction.placeId, mainText: mainText.slice(0, 100), secondaryText: secondaryText?.slice(0, 100) || null,
    station: station || prediction.types?.some(type=>STATION_TYPES.includes(type)) || false,
    bus: prediction.types?.includes('bus_station') || prediction.types?.includes('bus_stop') || false,
    async resolve() {
      try {
        const place = prediction.toPlace(); // 같은 세션 토큰으로 상세 조회가 이어진다
        await place.fetchFields({ fields: PLACE_FIELDS });
        const result = toPlace(place);
        if (!result) throw new Error('invalid');
        return result;
      } catch { throw new GoogleError(authFailed ? 'AUTH_FAILED' : 'SEARCH_FAILED'); }
    }
  };
}

/** 검색창 하나의 자동완성 세션. 선택 후에는 새 세션을 만든다. */
let sessionCounter = 0;
export const createPlaceSession = () => ({ id: ++sessionCounter, token: null });

const inFlight = new Map();
export function suggestPlaces(input, language, session, load) {
  const text = input.trim();
  const key = `${session.id}\u0000${language}\u0000${text.toLowerCase()}`;
  if (inFlight.has(key)) return inFlight.get(key); // 동일 요청의 동시 중복 방지
  const request = load().then(async ({ AutocompleteSuggestion, AutocompleteSessionToken }) => {
    if (authFailed) throw new GoogleError('AUTH_FAILED');
    session.token ??= new AutocompleteSessionToken();
    const fetch = station => AutocompleteSuggestion.fetchAutocompleteSuggestions({
      input: station ? withoutStationSuffix(text) : text, includedRegionCodes:['kr'], sessionToken: session.token, language: googleLanguage(language), region: 'kr', locationBias: SEOUL_BOUNDS,
      ...(station ? { includedPrimaryTypes: STATION_TYPES } : {})
    }).then(({ suggestions }) => suggestions.map(s => toSuggestion(s.placePrediction, station)).filter(Boolean));
    const [stations, general] = await Promise.allSettled([fetch(true), fetch(false)]);
    if (stations.status === 'rejected' && general.status === 'rejected') throw new GoogleError(authFailed ? 'AUTH_FAILED' : 'SEARCH_FAILED');
    const stationList = stations.status === 'fulfilled' ? stations.value : [];
    const seen = new Set(stationList.map(s => s.placeId));
    const generalList = general.status === 'fulfilled' ? general.value.filter(s => !seen.has(s.placeId)) : [];
    return [...stationList, ...generalList];
  }).finally(() => inFlight.delete(key));
  inFlight.set(key, request);
  return request;
}

export const placesLibrary = (key, language) => loadGoogleMaps(key, language).then(() => google.maps.importLibrary('places'));

export async function translatedGoogleName(key, placeId, language) {
  const { Place } = await placesLibrary(key,language);
  const place = new Place({id:placeId, requestedLanguage:googleLanguage(language), requestedRegion:'kr'});
  await place.fetchFields({fields:['displayName']});
  return place.displayName?.trim().slice(0,100);
}

/** Use an independently supplied endpoint only when both its name and physical location agree. */
export function independentEndpoint(suggestion, resolved, places) {
  const names = new Set([suggestion.mainText,resolved.name].filter(Boolean).map(placeTerm));
  const [lng,lat] = resolved.coordinates;
  const kind = suggestion.station ? 'rail' : suggestion.bus ? 'bus' : 'place';
  const matches = [];
  for (const place of places) {
    if (!place.coordinates || place.source === 'google' || place.kind !== kind) continue;
    if (!Object.values(place.name).some(label => names.has(placeTerm(label)))) continue;
    const meters = Math.hypot((place.coordinates[0]-lng)*111320*Math.cos(lat*Math.PI/180),(place.coordinates[1]-lat)*111320);
    if (meters < 100) matches.push({place,meters});
  }
  matches.sort((a,b)=>a.meters-b.meters);
  if (!matches.length) return null;
  // Nearby stops on opposite sides of a road and same-name businesses can be distinct endpoints.
  const ambiguous = matches.some(({place,meters})=>place.id!==matches[0].place.id && meters-matches[0].meters < 20 &&
    Math.hypot((place.coordinates[0]-matches[0].place.coordinates[0])*88000,(place.coordinates[1]-matches[0].place.coordinates[1])*111000)>15);
  return ambiguous ? null : matches[0].place;
}
