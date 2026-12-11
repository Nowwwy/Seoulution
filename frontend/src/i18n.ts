// UI 문구 번역표. 공급자(Google·ODsay)가 반환한 장소명·역명·노선명은 번역하지 않고 그대로 표시한다.
export type Language = 'ko' | 'en' | 'ja' | 'zh-CN';

export const LANGUAGES: { code: Language; label: string }[] = [
  { code: 'ko', label: '한국어' },
  { code: 'en', label: 'English' },
  { code: 'ja', label: '日本語' },
  { code: 'zh-CN', label: '简体中文' },
];

export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.some((language) => language.code === value);
}

export type ErrorCode =
  | 'NO_ROUTE' | 'COMPLIANCE_PENDING' | 'QUOTA_EXCEEDED' | 'PROVIDER_AUTH_FAILED' | 'UPSTREAM_ERROR'
  | 'UPSTREAM_UNAVAILABLE' | 'PROVIDER_NOT_CONFIGURED' | 'INVALID_INPUT'
  | 'STALE_GPS' | 'SERVER_DOWN' | 'SESSION_EXPIRED' | 'NETWORK' | 'BAD_REQUEST' | 'GENERIC';

import type { GpsStatus } from './geolocation.ts';

export type GoogleErrorCode = 'NO_KEY' | 'LOAD_FAILED' | 'AUTH_FAILED' | 'SEARCH_FAILED';

export type Messages = {
  continueButton: string;
  noStations: string;
  secureGps: string;
  laptopGpsLink: string;
  badgeReal: string;
  badgeSimulation: string;
  tagline: string;
  searchHeading: string;
  modeLegend: string;
  modeOdsay: string;
  modeSimulation: string;
  originLabel: string;
  originPlaceholder: string;
  destinationLabel: string;
  destinationPlaceholder: string;
  searchButton: string;
  searching: string;
  noResultsGoogle: string;
  noResultsSynthetic: (names: string) => string;
  syntheticGroup: string;
  virtualTag: string;
  selected: (name: string) => string;
  virtualData: string;
  googleFallback: (reason: string) => string;
  googleErrors: Record<GoogleErrorCode, string>;
  samePlace: string;
  findRoute: string;
  needBoth: string;
  loadingRoute: string;
  reconnecting: string;
  sortRule: string;
  candidates: string;
  candidate: (index: number, summary: string) => string;
  geometryNotice: string;
  routeAttribution: string;
  simulationHeading: (from: string, to: string) => string;
  simulationWalk: string;
  deviationHelp: string;
  offRouteInput: string;
  onRouteInput: string;
  phaseSuspect: string;
  phaseOffRoute: string;
  phaseUncertain: string;
  atOrigin: string;
  walkGap: string;
  waitingFix: string;
  onRoute: string;
  rerouteButton: string;
  noGeometry: string;
  deviationOrigin: string;
  footerPlaces: (googleEnabled: boolean) => string;
  footerRoute: (odsay: boolean) => string;
  footerLocation: (source: 'GPS' | 'SIMULATION' | null) => string;
  termsLink: string;
  privacyLink: string;
  walk: (meters: number | null) => string;
  transfer: string;
  minutes: (value: number) => string;
  subway: (line: string | null, direction: string | null, from: string, to: string) => string;
  bus: (line: string | null, from: string, to: string) => string;
  stops: (count: number, subway: boolean) => string;
  startStop: string;
  endStop: string;
  summary: (minutes: number, transfers: number, fare: string | null) => string;
  stationTag: string;
  currentLocation: string;
  gpsHeading: string;
  gpsStart: string;
  gpsStop: string;
  gpsNotice: string;
  gpsStatus: Record<GpsStatus, string>;
  gpsAccuracy: (meters: number) => string;
  gpsLowAccuracy: string;
  useAsOrigin: string;
  gpsNoDetection: string;
  virtualDisabled: string;
  sourceGps: string;
  sourceVirtual: string;
  modalTitle: string;
  autoReroute: string;
  modalBody: (meters: number) => string;
  modalSafety: string;
  modalUncertainty: string;
  modalReroute: string;
  modalClose: string;
  mapPosition: string;
  mapSimulationLine: string;
  mapLabel: string;
  mapOrigin: string;
  mapDestination: string;
  mapUnavailable: (reason: string) => string;
  mapNotice: string;
  busLine: (number: string | null) => string;
  railLabel: string;
  errors: Record<ErrorCode, string>;
};

