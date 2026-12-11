import type { Place } from './places.ts';

// Google Maps JavaScript API + 신규 Places 자동완성(AutocompleteSuggestion)만 사용한다.
// 레거시 PlacesService·Autocomplete 위젯, Routes API는 사용하지 않는다.
// 후보 목록에는 자동완성 문구만 쓰고, 사용자가 고른 1건에 대해서만 최소 필드(id/displayName/location)를 조회한다.
const PLACE_FIELDS = ['id', 'displayName', 'location'];
const SEOUL_BOUNDS = { north: 37.715, south: 37.413, east: 127.184, west: 126.764 };
const LOAD_TIMEOUT_MS = 15000;
const MAX_RESULTS = 5;
const MAX_STATIONS = 3;
// Google은 지하철역을 '명동'처럼 '역' 없이 등록하고, 일반 자동완성 상위 5건에서 지역명에 밀리는 경우가 있어
// 역 후보를 따로 요청해 앞에 보여준다(대중교통 길찾기 앱의 핵심 출발·도착지).
const STATION_TYPES = ['subway_station', 'train_station'];

export type GoogleStatus = 'NO_KEY' | 'LOADING' | 'READY' | 'FAILED';

type GooglePlacesErrorCode = 'NO_KEY' | 'LOAD_FAILED' | 'AUTH_FAILED' | 'SEARCH_FAILED';

export class GooglePlacesError extends Error {
  code: GooglePlacesErrorCode;

