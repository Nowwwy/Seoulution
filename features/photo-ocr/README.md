# Seoulution 카메라와 표지 판독

갤럭시 카메라로 찍거나 갤러리에서 선택한 표지를 읽어, 현재 여정의 정차 순서와 비교합니다. 승강장에서는 타야 할 방면을, 차내에서는 다음 역을 근거로 계속 탈지 내릴지 알려 줍니다. 단서가 부족하면 확인할 역과 한국어 질문 카드를 표시합니다.

이 폴더는 카메라 기능을 다른 팀 화면에 연결하기 전에 독립 실행할 수 있는 버전입니다. 여정을 고르고 사진을 올릴 수 있도록 기존 시연 화면과 경로 데이터도 포함합니다.

## 실행

1. Windows에서 이 폴더의 `frontend`를 열고 `npm install`, `npm run build`를 차례로 실행합니다. Node.js 20 LTS 이상과 npm이 필요합니다.
2. 상위 폴더로 돌아와 `Start-Seoulution.cmd`를 실행합니다. Python 3.11 이상이 필요하며 첫 실행은 패키지를 설치합니다.
3. 노트북과 같은 Wi-Fi에 연결한 휴대폰에서 실행 창에 표시된 주소를 엽니다. 표지를 촬영하거나 사진을 선택합니다.

## 코드와 확인 방법

- 사진 입력과 결과 표시 — `frontend/src/components/CheckPanel.jsx`
- 로컬 한국어 OCR과 화살표 판독 — `backend/app/providers/scene_ocr.py`, `diagram_arrow.py`
- 경로 대조와 결과 안내 — `backend/app/service.py`, `backend/app/agents/guide.py`
- 팀 UI에서 참고할 호출 예제 — `frontend/public/integration/check.mjs`
- 연결된 API와 설정 — `사용기술과_API.md`
- 공개 실사진별 결과와 한계 — `Verification.md`
- 테스트 — 백엔드 의존성을 설치한 Python 환경에서 `backend` 폴더로 이동해 `python -m pytest -q`를 실행합니다.

로컬 OCR은 API 키 없이 실행됩니다. 선택적 외부 API 키는 `backend/.env`에 설정합니다.
