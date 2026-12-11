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
| offRoute | 유효한 서로 다른 GPS 측정 2회가 연속으로 경로 밖일 때 표시 |
| recoveryRequired | 잘못된 방향으로 탑승한 뒤 내린 경우. 예정 환승역에 도착한 것으로 처리하지 않음 |

좌표는 모든 모듈에서 **`[경도, 위도]`**, WGS84를 사용합니다. 경로 정보는 메모리에만 두고, 사진과 위치를 `localStorage`에 저장하지 않습니다. 새로고침하면 여정이 초기화됩니다.

## 경로 공급자

프런트엔드는 `createProviders().routes.find(input)`만 호출합니다. 공급자 URL, 인증 키, 원본 응답 형식은 서버 공급자가 담당합니다.

브라우저 → `POST /api/routes` → `server/providers/service.mjs` → `ROUTE_API_URL`

```json
{
  "origin": "명동",
  "destination": "성수",
  "language": "en",
  "originCoordinates": [126.9864, 37.5609],
  "destinationCoordinates": [127.0559, 37.5446]
}
```

`originCoordinates`와 `destinationCoordinates`는 장소 검색 결과를 선택하거나 현재 위치를 사용할 때 보냅니다. 좌표가 있으면 입력 이름보다 우선하며, **있는 경우 origin 이름보다 좌표를 우선**합니다. 실제 서비스 공급자는 현재 위치로부터 목적지까지 실제 보행·대중교통 경로를 조회해야 합니다. 시연 공급자의 직선 복귀 예시를 재사용하지 않습니다.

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
    geometry: Point[]; // 최소 2개. 공급자의 실제 구간 경로
    line?: string;
    color?: string; // #RRGGBB
    expectedNext?: Names[]; // ride에서 필수. 현재 탑승 지점의 진행 방향 다음 역
    oppositeNext?: Names[]; // ride에서 필수. 반대 방향의 다음 역
  }>;
};
```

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

`mountMap(element, state, mode)`는 지도를 그리고 정리 함수를 반환합니다. 실제 서비스에서는 OpenStreetMap 래스터 타일과 실제 공급자가 반환한 경로 좌표를 사용합니다. 확대/축소/이동/경로 맞춤을 지원합니다. 서비스 규모가 커지면 타일 공급자 정책·용량을 확인하고 이 모듈의 공급자를 교체하세요. 지도는 시연에서도 동일한 공급자 타일을 사용하며 시연 경로선은 점선으로 구분합니다. 경로가 없는 초기 화면에서도 지도를 표시합니다.

`createGPS(onPosition, onStatus)`는 브라우저 위치 권한을 사용자 버튼 클릭 시 요청하며 `start/stop`을 제공합니다. HTTPS 또는 localhost에서 실행해야 합니다. 오차 80m 초과 또는 30초 이상 지난 측정은 `uncertain`이며, 유효한 측정에서도 경로선과 150m 이상 떨어진 결과가 연속 2회일 때 이탈 가능성을 알립니다. 지하 위치 수신·기기 GPS·알림 허용은 현장 기기에서 추가 확인해야 합니다.

## 실제 공급자 설정

`ROUTE_API_URL`, `VISION_API_URL`은 위 정규화 규격을 구현한 **HTTPS 서비스의 POST 주소**입니다. 상용 지도 API의 원본 URL을 그대로 넣는 설정이 아닙니다. 선택한 교통·인식 서비스의 원본 응답을 이 규격으로 변환하는 어댑터는 각 담당자가 `server/providers/`에서 구현하거나 별도 서버에 둡니다. 키가 있으면 서버가 `Authorization: Bearer ...` 헤더로만 전달하며 클라이언트에는 노출하지 않습니다.

실제 공급자는 아직 선택·연결되지 않았습니다. 설정을 비워두고 `npm start`를 실행하면 경로/사진 요청에 `503 SERVICE_NOT_CONFIGURED`를 반환합니다. 네트워크 오류는 `503 UPSTREAM_UNAVAILABLE`, 잘못된 입력은 `400`입니다. 실제 응답 검증 실패 또는 `source: demo` 응답은 화면 데이터로 사용하지 않습니다. 브라우저는 사용자의 언어로 오류를 보여줍니다.

타임아웃은 서버 18초, 브라우저 25초입니다. 이미지/정밀 위치/인증 값을 서버 로그에 남기지 않습니다. 외부 공급자의 보관·처리 정책은 공급자를 연결할 때 확인해야 합니다. 현재 Node 서버는 해커톤용 단일 서비스 기반이며, 인터넷 운영 시 인증·요청 제한·공급자 비용 한도는 배포 환경에서 추가해야 합니다.

참고: [MDN Geolocation](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API), [서울시 제공 지하철 노선도](https://english.seoul.go.kr/wp-content/uploads/2025/09/route-map.pdf).

## 길안내 확장

정차 순서, 양쪽 인접역의 확인 근거, 구간 소요 시간, 버스 정류장 번호와 현재 역 판독 필드는 [길안내 확장 규격](GUIDANCE.md)을 따릅니다. 누락된 정보를 추정해 채우지 않습니다. 버스 구간은 `transport: bus`이며 인접역 목록이 없으면 `expectedNext`를 빈 배열로 둘 수 있습니다.

## 통합 여정

실제 ODsay 사용 시 Node 서버는 같은 기기의 HY API에 역 검색, 경로 검색, 재탐색을 전달합니다. 첫 번째 경로와 최대 두 개의 추가 후보를 내려주며, 후보를 바꿀 때 공급자를 다시 호출하지 않습니다. 상세선이 있는 구간은 `geometryParts`에 분리된 좌표열을 담습니다. 지도는 상세선이 없는 구간을 점선으로 표시하고 GPS는 이 점선을 확정 근거로 쓰지 않습니다.

카메라는 현재 선택한 승차 단계의 노선, 승하차 지점, 남은 정차 순서와 탑승 여부를 `/api/photo-card/check`에 전달합니다. 도보와 환승 단계에서는 방향 판독을 시작하지 않습니다. 재탐색 성공이나 후보 변경 시 이전 사진 판독 결과와 여정 진행 상태를 초기화합니다.