const ko: Messages = {
  noStations: "역·정류장 결과가 없어요. 장소나 주소는 검색 버튼을 눌러 확인하세요.",
  secureGps: "이 주소에서는 위치를 받을 수 없어요. 노트북은 localhost, 갤럭시는 HTTPS 주소로 열어 주세요.",
  laptopGpsLink: "노트북에서 위치를 사용할 주소 열기",
  continueButton: '계속',
  badgeReal: '실제 경로',
  badgeSimulation: '시뮬레이션',
  tagline: '출발지와 목적지를 검색해 대중교통 경로를 찾습니다.',
  searchHeading: '출발지와 목적지',
  modeLegend: '경로 종류',
  modeOdsay: '실제 대중교통 경로 (ODsay)',
  modeSimulation: '가상 경로 (70m 이탈 감지 시험)',
  originLabel: '출발지',
  originPlaceholder: '예: 명동',
  destinationLabel: '목적지',
  destinationPlaceholder: '예: 성수',
  searchButton: '검색',
  searching: '검색 중…',
  noResultsGoogle: '검색 결과가 없습니다. 다른 이름으로 검색해 보세요.',
  noResultsSynthetic: (names) => `가상 장소를 찾지 못했습니다. 검색 가능한 가상 장소: ${names}`,
  syntheticGroup: '가상 장소 (Google 좌표 전달 확인 전에도 ODsay 경로 검색 가능)',
  virtualTag: '가상',
  selected: (name) => `선택됨: ${name}`,
  virtualData: '가상 데이터',
  googleFallback: (reason) => `${reason} 아래는 가상 장소 결과입니다.`,
  googleErrors: {
    NO_KEY: 'Google Maps 키가 설정되지 않았습니다.',
    LOAD_FAILED: '지도 스크립트를 불러오지 못했습니다.',
    AUTH_FAILED: 'Google Maps 키 인증에 실패했습니다. 키의 API·도메인 제한을 확인하세요.',
    SEARCH_FAILED: 'Google 장소 검색에 실패했습니다. 잠시 후 다시 시도하세요.',
  },
  samePlace: '출발지와 목적지가 같습니다. 다른 장소를 선택하세요.',
  findRoute: '길찾기',
  needBoth: '출발지와 목적지를 모두 선택하면 길찾기를 할 수 있습니다.',
  loadingRoute: '경로를 검색하고 있습니다.',
  reconnecting: '연결이 잠시 끊겼어요. 연결이 돌아오면 같은 목적지로 다시 찾을게요.',
  sortRule: '정렬 기준: 총 소요시간이 짧은 순 (같으면 환승이 적은 순)',
  candidates: '경로 후보',
  candidate: (index, summary) => `${index}안 · ${summary}`,
  geometryNotice: '실선은 상세 경로, 점선은 두 지점 사이의 방향 참고선이에요. 도보 점선은 실제 골목이나 횡단보도를 안내하지 않아요.',
  routeAttribution: '경로 정보: ODsay',
  simulationHeading: (from, to) => `${from} → ${to} 가상 경로`,
  simulationWalk: '가상 도보 구간',
  deviationHelp: '이탈 확인 버튼을 2초 이상 간격으로 세 번 누르면 재탐색을 시험할 수 있습니다.',
  offRouteInput: '이탈 위치 입력',
  onRouteInput: '경로 위 위치 입력',
  phaseSuspect: '경로 이탈 의심',
  phaseOffRoute: '경로 이탈 확인',
  phaseUncertain: '70m 이탈 기준 근처예요. 다음 위치 측정을 기다리고 있어요.',
  atOrigin: '출발 지점에 있어요.',
  walkGap: 'GPS 위치를 확인했어요. 이 구간은 도보 상세선이 없어 이탈 판정을 잠시 보류해요.',
  waitingFix: "GPS 위치를 기다리고 있어요.",
  onRoute: '경로 위',
  rerouteButton: '기존 목적지까지 재탐색',
  noGeometry: '경로 형상이 없어 이탈을 감지할 수 없습니다.',
  deviationOrigin: '이탈 위치 (가상)',
  footerPlaces: (google) => "장소 검색" + (google ? ' · ODsay / Google' : ' · ODsay / OpenStreetMap'),
  footerRoute: (odsay) => `경로: ${odsay ? 'ODsay' : '가상 데이터'}`,
  footerLocation: (source) => `위치: ${source === 'GPS' ? 'GPS 실측' : source === 'SIMULATION' ? '가상 데이터' : '사용 안 함'}`,
  termsLink: 'Google 지도 이용약관',
  privacyLink: 'Google 개인정보처리방침',
  walk: (meters) => `도보${meters === null ? '' : ` ${Math.round(meters)}m`}`,
  transfer: '환승 이동',
  minutes: (value) => `약 ${value}분`,
  subway: (line, direction, from, to) => `${line ?? '지하철'}${direction ? ` (${direction} 방면)` : ''} ${from} → ${to}`,
  bus: (line, from, to) => `${line ? `${line}번 버스` : '버스'} ${from} → ${to}`,
  stops: (count, subway) => `${count}개 ${subway ? '역' : '정류장'}`,
  startStop: '출발 정류장',
  endStop: '도착 정류장',
  summary: (minutes, transfers, fare) =>
    `약 ${minutes}분 · ${transfers === 0 ? '환승 없음' : `환승 ${transfers}회`}${fare ? ` · ${fare}원` : ''}`,
  stationTag: '지하철역',
  currentLocation: '현재 위치 (GPS)',
  gpsHeading: '내 위치',
  gpsStart: '내 위치 찾기',
  gpsStop: '위치 추적 끄기',
  gpsNotice: "위치 추적을 켜면 이 기기에서 경로 이탈을 확인합니다. 이탈 알림이 뜨면 5초 뒤 현재 위치와 목적지를 경로 서버에 보내 다시 찾습니다. 알림을 닫으면 취소됩니다.",
  gpsStatus: {
    IDLE: '위치 추적이 꺼져 있습니다.',
    REQUESTING: '위치를 확인하는 중입니다…',
    ACTIVE: '위치를 추적하고 있습니다.',
    DENIED: "위치 권한이 꺼져 있어요. 주소창의 사이트 설정에서 위치를 허용한 뒤 다시 눌러 주세요. 갤럭시는 설정 → 앱 → Chrome → 권한 → 위치도 확인해 주세요.",
    UNAVAILABLE: '현재 위치를 받을 수 없습니다. 실외로 이동하거나 잠시 후 다시 확인하세요.',
    TIMEOUT: '위치 확인 시간이 초과되었습니다. 계속 기다리는 중입니다.',
    UNSUPPORTED: '이 브라우저는 위치 기능을 지원하지 않습니다. 출발지를 직접 검색하세요.',
  },
  gpsAccuracy: (meters) => `정확도 약 ±${Math.round(meters)}m`,
  gpsLowAccuracy: "위치 오차가 커요. 경로와 충분히 멀리 떨어져 있을 때만 이탈을 알려드려요.",
  useAsOrigin: '현재 위치를 출발지로',
  gpsNoDetection: '실제 경로(ODsay)는 경로 형상이 없어 위치만 표시하고 자동 이탈 감지는 하지 않습니다.',
  virtualDisabled: 'GPS 추적 중에는 가상 위치 입력을 쓸 수 없습니다(실측과 가상 위치를 섞지 않음).',
  sourceGps: 'GPS 실측',
  sourceVirtual: '가상 위치',
  modalTitle: '경로를 벗어났습니다',
  autoReroute: "5초 뒤 현재 위치에서 같은 목적지까지 다시 찾습니다. 기존 경로를 유지하려면 닫으세요.",
  modalBody: (meters) => `현재 위치가 경로에서 약 ${Math.round(meters)}m 떨어져 있습니다.`,
  modalSafety: '안전한 곳에 멈춘 뒤 주변을 확인하세요.',
  modalUncertainty: 'GPS에는 오차가 있을 수 있습니다.',
  modalReroute: '현재 위치에서 재탐색',
  modalClose: '닫기',
  mapPosition: '현재 위치',
  mapSimulationLine: '점선은 이탈 감지 시험용 가상 경로입니다(실제 도보 경로가 아님).',
  mapLabel: '출발지·목적지 지도',
  mapOrigin: '출발',
  mapDestination: '도착',
  mapUnavailable: (reason) => `${reason} 지도 없이 텍스트 안내로 계속 이용할 수 있습니다.`,
  mapNotice: '점선은 상세 좌표가 없는 구간의 이동 방향이에요.',
  busLine: number => number ? `${number}번 버스` : '버스',
  railLabel: '지하철',
  errors: {
    NO_ROUTE: '대중교통 경로를 찾지 못했습니다. 출발지와 목적지가 너무 가깝거나 대중교통이 없는 구간일 수 있습니다.',
    COMPLIANCE_PENDING: 'Google 장소 좌표를 ODsay 경로 검색에 전달하는 것은 계약 확인 전이라 비활성화되어 있습니다. 가상 장소를 선택하세요.',
    QUOTA_EXCEEDED: '경로 공급자의 호출 한도에 도달했습니다. 잠시 후 다시 시도하세요.',
    PROVIDER_AUTH_FAILED: '경로 공급자 인증에 실패했습니다. 서버의 ODsay 키·플랫폼·IP 설정을 확인하세요.',
    UPSTREAM_ERROR: '경로 공급자가 오류를 반환했습니다.',
    UPSTREAM_UNAVAILABLE: '경로 공급자가 일시적으로 응답하지 않습니다. 잠시 후 다시 시도하세요.',
    PROVIDER_NOT_CONFIGURED: '서버에 ODsay 키가 설정되지 않았습니다.',
    INVALID_INPUT: '요청 형식이 올바르지 않습니다. 출발지와 목적지를 다시 선택하세요.',
    STALE_GPS: "최근 위치를 기다린 뒤 다시 눌러 주세요.",
    SERVER_DOWN: '서버 연결이 잠시 끊겼어요. 잠시 후 다시 시도해 주세요.',
    SESSION_EXPIRED: '시연 접속 시간이 끝났어요. 주소를 다시 열고 로그인해 주세요.',
    NETWORK: '인터넷 연결을 확인하고 다시 시도해 주세요.',
    BAD_REQUEST: '요청 형식이 올바르지 않습니다. 출발지와 목적지를 다시 선택하세요.',
    GENERIC: '경로 요청에 실패했습니다.',
  },
};