  constructor(code: GooglePlacesErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

declare global {
  interface Window {
    gm_authFailure?: () => void;
    __seoulutionMapsReady?: () => void;
  }
}

const apiKey = (import.meta.env?.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();

export function googleAuthFailed(): boolean {
  return authFailed;
}
let status: GoogleStatus = apiKey ? 'LOADING' : 'NO_KEY';
let authFailed = false;
let scriptLoader: Promise<void> | null = null;
let loader: Promise<AutocompleteLibrary> | null = null;
const inFlight = new Map<string, Promise<PlaceSuggestion[]>>();

export function googleStatus(): GoogleStatus {
  return authFailed ? 'FAILED' : status;
}

export type AutocompleteLibrary = {
  AutocompleteSuggestion: Pick<typeof google.maps.places.AutocompleteSuggestion, 'fetchAutocompleteSuggestions'>;
  AutocompleteSessionToken: new () => google.maps.places.AutocompleteSessionToken;
};

// 자동완성 후보 1건. 이름은 공급자 문구 그대로 표시하고, 좌표는 선택 시에만 resolve()로 조회한다.
export type PlaceSuggestion = { placeId: string; mainText: string; secondaryText: string | null; station: boolean; resolve: () => Promise<Place> };

// 검색창 하나의 자동완성 세션. 입력 중 요청과 선택 후 상세 조회를 같은 토큰으로 묶고, 선택하면 새 세션을 시작한다.
export type PlaceSession = { id: number; token: google.maps.places.AutocompleteSessionToken | null };
let sessionCounter = 0;
export function createPlaceSession(): PlaceSession {
  return { id: ++sessionCounter, token: null };
}

// 지도와 장소 검색이 함께 쓰는 Maps JavaScript API 스크립트 로더(한 번만 삽입).
// 스크립트 언어는 첫 로딩 때 정해진다. 검색 결과 언어는 요청마다 language로 지정한다.
export function loadGoogleMaps(language: string): Promise<void> {
  if (!apiKey) return Promise.reject(new GooglePlacesError('NO_KEY', 'Google Maps 키가 설정되지 않았습니다.'));
  if (scriptLoader) return scriptLoader;
  scriptLoader = new Promise<void>((resolve, reject) => {
    if (typeof window.google?.maps?.importLibrary === 'function') return resolve();
    // Google이 키/도메인 인증 실패 시 호출하는 전역 콜백. 키 값은 기록하지 않는다.
    window.gm_authFailure = () => {
      authFailed = true;
      window.dispatchEvent(new Event('seoulution-map-auth-failed'));
      status = 'FAILED';
    };
    const timer = setTimeout(() => reject(new GooglePlacesError('LOAD_FAILED', '지도 스크립트 로딩 시간이 초과되었습니다.')), LOAD_TIMEOUT_MS);
    window.__seoulutionMapsReady = () => {
      clearTimeout(timer);
      resolve();
    };
    const params = new URLSearchParams({
      key: apiKey,
      v: 'weekly',
      loading: 'async',
      language,
      region: 'KR',
      callback: '__seoulutionMapsReady',
    });
    const script = document.createElement('script');
    script.src = 'https://maps.googleapis.com/maps/api/js?' + params.toString();
    script.async = true;
    script.onerror = () => {
      clearTimeout(timer);
      reject(new GooglePlacesError('LOAD_FAILED', '지도 스크립트를 불러오지 못했습니다.'));
    };
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    status = 'FAILED';
    scriptLoader = null; // 다음 사용자 동작에서 다시 시도할 수 있게 한다(자동 재시도 아님).
    throw error;
  });
  return scriptLoader;
}

function loadAutocomplete(language: string): Promise<AutocompleteLibrary> {
  if (loader) return loader;
  loader = loadGoogleMaps(language)
    .then(() => google.maps.importLibrary('places') as Promise<google.maps.PlacesLibrary>)
    .then(({ AutocompleteSuggestion, AutocompleteSessionToken }) => {
      status = 'READY';
      return { AutocompleteSuggestion, AutocompleteSessionToken };
    })
    .catch((error: unknown) => {
      status = 'FAILED';
      loader = null;
      throw error instanceof GooglePlacesError ? error : new GooglePlacesError('LOAD_FAILED', '지도 라이브러리를 초기화하지 못했습니다.');
    });
  return loader;
}

export function toPlace(result: { id?: string | null; displayName?: string | null; location?: { lat(): number; lng(): number } | null }): Place | null {
  const name = result.displayName?.trim();
  const lat = result.location?.lat();
  const lng = result.location?.lng();
  if (!result.id || !name || lat === undefined || lng === undefined) return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { name: name.slice(0, 100), coordinate: { lat, lng }, placeId: result.id, source: 'GOOGLE' };
}

const authError = () => new GooglePlacesError('AUTH_FAILED', 'Google Maps 키 인증에 실패했습니다. 키의 API·도메인 제한을 확인하세요.');

type Prediction = Pick<google.maps.places.PlacePrediction, 'placeId' | 'toPlace'> & {
  text?: { text: string } | null; mainText?: { text: string } | null; secondaryText?: { text: string } | null;
};

export function toSuggestion(prediction: Prediction | null | undefined, station = false): PlaceSuggestion | null {
  if (!prediction?.placeId) return null;
  const mainText = (prediction.mainText?.text ?? prediction.text?.text ?? '').trim();
  if (!mainText) return null;
  const secondaryText = prediction.secondaryText?.text?.trim() || null;
  return {
    placeId: prediction.placeId,
    mainText: mainText.slice(0, 100),
    secondaryText: secondaryText ? secondaryText.slice(0, 100) : null,
    station,
    resolve: async () => {
      try {
        const place = prediction.toPlace(); // 같은 세션 토큰이 상세 조회에 이어진다
        await place.fetchFields({ fields: PLACE_FIELDS });
        const result = toPlace(place);
        if (!result) throw new Error('invalid');
        return result;
      } catch {
        throw authFailed ? authError() : new GooglePlacesError('SEARCH_FAILED', 'Google 장소 정보를 가져오지 못했습니다.');
      }
    },
  };
}

export function suggestGooglePlaces(
  input: string, language: string, session: PlaceSession,
  load: (language: string) => Promise<AutocompleteLibrary> = loadAutocomplete,
): Promise<PlaceSuggestion[]> {
  const text = input.trim();
  const key = `${session.id}\u0000${language}\u0000${text.toLowerCase()}`;
  const pending = inFlight.get(key);
  if (pending) return pending; // 동일 요청의 동시 중복 방지

  const request = load(language)
    .then(async ({ AutocompleteSuggestion, AutocompleteSessionToken }) => {
      if (authFailed) throw authError();
      session.token ??= new AutocompleteSessionToken();
      const fetch = (station: boolean) => AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: text,
        sessionToken: session.token ?? undefined,
        language,
        region: 'kr',
        locationBias: SEOUL_BOUNDS,
        ...(station ? { includedPrimaryTypes: STATION_TYPES } : {}),
      }).then(({ suggestions }) => suggestions
        .map((suggestion) => toSuggestion(suggestion.placePrediction as Prediction | null, station))
        .filter((suggestion): suggestion is PlaceSuggestion => suggestion !== null));
      const [stations, general] = await Promise.allSettled([fetch(true), fetch(false)]);
      if (stations.status === 'rejected' && general.status === 'rejected') {
        if (authFailed) throw authError();
        throw new GooglePlacesError('SEARCH_FAILED', 'Google 장소 검색에 실패했습니다. 잠시 후 다시 시도하세요.');
      }
      // 역 요청만 실패하면 일반 후보만 보여준다(반대도 같음).
      const stationList = stations.status === 'fulfilled' ? stations.value.slice(0, MAX_STATIONS) : [];
      const seen = new Set(stationList.map((suggestion) => suggestion.placeId));
      const generalList = general.status === 'fulfilled'
        ? general.value.filter((suggestion) => !seen.has(suggestion.placeId)).slice(0, MAX_RESULTS)
        : [];
      return [...stationList, ...generalList];
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, request);
  return request;
}
