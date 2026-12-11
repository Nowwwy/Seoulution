# Seoulution

2026 서울관광 프롬프톤 Track1 프로젝트입니다.

## 김용성 구현 기능

- **4개 언어 정류장 검색** — 한국어·영어·일본어·중국어로 역명이나 정류장명을 입력하면 출발지·목적지 후보를 보여줍니다.
- **현재 위치와 방향 표시** — 경로를 선택하고 GPS 사용을 허용하면 현재 위치를 갱신하고 휴대폰 나침반으로 바라보는 방향을 지도에 표시합니다. 나침반 값이 없을 때는 이동 중에 확인된 GPS 진행 방향을 사용합니다.
- **경로 이탈 알림과 재설정** — 이탈 알림에서 ‘경로 재설정’을 누르면 현재 위치에서 원래 목적지까지 다시 검색합니다. 알림을 닫으면 기존 경로를 계속 안내합니다.
- **카메라 표지판 방향 판독** — 역 표지판 사진에서 역명·다음 역·방면을 OCR로 읽고 경로의 정차 순서와 대조합니다. 정방향·반대 방향을 구분하고, 근거가 부족하면 기존 한국어 도움카드로 연결합니다.

## 통합 앱 실행

Node.js 24 이상과 Python 3.11 이상을 사용합니다. 저장소 루트에서 실행하면 언어 선택, 지도, 여정 안내, 사진 판독, 한국어 카드가 한 화면 흐름으로 열립니다.

1. `npm run setup:ocr`로 Python 환경과 사진 판독 의존성을 설치합니다.
2. 루트의 `.env.example`을 `.env`로 복사하고 `ODSay_API_KEY`를 입력합니다. 실외 도보 구간에 상세선이 없으면 OpenStreetMap 보행망에서 경로를 조회합니다. 보행 상품 권한이 있고 `ODSAY_PAID_ENABLED=true`이면 ODsay 도보선을 우선합니다. 기존 HY 설정은 `backend/.env`에서도 읽습니다. 같은 변수를 루트와 백엔드에 모두 설정하면 루트 설정을 우선합니다.
3. `npm start`로 통합 앱을 실행하고 노트북에서 `http://localhost:4173`을 엽니다. 휴대폰의 실제 GPS는 이 포트에 연결한 신뢰할 수 있는 HTTPS 주소에서 위치 권한을 허용해 확인합니다.

ODsay 역 검색으로 출발지와 목적지를 선택하면 경로 후보가 표시됩니다. 안내 중에는 선택한 경로의 승차 구간과 정차 순서를 사진 판독에 전달합니다. 카메라 화면에서 판독 결과를 확인하고, 근거가 부족하면 한국어 질문 카드를 보여줄 수 있습니다.

Google 지도를 사용하려면 루트 `.env`에 웹용 `GOOGLE_MAPS_API_KEY`를 설정합니다. 기본 배경지도는 OpenStreetMap입니다. 카카오 장소·시설 검색은 선택 설정인 `KAKAO_REST_API_KEY`를 사용합니다. API 키 없이 화면을 시연하려면 `npm run dev`로 명동 출발 예시 여정을 엽니다.

검사는 `npm run check`와 `npm test`로 실행합니다. HY 지도 화면을 독립적으로 확인하는 절차는 [지도 개발 안내](docs/LOCAL_DEVELOPMENT.md)에 있습니다.

## 구조

- `src/features/navigation/`: 지도, GPS와 경로 이탈 검사
- `src/features/recognition/`: 표지 근거로 방향 판단
- `src/features/mobile/`: 4개 언어, 반응형 화면, 한국어 도움 카드
- `src/shared/`: 위치 이름과 좌표, 경로·판독 응답 규격, 공통 상태
- `src/providers/`: 화면이 사용하는 공급자 인터페이스
- `server/providers/`: 시연과 실제 서비스 공급자 분리
- `src/app.js`: 사용자 동작과 각 모듈을 연결하는 통합 지점

[카메라 통합·실행 가이드](docs/CAMERA-INTEGRATION.md), [주변 도움 시설·색상 가이드](docs/FACILITIES.md), [길안내·질문·방향 확인 가이드](docs/GUIDANCE.md), [지도·검색 배너 가이드](docs/MAP-SCREEN.md), [담당별 작업 가이드](docs/TEAM.md)와 [공유 데이터·API 연결 규격](docs/CONTRACTS.md)을 먼저 확인하세요.

## 브랜치와 역할

| 브랜치 | 용도 / 담당 범위 |
| --- | --- |
| `master` | 검증된 통합 결과와 시연 버전 |
| `develop` | 세 기능을 합치고 확인하는 통합 브랜치 |
| `feature/ui-i18n-korean-card` | UI/UX 초기 디자인, 다국어 화면, 한국어 도움 요청 카드 |
| `feature/maps-navigation-gps` | 지도, 경로 검색과 길찾기, GPS 위치, 이동 경로 이탈과 경로 복구 |
| `feature/photo-ocr` | 사진 입력, 텍스트 인식(OCR), 표지판·전광판 정보 추출 |

담당자는 이름 대신 기능으로 구분합니다. 각 팀원이 자신의 영역에 해당하는 기능 브랜치를 사용합니다.

## 처음 시작하기

```bash
git clone https://github.com/Nowwwy/Seoulution.git
cd Seoulution
git fetch origin
# 아래 예시를 본인의 담당 브랜치로 바꿉니다.
git switch --track origin/feature/ui-i18n-korean-card
```

이미 로컬에 브랜치가 있으면 `git switch <브랜치명>`으로 전환합니다.

## 협업 순서

1. 작업 전 `git status`로 현재 브랜치와 변경 사항을 확인합니다.
2. 담당 기능 브랜치에서 작은 단위로 커밋하고 동일한 원격 브랜치로 push합니다.
3. 기능을 합칠 때 Pull Request의 대상(base)을 `develop`으로 지정합니다.
4. 다른 팀원 1명 이상이 변경 내용과 동작 확인 결과를 검토한 뒤 병합합니다.
5. 통합 동작을 확인한 후 `develop → master` Pull Request로 시연 버전을 반영합니다.

작업 중인 변경 사항을 커밋하거나 별도로 보관한 후에만 최신 통합 내용을 반영합니다.

```bash
git fetch origin
git merge origin/develop
# 충돌이 있으면 해당 파일 담당자와 협의해 해결합니다.
git push -u origin HEAD
```

`master`와 `develop`에는 직접 push하지 않고 PR로 합치는 것을 협업 규칙으로 합니다.
현재 이 규칙은 안내 문서이며 GitHub 브랜치 보호 설정으로 강제되지는 않습니다.
공유 브랜치에서 force push와 타인의 커밋을 덮어쓰는 작업은 피합니다.

## 충돌을 줄이기 위한 합의

- 공통 레이아웃, 의존성 파일, 환경 설정 변경은 먼저 팀에 알립니다.
- 사진 인식 결과와 지도 경로 정보 등 영역 사이의 데이터 형식은 구현 전에 함께 정합니다.
- API 키는 환경 변수로 관리하고 실제 값은 커밋하지 않습니다. 필요한 변수 이름은 `.env.example`로 공유합니다.
- 기획서의 요구사항은 기능 설계의 참고 자료입니다. 제품의 실제 작업 범위는 사용자 요청을 따릅니다. 현재는 로컬 통합 기반을 구현했으며 배포하지 않았습니다.