const en: Messages = {
  noStations: "No results. Try a station or stop name.",
  secureGps: "This address cannot access location. On the server laptop use localhost. On a phone open the HTTPS link.",
  laptopGpsLink: "Open GPS on the server laptop",
  continueButton: 'Continue',
  badgeReal: 'Live route',
  badgeSimulation: 'Simulation',
  tagline: 'Search for a starting point and a destination to find a public transit route.',
  searchHeading: 'From and to',
  modeLegend: 'Route type',
  modeOdsay: 'Live public transit route (ODsay)',
  modeSimulation: 'Virtual route (70 m off-route test)',
  originLabel: 'From',
  originPlaceholder: 'e.g. Myeongdong',
  destinationLabel: 'To',
  destinationPlaceholder: 'e.g. Seongsu',
  searchButton: 'Search',
  searching: 'Searching…',
  noResultsGoogle: 'No results. Try a different name.',
  noResultsSynthetic: (names) => `No virtual place found. Available virtual places: ${names}`,
  syntheticGroup: 'Virtual places (usable for ODsay routes before Google coordinate use is confirmed)',
  virtualTag: 'virtual',
  selected: (name) => `Selected: ${name}`,
  virtualData: 'virtual data',
  googleFallback: (reason) => `${reason} Showing virtual places below.`,
  googleErrors: {
    NO_KEY: 'No Google Maps key is configured.',
    LOAD_FAILED: 'Could not load the map script.',
    AUTH_FAILED: 'Google Maps key authentication failed. Check the key’s API and domain restrictions.',
    SEARCH_FAILED: 'Google place search failed. Please try again shortly.',
  },
  samePlace: 'The starting point and destination are the same. Choose a different place.',
  findRoute: 'Find route',
  needBoth: 'Select both a starting point and a destination to find a route.',
  loadingRoute: 'Searching for routes.',
  reconnecting: 'Connection interrupted. We’ll retry the same destination when the connection returns.',
  sortRule: 'Sorted by: shortest total time (fewer transfers first if equal)',
  candidates: 'Route options',
  candidate: (index, summary) => `Option ${index} · ${summary}`,
  geometryNotice: 'Solid lines show detailed routes. Dashed lines only indicate direction between points, including walks without street or crossing details.',
  routeAttribution: 'Route data: ODsay',
  simulationHeading: (from, to) => `Virtual route: ${from} → ${to}`,
  simulationWalk: 'Virtual walking segment',
  deviationHelp: 'Press the off-route button three times, at least 2 seconds apart, to test rerouting.',
  offRouteInput: 'Enter off-route position',
  onRouteInput: 'Enter on-route position',
  phaseSuspect: 'Possibly off route',
  phaseOffRoute: 'Off route confirmed',
  phaseUncertain: 'Near the 70 m boundary. Waiting for another location reading.',
  atOrigin: 'At the departure point.',
  walkGap: 'GPS location confirmed. The detailed walking path is unavailable here, so off-route checks are paused.',
  waitingFix: "Waiting for a GPS fix.",
  onRoute: 'On route',
  rerouteButton: 'Reroute to the same destination',
  noGeometry: 'No route shape is available, so off-route detection is not possible.',
  deviationOrigin: 'Off-route position (virtual)',
  footerPlaces: (google) => "Place search" + (google ? ' · ODsay / Google' : ' · ODsay / OpenStreetMap'),
  footerRoute: (odsay) => `Route: ${odsay ? 'ODsay' : 'virtual data'}`,
  footerLocation: (source) => `Location: ${source === 'GPS' ? 'GPS (measured)' : source === 'SIMULATION' ? 'virtual data' : 'not used'}`,
  termsLink: 'Google Maps Terms of Service',
  privacyLink: 'Google Privacy Policy',
  walk: (meters) => `Walk${meters === null ? '' : ` ${Math.round(meters)} m`}`,
  transfer: 'Transfer',
  minutes: (value) => `about ${value} min`,
  subway: (line, direction, from, to) => `${line ?? 'Subway'}${direction ? ` (toward ${direction})` : ''} ${from} → ${to}`,
  bus: (line, from, to) => `${line ? `Bus ${line}` : 'Bus'} ${from} → ${to}`,
  stops: (count, subway) => `${count} ${subway ? (count === 1 ? 'station' : 'stations') : (count === 1 ? 'stop' : 'stops')}`,
  startStop: 'boarding stop',
  endStop: 'alighting stop',
  summary: (minutes, transfers, fare) =>
    `About ${minutes} min · ${transfers === 0 ? 'no transfers' : `${transfers} ${transfers === 1 ? 'transfer' : 'transfers'}`}${fare ? ` · ₩${fare}` : ''}`,
  stationTag: 'Subway station',
  currentLocation: 'Current location (GPS)',
  gpsHeading: 'My location',
  gpsStart: 'Find my location',
  gpsStop: 'Stop location tracking',
  gpsNotice: "While tracking, your device checks distance to the route. Five seconds after an alert, it sends your location and destination to the route service. Close the alert to cancel.",
  gpsStatus: {
    IDLE: 'Location tracking is off.',
    REQUESTING: 'Finding your location…',
    ACTIVE: 'Tracking your location.',
    DENIED: "Allow location in the site settings and try again. On Android also check the browser’s location permission in system settings.",
    UNAVAILABLE: 'Your location is unavailable. Try moving outdoors or check again shortly.',
    TIMEOUT: 'Finding your location timed out. Still waiting.',
    UNSUPPORTED: 'This browser does not support location. Search for a starting point instead.',
  },
  gpsAccuracy: (meters) => `accuracy about ±${Math.round(meters)} m`,
  gpsLowAccuracy: "Location accuracy is low. Alerts require a clear separation from the route.",
  useAsOrigin: 'Use current location as start',
  gpsNoDetection: 'Live routes (ODsay) have no route shape, so only your location is shown and off-route detection is off.',
  virtualDisabled: 'Virtual positions are disabled while GPS is tracking (measured and virtual positions are never mixed).',
  sourceGps: 'GPS (measured)',
  sourceVirtual: 'Virtual position',
  modalTitle: 'You have left the route',
  autoReroute: "In 5 seconds we’ll find a route from here to the same destination. Close to keep this route.",
  modalBody: (meters) => `Your location is about ${Math.round(meters)} m from the route.`,
  modalSafety: 'Stop somewhere safe and check your surroundings.',
  modalUncertainty: 'GPS readings can be inaccurate.',
  modalReroute: 'Reroute from current location',
  modalClose: 'Close',
  mapPosition: 'Current location',
  mapSimulationLine: 'The dashed line is a virtual test route for off-route detection (not a real walking route).',
  mapLabel: 'Map of start and destination',
  mapOrigin: 'Start',
  mapDestination: 'End',
  mapUnavailable: (reason) => `${reason} You can keep using the text directions without the map.`,
  mapNotice: 'Dashed lines show the direction of sections without a detailed path.',
  busLine: number => number ? `Bus ${number}` : 'Bus',
  railLabel: 'Subway',
  errors: {
    NO_ROUTE: 'No public transit route was found. The places may be too close together, or there may be no transit service.',
    COMPLIANCE_PENDING: 'Sending Google place coordinates to ODsay is disabled until the data contract is confirmed. Please choose a virtual place.',
    QUOTA_EXCEEDED: 'The route provider’s request limit was reached. Please try again shortly.',
    PROVIDER_AUTH_FAILED: 'Route provider authentication failed. Check the server’s ODsay key, platform and IP settings.',
    UPSTREAM_ERROR: 'The route provider returned an error.',
    UPSTREAM_UNAVAILABLE: 'The route provider is temporarily unavailable. Please try again shortly.',
    PROVIDER_NOT_CONFIGURED: 'No ODsay key is configured on the server.',
    INVALID_INPUT: 'The request was invalid. Please choose the starting point and destination again.',
    STALE_GPS: "Wait for a fresh GPS fix and retry.",
    SERVER_DOWN: 'The server connection was interrupted. Please try again.',
    SESSION_EXPIRED: 'Your demo session has expired. Reopen the link and sign in.',
    NETWORK: 'Check your internet connection and try again.',
    BAD_REQUEST: 'The request was invalid. Please choose the starting point and destination again.',
    GENERIC: 'The route request failed.',
  },
};

