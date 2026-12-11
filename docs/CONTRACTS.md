# 공통 상태와 공급자 연결 규격

이 문서는 세 담당자의 작업 경계를 정의합니다. 계획서는 제품 맥락을 이해하는 참고 자료이며 실제 구현 범위는 이번 사용자 요청을 따릅니다.

## 공유 상태

`src/shared/store.js`의 `createStore()`가 단일 상태를 제공합니다. 화면마다 별도의 탑승 상태나 언어 상태를 만들지 않습니다. `update()`와 `subscribe()`로 변경을 전달합니다.

| 필드 | 의미 |
| --- | --- |
| language | `ko`, `en`, `ja`, `zh`. 언어 설정만 브라우저에 보관 |
| route / stepIndex | 현재 경로와 진행 단계. 경로 교체 시 단계, 판정, 탑승 상태 초기화 |
| boarded | 사용자가 직접 확인한 현재 탑승 여부. OCR로 자동 변경하지 않음 |
| direction | `correct`, `wrong`, `uncertain` 및 판독 근거. 단계 변경 시 초기화 |
| location | 단계 시작/사용자 도착 확인으로 알게 된 위치. 연속 GPS 위치와 구분 |
| gps | 권한·수신 상태와 최신 좌표/정확도/측정 시간 |
| offRoute | 이탈 상태 머신이 `OFF_ROUTE`일 때 true (아래 지도·GPS 참고) |
| deviation | 이탈 판정 상태 `{phase: ON_ROUTE\|SUSPECT\|OFF_ROUTE, count, distance(m), uncertain, eventId}`. 경로·단계 변경 시 초기화 |
| deviationDialog | 이탈 확정 모달 표시 여부. eventId당 한 번 열림 |
| recoveryRequired | 잘못된 방향으로 탑승한 뒤 내린 경우. 예정 환승역에 도착한 것으로 처리하지 않음 |

좌표는 모든 모듈에서 **`[경도, 위도]`**, WGS84를 사용합니다. 경로 정보는 메모리에만 두고, 사진과 위치를 `localStorage`에 저장하지 않습니다. 새로고침하면 여정이 초기화됩니다.

## 경로 공급자

프런트엔드는 `createProviders().routes.find(input)`만 호출합니다. 공급자 URL, 인증 키, 원본 응답 형식은 서버 공급자가 담당합니다.

브라우저 → `POST /api/routes` → `server/providers/service.mjs` → `ODSay_API_KEY`가 있으면 `server/providers/odsay.mjs`(ODsay 대중교통), 없으면 `ROUTE_API_URL`

```json
{
  "origin": "명동",
  "destination": "성수",
  "language": "en",
  "originCoordinates": [126.9864, 37.5609],
  "originSource": "google",
  "destinationCoordinates": [127.0557, 37.5446],
  "destinationSource": "google"
}
```

- `originCoordinates`/`destinationCoordinates`(선택): Google 자동완성에서 고른 장소 또는 재탐색 시 GPS 좌표. ODsay 공급자는 두 좌표가 모두 있어야 경로를 찾습니다(없으면 `400 PLACE_NOT_SELECTED`).
- `originSource`: `google | gps`(기본 `gps`), `destinationSource`: `google`. Google 좌표를 ODsay에 전달하는 것은 계약 확인 대상이라 서버 설정 `ODSAY_GOOGLE_COORDINATES_CONFIRMED=true`일 때만 허용합니다(아니면 `403 COMPLIANCE_PENDING`). `docs/API_COMPLIANCE.md` 참고.

`originCoordinates`는 현재 위치에서 복구할 때만 보내며, **있는 경우 origin 이름보다 좌표를 우선**합니다. 실제 서비스 공급자는 현재 위치로부터 목적지까지 실제 보행·대중교통 경로를 조회해야 합니다. 시연 공급자의 직선 복귀 예시를 재사용하지 않습니다.

정규화된 응답:

```ts
type Language = 'ko' | 'en' | 'ja' | 'zh';
type Names = Record<Language, string>;
type Point = [longitude: number, latitude: number];
type Location = { id: string; name: Names; coordinates: Point };
type Route = {
  id: string;
  source: 'service';
  steps: Array<{
    id: string;
    kind: 'ride' | 'transfer' | 'walk' | 'arrive';
    from: Location;
    to: Location;
    title: Names;
    instruction: Names;
    geometry: Point[] | null; // VERIFIED면 최소 2개의 공급자 실제 구간 형상, 아니면 null
    geometryStatus?: 'VERIFIED' | 'UNAVAILABLE' | 'UNMATCHED'; // 생략 시 VERIFIED. 형상이 없거나 구간과 대응되지 않으면 이탈 자동 감지 안 함
    mode?: 'SUBWAY' | 'BUS'; // ride의 교통수단(ODsay)
    line?: string;
    color?: string; // #RRGGBB
    expectedNext?: Names[]; // ride에서 필수. 현재 탑승 지점의 진행 방향 다음 역
    oppositeNext?: Names[]; // ride에서 필수. 반대 방향의 다음 역
  }>;
  provider?: string; // 예: 'ODsay' (출처 표시)
  summary?: { totalMinutes: number; transfers: number; fare: number | null; selectionRule: string };
};
```

도보 구간은 ODsay 대중교통 결과에 형상이 없어 `geometry: null`, `geometryStatus: 'UNAVAILABLE'`입니다. 직선이나 지도에서 추출한 도로로 대체하지 않습니다. 노선 형상(`loadLane`)은 계약 확인 전이라 `ODSAY_GEOMETRY_CONFIRMED=true`일 때만 붙이며, 탑승 구간과 대응되지 않거나 끊기면 `UNMATCHED`입니다. 반대 방향 다음 역(`oppositeNext`)은 경로 응답에 없으므로 빈 배열로 둡니다.

경로 단계는 시연에서 `ride → transfer → ride → arrive`로 이어집니다. 실서비스 공급자는 도보 등 추가 단계를 반환할 수 있습니다. 현재 구현은 분 단위 소요시간·실시간 열차 도착시간을 추정해서 표시하지 않습니다.

## 사진 판독 공급자

`createProviders().signs.read(input)` → `POST /api/recognize` → `VISION_API_URL`

```json
{
  "image": "data:image/jpeg;base64,...",
  "language": "ja"
}
```

사진은 사용자가 선택 후 확인 버튼을 눌렀을 때 전송합니다. JPG/PNG/WebP, 파일 크기 4MB 이하입니다. 서버 전체 JSON 요청 상한은 7MB입니다. 실제 공급자는 이미지 형식을 검증하고 OCR/시각 모델을 실행하여 아래만 반환합니다.

```json
{
  "text": "다음 역 충무로",
  "nextStops": ["충무로"],
  "confidence": 0.96,
  "context": "onboard"
}
```

`context`는 `platform | onboard | unknown`입니다. `nextStops`에는 관측한 **다음 역**만 넣고, 표지에 적힌 모든 역이나 목적지를 혼합하지 않습니다. 다음 역을 구별할 수 없으면 빈 배열과 `unknown`을 반환합니다. `confidence`는 0~1입니다.

방향 판단은 `src/features/recognition/direction.js`에서 수행합니다. 신뢰도 0.8 미만, 불분명한 문맥, 상반되는 역명, 다음 역 부재는 `uncertain`입니다. 탑승 중에는 차내 표시의 근거만 사용합니다. 노선 번호만으로 방향을 확정하지 않습니다. GPS는 방향 판단을 대신하지 않습니다. 판독 후 이동하거나 다른 역에 도착했으면 새 사진을 확인해야 합니다.

## 지도·GPS

`mountMap(element, state, config)`는 지도를 그리고 정리 함수를 반환합니다. 서비스 모드는 Google Maps JavaScript API 지도에 출발·도착 마커, 현재 위치와 정확도 원, `VERIFIED` 형상이 있는 구간의 경로선만 표시합니다. 지도는 한 번만 만들고 다시 그릴 때 재사용합니다. 브라우저 키는 `GET /api/config`의 `maps.key`로 전달되므로(SDK 특성상 노출) Google 콘솔에서 HTTP 리퍼러·API 제한을 반드시 설정합니다. 시연은 개요도만 표시합니다.

