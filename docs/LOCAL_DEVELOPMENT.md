# HY 지도와 길찾기 실행

Python 3.11 이상과 Node.js 24에서 실행한다. 서버 키는 `backend/.env`의 `ODSay_API_KEY`, Google 브라우저 키는 `frontend/.env.local`의 `VITE_GOOGLE_MAPS_API_KEY`에 넣는다. 두 파일 모두 Git에서 제외한다.

프로젝트 루트에서 PowerShell로 실행한다.

```powershell
python -m venv backend/.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
cd frontend
npm ci
npm run build
cd ../backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 4210
```

노트북은 `http://localhost:4210`, 같은 와이파이의 휴대폰은 `http://노트북의-Wi-Fi-IPv4:4210`으로 접속한다. 주소는 `ipconfig`의 Wi-Fi IPv4 항목에서 확인한다. 학교·행사장의 게스트 네트워크가 기기 간 접속을 막으면 LAN 주소로 접근할 수 없다.

휴대폰의 실제 GPS는 사용자가 신뢰하는 HTTPS 주소와 브라우저 위치 권한이 필요하다. 시연용 도메인의 인증서를 준비했다면 uvicorn에 `--ssl-certfile 인증서경로 --ssl-keyfile 개인키경로`를 추가하거나 HTTPS 리버스 프록시를 사용한다. 인증서가 신뢰되고 주소와 일치해야 한다. 로컬 IP의 일반 HTTP 화면에서는 길찾기와 경로선만 시험할 수 있다.

## 경로와 이탈 판정

1. 언어를 선택하고 출발 및 도착 역·정류장을 검색한다. ODsay 정류장 검색은 별도 Google 설정 없이 동작한다. Google 장소 검색을 사용하지 않을 때 검색 버튼을 누르면 Photon으로 서울 지역의 일반 장소·주소도 조회한다. Photon은 경로 계산에 사용하지 않는다. 기존 개발 환경 설정 `ODSAY_GOOGLE_COORDINATES_CONFIRMED=true`를 쓰는 경우 Google Places의 일반 장소도 선택할 수 있다. 팀의 외부 시연 승인 상태는 API_COMPLIANCE.md에 기록한다.
2. 대중교통 검색과 재탐색은 ODsay의 `searchPubTransPathT`를 호출한다. 추천 후보의 `info.mapObj`로 `loadLane`을 조회한다. 동일한 동시 요청은 공유한다. API 인증·한도 오류는 화면에 표시한다.
3. 같은 교통수단과 양 끝 승하차 위치가 맞는 선만 지도에 실선으로 표시한다. 좌표가 없는 정류장이나 떨어진 노선 조각 사이를 이어 그리지 않는다. 선 조회 실패 시 제공받은 정차 순서를 점선으로 표시할 수 있으며 GPS 판정에서는 제외한다. Google 지도를 로드할 수 없으면 OpenStreetMap 배경 지도를 사용한다.
4. 보행 상품을 사용할 수 있는 키로 `ODSAY_PAID_ENABLED=true`를 설정하면 ODsay 도보 최단 경로를 우선하고 상세선이 없으면 추천 경로를 사용한다. 통합 앱(`npm start`)에서는 상세선이 없는 실외 도보 구간의 양 끝 좌표로 [Valhalla 보행 거리 최단 경로](https://valhalla.github.io/valhalla/api/turn-by-turn/api-reference/)를 요청한다. 승하차역 출입구가 제공되면 실외 도보 구간의 끝점에 반영한다. 최단 경로를 받지 못하면 [기존 OSRM 보행 경로](https://routing.openstreetmap.de/about.html)를 조회한다. 양 끝에서 각각 60m 이내에 연결된 보행 경로만 사용한다. 외부 서비스 조회 실패 또는 역내 환승으로 상세선이 없을 때는 지도에 도보선을 그리지 않는다. GPS 오차를 포함해 출발점에서 35m 이내이면 출발 지점으로 안내한다. 상세선이 없는 도보 구간 내부에서는 GPS 수신 상태와 상세선 누락을 구분해 표시한다.
5. 위치 추적을 켜면 선택한 경로와 GPS 위치 사이의 최단거리를 기기에서 계산한다. GPS 오차 반경을 빼도 70m 이상인 위치를 2초 이상 간격으로 3회 확인하면 알림을 띄운다. 첫 신뢰 가능한 위치가 경로에서 확실히 멀면 한 번에 알린다. 이때 오차를 뺀 거리가 250m 이상이고 오차 반경의 두 배 이상이어야 한다. 오차 30m 초과 측정은 이 조건에서만 사용하며, 1km 초과 오차, 10초가 지난 위치, 중복 위치는 제외한다. 기기가 정지해 있어 위치 변경 알림이 뜸하면 새 측정을 요청한다. 알림 후 오차를 더해도 45m 이내인 위치가 2회 확인되면 복귀한다. 반대편 열차가 같은 선로를 달릴 때의 탑승 방향은 이 거리 기준만으로 판단할 수 없다.
6. 사용자가 이탈 알림에서 경로 재설정을 누르면 마지막 유효 GPS 위치를 출발점으로 기존 목적지까지 다시 요청한다. 성공 시 경로를 바꾸고 실패하면 기존 안내를 유지한다.

## 인증과 네트워크

`/api/health`의 configured 값은 키 입력 여부를 나타낸다. 실제 인증은 역 검색 또는 길찾기로 확인한다. `PROVIDER_AUTH_FAILED`이면 ODsay 콘솔에서 첨부 키가 Server 플랫폼인지와 현재 서버의 **외부 공인 IPv4** 등록 여부를 확인한다. 휴대폰 접속용 사설 IPv4와 구분한다. 시연 와이파이로 변경한 후 다시 확인한다.

## 테스트

`backend`에서 `python -m unittest discover -s app/tests -t .`, `frontend`에서 `npm test`와 `npm run build`를 실행한다.
