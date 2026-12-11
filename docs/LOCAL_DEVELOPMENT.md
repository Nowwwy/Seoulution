# Seoulution 로컬 실행 (길찾기·지도·GPS)

Node.js 24, 의존성 없음. 저장소 루트에서 실행합니다.

```powershell
npm run dev    # 시연 모드: 명동 → 성수 예시 경로, 가상 위치 버튼
npm start      # 서비스 모드: Google 장소 검색 + ODsay 실제 경로
```

브라우저에서 http://localhost:4173 을 엽니다(`PORT`로 변경 가능).

## 키 설정 (`.env`, 커밋되지 않음)

`.env.example`을 `.env`로 복사하고 값을 채웁니다. 키 값을 채팅·로그·커밋에 남기지 않습니다.

| 변수 | 용도 | 위치 |
| --- | --- | --- |
| `ODSay_API_KEY` | ODsay 대중교통 경로 (서버 키, 등록 IP에서만 동작) | 서버 전용 |
| `GOOGLE_MAPS_API_KEY` | Maps JavaScript API + Places API (New) | 브라우저로 전달됨 (`/api/config`) |
| `GOOGLE_MAP_ID` | 고급 마커용 지도 ID (비우면 `DEMO_MAP_ID`) | 브라우저 |
| `ODSAY_GOOGLE_COORDINATES_CONFIRMED` | Google 장소 좌표를 ODsay에 전달 허용 | 계약 확인 후 `true` |
| `ODSAY_GEOMETRY_CONFIRMED` | ODsay 노선 형상(`loadLane`)으로 경로선·이탈 감지 | 계약 확인 후 `true` |

Google 키는 Google Cloud 콘솔에서 **HTTP 리퍼러 제한에 `http://localhost:4173/*`**(실제 접속 주소)를 넣고, API 제한을 Maps JavaScript API·Places API (New)로 둡니다. 리퍼러가 맞지 않으면 장소 검색이 403으로 실패합니다.

ODsay 서버 키는 이 PC의 공인 IPv4를 콘솔에 등록해야 합니다. 서버는 IPv4로 연결합니다(`ODSAY_FORCE_IPV4=true` 기본). 네트워크가 바뀌면 다시 등록합니다.

## 동작 확인

- 서비스 모드: 출발지·목적지에 두 글자 이상 입력 → 목록에서 장소 선택 → 경로 찾기. 요약(소요시간·환승·요금)과 단계가 표시됩니다. 도보 구간은 공급자 형상이 없어 자동 이탈 감지를 하지 않는다고 안내합니다.
- 경로 이탈(시연 모드): 경로 찾기 → 위치 확인의 "시연 조작" → "경로 이탈 위치". 2초 간격 측정 3회가 들어가 이탈이 확정되고 모달이 뜹니다(`시연 위치` 표시). "현재 위치에서 재탐색"을 누르면 목적지를 유지한 새 경로로 바뀝니다. "GPS 불확실"은 판정을 보류합니다.
- 실제 기기 GPS는 HTTPS(또는 해당 기기의 localhost)에서만 동작합니다.

## 테스트

```powershell
npm run check
npm test
```

`tests/navigation.test.mjs`는 70m 경계·정확도·시간 간격·복귀(NAV01~09)와 ODsay 정규화·재시도·중복 방지를 직접 만든 가상 데이터로 검사합니다. 실제 공급자 응답은 fixture로 커밋하지 않습니다.