const ja: Messages = {
  noStations: "駅名またはバス停名を入力し直してください。",
  secureGps: "このアドレスでは現在地を取得できません。サーバーのPCではlocalhost、スマートフォンではHTTPSで開いてください。",
  laptopGpsLink: "サーバーのPCで位置情報を使う",
  continueButton: '続ける',
  badgeReal: '実際の経路',
  badgeSimulation: 'シミュレーション',
  tagline: '出発地と目的地を検索して、公共交通機関の経路を探します。',
  searchHeading: '出発地と目的地',
  modeLegend: '経路の種類',
  modeOdsay: '実際の公共交通機関の経路（ODsay）',
  modeSimulation: '仮想経路（70m逸脱検知テスト）',
  originLabel: '出発地',
  originPlaceholder: '例：明洞',
  destinationLabel: '目的地',
  destinationPlaceholder: '例：聖水',
  searchButton: '検索',
  searching: '検索中…',
  noResultsGoogle: '検索結果がありません。別の名前で検索してください。',
  noResultsSynthetic: (names) => `仮想の場所が見つかりません。検索できる仮想の場所：${names}`,
  syntheticGroup: '仮想の場所（Google座標の利用確認前でもODsay経路検索が可能）',
  virtualTag: '仮想',
  selected: (name) => `選択中：${name}`,
  virtualData: '仮想データ',
  googleFallback: (reason) => `${reason} 以下は仮想の場所の結果です。`,
  googleErrors: {
    NO_KEY: 'Google Mapsのキーが設定されていません。',
    LOAD_FAILED: '地図スクリプトを読み込めませんでした。',
    AUTH_FAILED: 'Google Mapsのキー認証に失敗しました。キーのAPI・ドメイン制限を確認してください。',
    SEARCH_FAILED: 'Googleの場所検索に失敗しました。しばらくしてから再度お試しください。',
  },
  samePlace: '出発地と目的地が同じです。別の場所を選択してください。',
  findRoute: '経路検索',
  needBoth: '出発地と目的地の両方を選択すると経路を検索できます。',
  loadingRoute: '経路を検索しています。',
  reconnecting: '接続が途切れました。復旧したら同じ目的地への経路をもう一度検索します。',
  sortRule: '並び順：所要時間の短い順（同じ場合は乗り換えの少ない順）',
  candidates: '経路の候補',
  candidate: (index, summary) => `案${index} · ${summary}`,
  geometryNotice: '実線は詳細経路、破線は地点間の方向です。徒歩の破線には道路や横断歩道の詳細がありません。',
  routeAttribution: '経路情報：ODsay',
  simulationHeading: (from, to) => `${from} → ${to} 仮想経路`,
  simulationWalk: '仮想の徒歩区間',
  deviationHelp: '逸脱ボタンを2秒以上の間隔で3回押すと、再検索を試せます。',
  offRouteInput: '逸脱位置を入力',
  onRouteInput: '経路上の位置を入力',
  phaseSuspect: '経路逸脱の疑い',
  phaseOffRoute: '経路逸脱を確認',
  phaseUncertain: '70mの判定境界付近です。次の測位を待っています。',
  atOrigin: '出発地点にいます。',
  walkGap: '現在地を確認しました。この区間は徒歩経路の詳細がないため、逸脱判定を保留します。',
  waitingFix: "GPS位置情報を待っています。",
  onRoute: '経路上',
  rerouteButton: '同じ目的地まで再検索',
  noGeometry: '経路の形状がないため、逸脱を検知できません。',
  deviationOrigin: '逸脱位置（仮想）',
  footerPlaces: (google) => "場所検索" + (google ? ' · ODsay / Google' : ' · ODsay / OpenStreetMap'),
  footerRoute: (odsay) => `経路：${odsay ? 'ODsay' : '仮想データ'}`,
  footerLocation: (source) => `位置：${source === 'GPS' ? 'GPS実測' : source === 'SIMULATION' ? '仮想データ' : '未使用'}`,
  termsLink: 'Googleマップ利用規約',
  privacyLink: 'Googleプライバシーポリシー',
  walk: (meters) => `徒歩${meters === null ? '' : ` ${Math.round(meters)}m`}`,
  transfer: '乗り換え移動',
  minutes: (value) => `約${value}分`,
  subway: (line, direction, from, to) => `${line ?? '地下鉄'}${direction ? `（${direction}方面）` : ''} ${from} → ${to}`,
  bus: (line, from, to) => `${line ? `${line}番バス` : 'バス'} ${from} → ${to}`,
  stops: (count, subway) => `${count}${subway ? '駅' : '停留所'}`,
  startStop: '乗車停留所',
  endStop: '降車停留所',
  summary: (minutes, transfers, fare) =>
    `約${minutes}分 · ${transfers === 0 ? '乗り換えなし' : `乗り換え${transfers}回`}${fare ? ` · ${fare}ウォン` : ''}`,
  stationTag: '地下鉄駅',
  currentLocation: '現在地（GPS）',
  gpsHeading: '現在地',
  gpsStart: '現在地を取得',
  gpsStop: '位置追跡をオフ',
  gpsNotice: "位置追跡中は端末で経路との距離を確認します。逸脱通知の5秒後に現在地と目的地を送信して再検索します。通知を閉じると中止します。",
  gpsStatus: {
    IDLE: '位置追跡はオフです。',
    REQUESTING: '現在地を確認しています…',
    ACTIVE: '現在地を追跡しています。',
    DENIED: "サイト設定で位置情報を許可して再試行してください。Androidではブラウザの位置情報権限も確認してください。",
    UNAVAILABLE: '現在地を取得できません。屋外に移動するか、しばらくしてから確認してください。',
    TIMEOUT: '現在地の確認がタイムアウトしました。引き続き待機しています。',
    UNSUPPORTED: 'このブラウザは位置情報に対応していません。出発地を検索してください。',
  },
  gpsAccuracy: (meters) => `精度 約±${Math.round(meters)}m`,
  gpsLowAccuracy: "位置誤差が大きいため、経路から十分に離れたときだけ通知します。",
  useAsOrigin: '現在地を出発地にする',
  gpsNoDetection: '実際の経路（ODsay）は経路の形状がないため、位置のみ表示し自動逸脱検知は行いません。',
  virtualDisabled: 'GPS追跡中は仮想位置を入力できません（実測と仮想位置を混ぜません）。',
  sourceGps: 'GPS実測',
  sourceVirtual: '仮想位置',
  modalTitle: '経路から外れました',
  autoReroute: "5秒後に現在地から同じ目的地まで再検索します。今の経路を使う場合は閉じてください。",
  modalBody: (meters) => `現在地は経路から約${Math.round(meters)}m離れています。`,
  modalSafety: '安全な場所で立ち止まり、周囲を確認してください。',
  modalUncertainty: 'GPSには誤差がある場合があります。',
  modalReroute: '現在地から再検索',
  modalClose: '閉じる',
  mapPosition: '現在地',
  mapSimulationLine: '点線は逸脱検知テスト用の仮想経路です（実際の徒歩経路ではありません）。',
  mapLabel: '出発地・目的地の地図',
  mapOrigin: '出発',
  mapDestination: '到着',
  mapUnavailable: (reason) => `${reason} 地図なしでテキスト案内を引き続き利用できます。`,
  mapNotice: '破線は詳細な経路情報がない区間の移動方向を示します。',
  busLine: number => number ? `${number}番バス` : 'バス',
  railLabel: '地下鉄',
  errors: {
    NO_ROUTE: '公共交通機関の経路が見つかりませんでした。出発地と目的地が近すぎるか、公共交通機関のない区間の可能性があります。',
    COMPLIANCE_PENDING: 'Googleの場所座標をODsayの経路検索に渡す機能は、データ契約の確認前のため無効です。仮想の場所を選択してください。',
    QUOTA_EXCEEDED: '経路提供元の呼び出し上限に達しました。しばらくしてから再度お試しください。',
    PROVIDER_AUTH_FAILED: '経路提供元の認証に失敗しました。サーバーのODsayキー・プラットフォーム・IP設定を確認してください。',
    UPSTREAM_ERROR: '経路提供元がエラーを返しました。',
    UPSTREAM_UNAVAILABLE: '経路提供元が一時的に応答しません。しばらくしてから再度お試しください。',
    PROVIDER_NOT_CONFIGURED: 'サーバーにODsayキーが設定されていません。',
    INVALID_INPUT: 'リクエストの形式が正しくありません。出発地と目的地を選び直してください。',
    STALE_GPS: "新しい位置情報を待って再度お試しください。",
    SERVER_DOWN: 'サーバーとの接続が途切れました。もう一度お試しください。',
    SESSION_EXPIRED: 'デモのセッションが終了しました。リンクを開き直してログインしてください。',
    NETWORK: '通信環境を確認してもう一度お試しください。',
    BAD_REQUEST: 'リクエストの形式が正しくありません。出発地と目的地を選び直してください。',
    GENERIC: '経路のリクエストに失敗しました。',
  },
};