장소 입력은 Google Places 신규 `AutocompleteSuggestion`(지하철역 후보 우선, 400ms debounce, 최소 2글자)을 사용하고, 목록에서 고른 1건만 `id/displayName/location`을 조회해 좌표를 경로 요청에 보냅니다. 결과는 세션 메모리에만 둡니다.

`createGPS(onPosition, onStatus)`는 브라우저 위치 권한을 사용자 버튼 클릭 시 요청하며 `start/stop`을 제공합니다(`enableHighAccuracy`, `maximumAge: 0`, `timeout: 10000`). HTTPS 또는 localhost에서 실행해야 합니다.

이탈 판정은 `measureDeviation(state, position, step, now)`(`src/features/navigation/gps.js`)입니다. 거리는 현재 단계 형상의 모든 선분까지의 최단거리(m)입니다.

| 기준 | 값 |
| --- | --- |
| 이탈 거리 | 70m 이상(포함) |
| 유효 정확도 | 30m 이하 |
| 위치 최대 나이 / 측정 공백 | 10초 / 10초 |
| 인정 측정 최소 간격 | 2초 |
| 이탈 확정 | 유효 측정 연속 3회 (첫 회부터 `SUSPECT`) |
| 복귀 | 45m 이하 연속 2회 |

무효 측정은 미확정 카운터를 초기화하지만 확정된 이탈을 자동 해제하지 않습니다. 형상 없는 구간과 지하철 탑승 중(`boarded` 이고 `mode !== 'BUS'`)은 자동 판정하지 않습니다. 확정 시 모달·진동을 eventId당 한 번 띄우며, 재탐색은 사용자가 버튼을 눌렀을 때만 최신 유효 GPS를 출발지로 목적지·언어를 유지해 요청합니다. GPS 갱신마다 외부 API를 부르지 않습니다. 시연 모드의 위치 버튼은 `SIMULATION` 표시와 함께 같은 규칙으로 측정을 넣습니다.

## 실제 공급자 설정

`ROUTE_API_URL`, `VISION_API_URL`은 위 정규화 규격을 구현한 **HTTPS 서비스의 POST 주소**입니다. 상용 지도 API의 원본 URL을 그대로 넣는 설정이 아닙니다. 선택한 교통·인식 서비스의 원본 응답을 이 규격으로 변환하는 어댑터는 각 담당자가 `server/providers/`에서 구현하거나 별도 서버에 둡니다. 키가 있으면 서버가 `Authorization: Bearer ...` 헤더로만 전달하며 클라이언트에는 노출하지 않습니다.

경로는 ODsay 어댑터(`server/providers/odsay.mjs`)가 연결되어 있습니다: 허용 엔드포인트만 호출, 타임아웃 15초, 네트워크 오류·5xx 최대 2회 재시도(Retry-After 10초 이하만 대기), 429·인증·업무 오류는 재시도하지 않음, 동일 요청 동시 중복 방지. 경로 오류는 `422 NO_ROUTE`, `429 QUOTA_EXCEEDED`(Retry-After 전달), `502 PROVIDER_AUTH_FAILED`, `403 COMPLIANCE_PENDING`입니다. 사진 판독 공급자는 아직 연결되지 않았습니다. 설정을 비워두고 `npm start`를 실행하면 `503 SERVICE_NOT_CONFIGURED`를 반환합니다. 네트워크 오류는 `503 UPSTREAM_UNAVAILABLE`, 잘못된 입력은 `400`입니다. 실제 응답 검증 실패 또는 `source: demo` 응답은 화면 데이터로 사용하지 않습니다. 브라우저는 사용자의 언어로 오류를 보여줍니다.

타임아웃은 서버 18초, 브라우저 25초입니다. 이미지/정밀 위치/인증 값을 서버 로그에 남기지 않습니다. 외부 공급자의 보관·처리 정책은 공급자를 연결할 때 확인해야 합니다. 현재 Node 서버는 해커톤용 단일 서비스 기반이며, 인터넷 운영 시 인증·요청 제한·공급자 비용 한도는 배포 환경에서 추가해야 합니다.

참고: [MDN Geolocation](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API), [서울시 제공 지하철 노선도](https://english.seoul.go.kr/wp-content/uploads/2025/09/route-map.pdf).
