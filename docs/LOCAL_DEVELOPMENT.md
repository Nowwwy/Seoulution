# Seoulution 로컬 실행

Node.js 24와 Python 3.11 기준입니다. 두 PowerShell 창에서 저장소 루트를 기준으로 실행합니다.

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000
```

```powershell
cd frontend
npm install
npm run dev
```

## Google 장소 검색 설정 (선택)

키가 없으면 가상 장소 9곳으로 검색합니다. 실제 장소를 검색하려면 다음을 설정합니다.

1. `frontend/.env.example`을 `frontend/.env.local`로 복사하고 `VITE_GOOGLE_MAPS_API_KEY`에 브라우저용 키를 넣습니다. 이 파일은 커밋되지 않습니다.
2. 키에서 Maps JavaScript API와 Places API (New)가 활성화되어 있어야 합니다. HTTP 리퍼러 제한에 `http://localhost:5173/*`를 추가합니다.
3. Vite는 시작할 때만 환경변수를 읽으므로 `npm run dev`를 다시 시작합니다.

검색은 신규 Places 자동완성(`AutocompleteSuggestion.fetchAutocompleteSuggestions`)으로 후보 문구만 받고, 사용자가 고른 1건만 `fetchFields`로 `id`, `displayName`, `location` 필드를 조회합니다. 서울 범위를 우선하며 입력부터 선택까지 같은 세션 토큰을 쓰고, 선택 후 새 세션을 시작합니다. 입력 후 0.4초가 지나고 2글자 이상일 때 검색하고, 같은 검색어를 동시에 중복 요청하지 않습니다. 키 인증 실패나 로딩 오류가 나면 오류를 표시하고 가상 장소 결과로 대체합니다. Google 결과는 화면에서만 쓰며 백엔드에는 선택한 장소의 이름과 좌표만 보냅니다.

## 백엔드 API 키 설정

ODsay, 서울 열린데이터(일반·지하철), 공공데이터포털, OpenAI 키는 서버 전용입니다. `VITE_` 접두어를 붙이지 않고 `backend/.env`에 넣습니다.

1. `backend/.env.example`을 `backend/.env`로 복사하고 값을 채웁니다. 이 파일은 커밋되지 않습니다. 이미 설정된 시스템 환경변수가 있으면 그 값이 우선합니다.
2. uvicorn을 다시 시작합니다.
3. http://localhost:8000/api/health 의 `providers`에서 각 키의 입력 여부(true/false)를 확인합니다. 키 값은 표시되지 않으며, true는 입력됐다는 뜻일 뿐 유효성 검증 결과가 아닙니다.

백엔드 테스트는 `backend` 폴더에서 `.\.venv\Scripts\python.exe -m unittest discover -s app/tests -t .`로 실행합니다.

## 동작 확인

브라우저에서 http://localhost:5173 을 열고 성수를 검색합니다. 장소를 선택해 길찾기를 실행한 뒤 이탈 위치 입력을 2초 이상 간격으로 세 번 누릅니다. 재탐색 후 목적지가 유지되는지 확인합니다.

경로와 위치는 아직 합성 데이터입니다. 장소는 Google Maps 키가 있으면 Google Places, 없으면 합성 데이터를 사용합니다. 가상 도보 구간은 실제 보행 안내에 사용할 수 없습니다. ODsay, 기기 GPS 및 탑승 방향 검증은 후속 통합 범위입니다.

`npm test`로 거리 계산과 이탈 상태 테스트를, `npm run build`로 타입 검사와 프런트엔드 빌드를 실행합니다.