const zhCN: Messages = {
  noStations: "没有结果，请尝试车站或公交站名。",
  secureGps: "此地址无法获取定位。服务器电脑请使用 localhost，手机请打开 HTTPS 链接。",
  laptopGpsLink: "在服务器电脑上打开定位",
  continueButton: '继续',
  badgeReal: '实际路线',
  badgeSimulation: '模拟',
  tagline: '搜索出发地和目的地，查找公共交通路线。',
  searchHeading: '出发地和目的地',
  modeLegend: '路线类型',
  modeOdsay: '实际公共交通路线（ODsay）',
  modeSimulation: '虚拟路线（70米偏离检测测试）',
  originLabel: '出发地',
  originPlaceholder: '例如：明洞',
  destinationLabel: '目的地',
  destinationPlaceholder: '例如：圣水',
  searchButton: '搜索',
  searching: '正在搜索…',
  noResultsGoogle: '没有搜索结果。请尝试其他名称。',
  noResultsSynthetic: (names) => `未找到虚拟地点。可搜索的虚拟地点：${names}`,
  syntheticGroup: '虚拟地点（在确认可使用Google坐标前，也可用于ODsay路线搜索）',
  virtualTag: '虚拟',
  selected: (name) => `已选择：${name}`,
  virtualData: '虚拟数据',
  googleFallback: (reason) => `${reason} 以下为虚拟地点结果。`,
  googleErrors: {
    NO_KEY: '未设置Google Maps密钥。',
    LOAD_FAILED: '无法加载地图脚本。',
    AUTH_FAILED: 'Google Maps密钥验证失败。请检查密钥的API和域名限制。',
    SEARCH_FAILED: 'Google地点搜索失败。请稍后再试。',
  },
  samePlace: '出发地和目的地相同。请选择其他地点。',
  findRoute: '查找路线',
  needBoth: '选择出发地和目的地后即可查找路线。',
  loadingRoute: '正在搜索路线。',
  reconnecting: '连接暂时中断。恢复连接后将重新搜索前往同一目的地的路线。',
  sortRule: '排序方式：总用时最短优先（用时相同时换乘少的优先）',
  candidates: '路线方案',
  candidate: (index, summary) => `方案${index} · ${summary}`,
  geometryNotice: '实线为详细路线，虚线仅表示两点之间的方向，无法指示具体街道或人行横道。',
  routeAttribution: '路线信息：ODsay',
  simulationHeading: (from, to) => `${from} → ${to} 虚拟路线`,
  simulationWalk: '虚拟步行路段',
  deviationHelp: '以2秒以上的间隔按三次偏离按钮，即可测试重新规划路线。',
  offRouteInput: '输入偏离位置',
  onRouteInput: '输入路线上的位置',
  phaseSuspect: '疑似偏离路线',
  phaseOffRoute: '已确认偏离路线',
  phaseUncertain: '接近 70 米判断边界，正在等待下一次定位。',
  atOrigin: '位于出发地点。',
  walkGap: '已确认 GPS 位置。此处缺少详细步行路线，暂缓偏离判断。',
  waitingFix: "正在等待 GPS 定位。",
  onRoute: '在路线上',
  rerouteButton: '重新规划到原目的地',
  noGeometry: '没有路线形状，无法检测偏离。',
  deviationOrigin: '偏离位置（虚拟）',
  footerPlaces: (google) => "地点搜索" + (google ? ' · ODsay / Google' : ' · ODsay / OpenStreetMap'),
  footerRoute: (odsay) => `路线：${odsay ? 'ODsay' : '虚拟数据'}`,
  footerLocation: (source) => `位置：${source === 'GPS' ? 'GPS实测' : source === 'SIMULATION' ? '虚拟数据' : '未使用'}`,
  termsLink: 'Google地图服务条款',
  privacyLink: 'Google隐私权政策',
  walk: (meters) => `步行${meters === null ? '' : ` ${Math.round(meters)}米`}`,
  transfer: '换乘移动',
  minutes: (value) => `约${value}分钟`,
  subway: (line, direction, from, to) => `${line ?? '地铁'}${direction ? `（开往${direction}方向）` : ''} ${from} → ${to}`,
  bus: (line, from, to) => `${line ? `${line}路公交` : '公交'} ${from} → ${to}`,
  stops: (count, subway) => `${count}${subway ? '站' : '个站点'}`,
  startStop: '上车站',
  endStop: '下车站',
  summary: (minutes, transfers, fare) =>
    `约${minutes}分钟 · ${transfers === 0 ? '无需换乘' : `换乘${transfers}次`}${fare ? ` · ${fare}韩元` : ''}`,
  stationTag: '地铁站',
  currentLocation: '当前位置（GPS）',
  gpsHeading: '我的位置',
  gpsStart: '获取我的位置',
  gpsStop: '关闭位置跟踪',
  gpsNotice: "开启定位后，设备会检查是否偏离路线。提醒出现 5 秒后会发送当前位置与目的地以重新规划，关闭提醒可取消。",
  gpsStatus: {
    IDLE: '位置跟踪已关闭。',
    REQUESTING: '正在获取位置…',
    ACTIVE: '正在跟踪位置。',
    DENIED: "请在网站设置中允许位置后重试。Android 还需在系统设置中允许浏览器访问位置。",
    UNAVAILABLE: '无法获取当前位置。请移至室外或稍后再试。',
    TIMEOUT: '获取位置超时，仍在等待。',
    UNSUPPORTED: '此浏览器不支持定位功能。请直接搜索出发地。',
  },
  gpsAccuracy: (meters) => `精度约±${Math.round(meters)}米`,
  gpsLowAccuracy: "定位误差较大，仅在明显远离路线时提醒。",
  useAsOrigin: '将当前位置设为出发地',
  gpsNoDetection: '实际路线（ODsay）没有路线形状，因此仅显示位置，不进行自动偏离检测。',
  virtualDisabled: 'GPS跟踪期间无法输入虚拟位置（不混用实测与虚拟位置）。',
  sourceGps: 'GPS实测',
  sourceVirtual: '虚拟位置',
  modalTitle: '您已偏离路线',
  autoReroute: "5 秒后将从当前位置重新规划到原目的地的路线。关闭可保留当前路线。",
  modalBody: (meters) => `当前位置距离路线约${Math.round(meters)}米。`,
  modalSafety: '请在安全的地方停下并确认周围环境。',
  modalUncertainty: 'GPS可能存在误差。',
  modalReroute: '从当前位置重新规划',
  modalClose: '关闭',
  mapPosition: '当前位置',
  mapSimulationLine: '虚线是用于偏离检测测试的虚拟路线（并非实际步行路线）。',
  mapLabel: '出发地和目的地地图',
  mapOrigin: '出发',
  mapDestination: '到达',
  mapUnavailable: (reason) => `${reason} 无需地图也可继续使用文字导航。`,
  mapNotice: '虚线表示缺少详细路线的路段的大致方向。',
  busLine: number => number ? `${number}路公交` : '公交',
  railLabel: '地铁',
  errors: {
    NO_ROUTE: '未找到公共交通路线。出发地和目的地可能太近，或该路段没有公共交通。',
    COMPLIANCE_PENDING: '在确认数据合同前，向ODsay路线搜索传递Google地点坐标的功能已停用。请选择虚拟地点。',
    QUOTA_EXCEEDED: '已达到路线服务商的调用上限。请稍后再试。',
    PROVIDER_AUTH_FAILED: '路线服务商验证失败。请检查服务器的ODsay密钥、平台和IP设置。',
    UPSTREAM_ERROR: '路线服务商返回了错误。',
    UPSTREAM_UNAVAILABLE: '路线服务商暂时无响应。请稍后再试。',
    PROVIDER_NOT_CONFIGURED: '服务器未设置ODsay密钥。',
    INVALID_INPUT: '请求格式不正确。请重新选择出发地和目的地。',
    STALE_GPS: "请等待新的定位后重试。",
    SERVER_DOWN: '服务器连接暂时中断，请重试。',
    SESSION_EXPIRED: '演示会话已结束，请重新打开链接并登录。',
    NETWORK: '请检查网络连接后重试。',
    BAD_REQUEST: '请求格式不正确。请重新选择出发地和目的地。',
    GENERIC: '路线请求失败。',
  },
};

export const MESSAGES: Record<Language, Messages> = { ko, en, ja, 'zh-CN': zhCN };

export function messagesFor(language: Language): Messages {
  return MESSAGES[language];
}
