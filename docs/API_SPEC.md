# API 연동 검증 기록

키 값, 요청 URL, 원본 응답은 기록하지 않는다. 상태코드·업무 오류코드·필드 구조만 남긴다.

## 실제 호출 검증 (2026-12-11)

| 공급자 | 기능 | 호출 위치 | 결과 | 비고 |
|---|---|---|---|---|
| Google Maps Platform | Maps JS 로딩 + `Place.searchByText` (`id`, `displayName`, `location`) | 브라우저 (localhost:5173) | 성공 | 결과 1~5건 수신, 서울 범위 우선 동작. 콘솔 오류 없음 |
| Google Maps Platform | Places 자동완성 `AutocompleteSuggestion` + 선택 1건 `fetchFields` (`id`, `displayName`, `location`) — `searchByText`를 대체 | 브라우저 (localhost:5173) | 확인 중 | 지역명 검색 시 `searchByText`가 지역 1건만 반환하는 문제로 전환. 자동완성·상세 조회는 별도 과금 항목 |
| ODsay | `searchPubTransPathT` | 로컬 PC (서버 측) | 성공 (재시도) | 첫 호출은 `ApiKeyAuthFailed`(HTTP 200, code 500). 콘솔 키 설정 수정 후 성공. 합성 좌표(명동 부근→성수 부근)로 경로 14건 |
| ODsay | `loadLane` | 로컬 PC (서버 측) | 성공 | `0:0@` + `mapObj`로 호출. lane 2개(지하철 구간 2개와 대응), 각 section 1개 |
| ODsay | `searchWalkPathV2` (도보 형상) | — | 미검증 | 상품·권한 확인 필요 |
| 서울 열린데이터 일반키 | 미정 | — | 미검증 | 사용할 데이터셋 선택 필요 |
| 서울 열린데이터 지하철키 | 실시간 도착정보 (OA-12764) | — | 미검증 | |
| 공공데이터포털 | 버스 서비스 (승인 목록 확인 필요) | — | 미검증 | |

## 앱 내부 API (Node 서버, 팀 구조)

| Method | Path | 설명 |
|---|---|---|
| GET | /api/config | `{mode, maps: {key, mapId} \| null, routeProvider: 'ODsay' \| null}`. Google 키는 브라우저 SDK용이라 전달됨(리퍼러 제한 필수). 다른 키는 전달하지 않음 |
| POST | /api/routes | `{origin, destination, language, originCoordinates?, originSource?, destinationCoordinates?, destinationSource?}` → 팀 Route 규격(`docs/CONTRACTS.md`). ODsay 키가 있으면 ODsay, 없으면 `ROUTE_API_URL` |

오류 형식: `{error}`. 경로 코드: `PLACE_NOT_SELECTED`(400), `COMPLIANCE_PENDING`(403), `NO_ROUTE`(422), `QUOTA_EXCEEDED`(429, Retry-After), `PROVIDER_AUTH_FAILED`(502), `UPSTREAM_UNAVAILABLE`(503), `SERVICE_NOT_CONFIGURED`(503).

## Node 이식 후 확인 (2026-12-11)

- `POST /api/routes`(서비스 모드, 합성 좌표 성수 부근→명동 부근): ODsay 경로 정상, 21분·환승 1회, 단계 walk→ride→transfer→ride→walk→arrive, 모든 단계 형상 `UNAVAILABLE`(노선 형상 플래그 꺼짐). 값·원본 응답 미기록.
- Google Places 자동완성(localhost:4173): 스크립트 로딩 정상, `AutocompletePlaces` HTTP 403 — 키의 HTTP 리퍼러 제한에 새 주소가 없어서로 추정. 콘솔에서 `http://localhost:4173/*` 추가 후 재확인 필요.

## 실제 호출 이력 메모 (2026-12-11)

- 키 설정 수정 후 `searchPubTransPathT`·`loadLane` 성공 1회.
- 몇 분 뒤 앱 통합 시험과 진단 호출 4회는 모두 `ApiKeyAuthFailed`(HTTP 200). httpx·urllib, IPv4 강제 모두 동일 → 클라이언트·IP 계열 차이가 아님. 원인: 첫 성공 뒤 콘솔 설정을 다시 변경해 등록 상태가 이 PC와 불일치.
- 콘솔 재설정 후 IPv4 호출 성공(경로 14건). 앱 통합(가상 명동역→가상 성수역) 성공, 후보 3개 표시, ODsay 호출 1회.
- **IPv4 고정:** 이 PC는 ODsay에 IPv6로 먼저 연결하며, Windows IPv6 임시 주소가 켜져 있어 IPv6 주소가 주기적으로 바뀐다. 콘솔에는 IPv4만 등록하고 백엔드는 `ODSAY_FORCE_IPV4=true`(기본)로 IPv4 연결한다.
- **현장 체크리스트:** 네트워크가 바뀌면 `curl.exe -s https://api.ipify.org`로 공인 IPv4를 확인해 ODsay 콘솔 서버 키에 등록하고 2~3분 뒤 `/api/routes/search`로 확인한다.

## ODsay 응답 구조 (실제 응답과 대조, 값 미기록)

- `result`: `path[]`, `searchType`, `busCount`, `subwayCount`, `subwayBusCount`, `pointDistance`, `startRadius`, `endRadius`, `outTrafficCheck`
- `path[].pathType`: 1·2·3 값이 나옴 (공식 정의 1 지하철, 2 버스, 3 지하철+버스로 정규화 예정)
- `path[].info`: `totalTime`, `payment`, `totalWalk`, `totalWalkTime`, `busTransitCount`, `subwayTransitCount`, `firstStartStation`, `lastEndStation`, `mapObj` 등
- `info.mapObj`: **`0:0@` 접두어가 없음** → `loadLane` 호출 시 접두어를 붙인다(이미 있으면 중복 금지)
- `subPath[].trafficType`: 1 지하철, 3 도보 확인. 버스(2) subPath 구조는 첫 경로에 없어 미확인
- 지하철 subPath: `lane`, `startName/endName`, `startID/endID`, `startX/Y`, `endX/Y`, `way`, `wayCode`, `door`, `passStopList.stations[]`(`index`, `stationID`, `stationName`, `x`, `y`) 등
- **도보 subPath에는 `distance`, `sectionTime`, `trafficType`만 있고 좌표·형상이 없다.** → 도보 구간은 `geometryStatus=UNAVAILABLE`, 70m 자동 감지 비활성. `searchWalkPathV2` 권한 확인 전까지 직선 등으로 대체하지 않는다
- `loadLane.result`: `lane[]`(`class`, `type`, `section[]`), `boundary`. `section[].graphPos[]`는 `{x, y}` (x=경도, y=위도로 `[lng, lat]` 변환 예정)

## ODsay 인증 실패 확인 항목

- ODsay LAB 콘솔에서 키의 **플랫폼 유형**이 서버(Server)인지 확인한다. 웹(Web) 키는 등록된 URI의 브라우저 요청용이라 FastAPI 서버 호출에 맞지 않는다.
- 서버 키라면 호출하는 PC의 **공인 IP**가 등록되어 있는지 확인한다. 네트워크(와이파이·행사장)가 바뀌면 IP도 바뀐다.
- 키 발급 직후라면 활성화 대기 시간이 있는지, 사용 중인 상품(무료/Flex)에서 해당 API가 허용되는지 확인한다.
- 인증 오류는 자동 재시도하지 않는다. 설정을 고친 뒤 한 번만 다시 호출한다.
