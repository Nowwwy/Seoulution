# Seoulution SBOM (외부 라이브러리·패키지·서비스 목록)

- 기준 브랜치·커밋: `develop` `18bec6e` (2026-12-12)
- 작성일: 2026-12-12
- 범위: 통합 앱(`npm start`)과 함께 실행되는 경로 백엔드(`backend/`), 사진 판독 모듈(`카메라기능+한국어카드/`), `frontend/` 앱. 참고용 모듈 `features/photo-ocr/`는 7절에 따로 적습니다.
- 프로젝트 자체 라이선스: MIT ([LICENSE](LICENSE))

## 1. 요약

| 구분 | 개수 | 라이선스 |
|---|---|---|
| npm 패키지 (`frontend/`) | 75 (직접 9) | MIT 71, BSD-2-Clause 1, BSD-3-Clause 1, ISC 1, Apache-2.0 1 |
| Python 패키지 (OCR·경로 백엔드) | 36 (직접 8) | MIT·BSD·Apache-2.0 계열. 예외: MPL-2.0 2개(`certifi`, `tqdm`) |
| OCR 모델·학습 데이터 | 2종 | Apache-2.0 |
| 데이터·이미지 | 7종 | ODbL 1.0 2종, 공공누리 제1유형, CC BY-SA 4.0, 출처 확인 필요 2종 |
| 데이터 빌드 도구 (앱 실행에는 불필요) | 1종 | BSD-2-Clause |
| 외부 API·서비스 | 10종 | 각 서비스 이용약관 |

**GPL·AGPL 라이선스는 없습니다.** 루트 `package.json`에는 외부 npm 패키지가 없습니다(Node.js 표준 모듈만 사용).

### 주의가 필요한 항목

- **MPL-2.0** (`certifi`, `tqdm`): 파일 단위의 약한 카피레프트입니다. 수정 없이 사용하므로 공개 의무는 없습니다.
- **ODbL 1.0** (`seoul-places.json.gz`, `korea-facilities.json.gz`): OpenStreetMap에서 만든 데이터베이스라 같은 라이선스로 제공하고 출처를 표시해야 합니다. 두 데이터 모두 앱 화면에 출처(© OpenStreetMap contributors)가 표시됩니다. `seoul-places`는 별도 라이선스 파일이 있고, `korea-facilities`는 [docs/FACILITIES.md](docs/FACILITIES.md)에 출처와 라이선스가 적혀 있습니다.
- **CC BY-SA 4.0** (충무로역 표지판 사진): 테스트·예시용 사진 1장입니다. 출처를 표시하고, 이 사진을 바꿔 배포하면 같은 라이선스를 따라야 합니다.
- **출처 확인 필요**: `rail-stations.json.gz`, `city-transit.json.gz`의 원본 데이터 출처가 저장소에 기록되어 있지 않습니다. 담당자 확인 후 4절을 채워야 합니다.

## 2. 실행 환경

| 구성 요소 | 버전 | 라이선스 |
|---|---|---|
| Node.js | 24 이상 (확인 환경 24.18.0) | MIT |
| Python | 3.12 이상 (확인 환경 3.12.10). OCR 의존성 `numpy 2.5.5`가 3.12 이상을 요구합니다. | PSF-2.0 |

## 3. 외부 API·서비스

키는 모두 서버 환경변수(`.env`, `backend/.env`)로 관리하며 저장소에 포함되지 않습니다.

| 서비스 | 용도 | 호출 위치 | 인증 | 사용 조건 |
|---|---|---|---|---|
| ODsay LAB API (`api.odsay.com`) | 대중교통 경로·역 검색 | `server/providers/odsay.mjs`, `backend/app/services/odsay_client.py` | `ODSay_API_KEY` (서버) | ODsay 이용약관 |
| Google Maps JavaScript API · Places API (`maps.googleapis.com`) | 지도 표시, 장소 자동완성 | `src/features/navigation/google*.js` | `GOOGLE_MAPS_API_KEY` (브라우저로 전달되며 허용 주소로 제한) | Google Maps Platform 약관 |
| OpenStreetMap 타일 (`tile.openstreetmap.org`) | 기본 배경 지도 | `src/features/navigation/map.js` | 없음 | ODbL, OSM 타일 이용 정책, 출처 표기 |
| Photon (`photon.komoot.io`) | 장소 검색·역지오코딩 | `server/providers/places.mjs`, `backend/app/routers/places.py` | 없음 | OSM 데이터(ODbL), komoot 공개 API 정책 |
| Valhalla (`valhalla1.openstreetmap.de`) | 도보 경로 | `server/providers/walking.mjs` | 없음 | FOSSGIS 공개 서버 이용 정책 |
| OSRM (`routing.openstreetmap.de`) | 도보 경로(대체) | `server/providers/walking.mjs` | 없음 | FOSSGIS 공개 서버 이용 정책 |
| Kakao Local API (`dapi.kakao.com`) | 장소·주변 시설 검색 (선택) | `server/providers/places.mjs`, `server/providers/facilities.mjs` | `KAKAO_REST_API_KEY` (서버) | Kakao Developers 약관. 현재 키 미설정 |
| OpenAI API (`api.openai.com`) | 사진 판독 보조 (선택). 모델 `gpt-5.4-mini`(기본값, `OPENAI_MODEL`로 변경 가능) | `카메라기능+한국어카드/seoulution_photo/providers/openai.py` | `OPENAI_API_KEY` (서버) | 기본 꺼짐. `PHOTO_OCR_USE_CLOUD=1`일 때만 사용. 현재 키 미설정 |
| 서울 열린데이터광장·공공데이터포털 | 버스 노선·실시간 지하철 도착 | `features/photo-ocr/` (참고용, 통합 앱에서 실행 안 함) | `SEOUL_*`, `PUBLIC_DATA_API_KEY` (서버) | 공공누리 등 각 데이터 이용 조건. HTTP 전용 |
| RapidOCR 모델 저장소 (`modelscope.cn`) | OCR 기본 모델 최초 다운로드 | `rapidocr` 패키지 | 없음 | Apache-2.0 |

## 4. 데이터·이미지·모델

| 항목 | 경로 | 출처 | 라이선스 |
|---|---|---|---|
| 서울 장소 검색 데이터 | `server/providers/seoul-places.json.gz` | OpenStreetMap, BBBike Seoul 추출본(2026-12-05)을 `scripts/build-seoul-places.py`로 가공 | ODbL 1.0 · © OpenStreetMap contributors ([상세](server/providers/seoul-places.LICENSE.md)) |
| 주변 도움 시설 데이터 (약국·병원·파출소·대사관·관광안내소) | `server/providers/korea-facilities.json.gz` | OpenStreetMap, Geofabrik 대한민국 추출본(2026-12-10)을 `scripts/build-facilities.py`로 가공 | ODbL 1.0 · © OpenStreetMap contributors ([상세](docs/FACILITIES.md)) |
| 시작 화면 사진 3장 | `public/images/*.jpg` | 서울관광재단 서울관광아카이브(Visit Seoul): 경복궁, DDP 야경, 남산 설경 | 공공누리 제1유형(출처표시). 앱의 "사진 출처" 화면에 표기 |
| 철도역 데이터 | `카메라기능+한국어카드/seoulution_photo/assets/rail-stations.json.gz` | **확인 필요** | **확인 필요** |
| 대중교통 정류장 데이터 | `features/photo-ocr/backend/data/city-transit.json.gz` | **확인 필요** (통합 앱의 `server/providers/transit-places.mjs`가 사용) | **확인 필요** |
| 충무로역 표지판 사진 | `카메라기능+한국어카드/examples/chungmuro-line4-photo.jpg` 외 1곳 | Wikimedia Commons, 촬영자 LERK(2018-11-24) | CC BY-SA 4.0 ([CREDITS](카메라기능+한국어카드/examples/CREDITS.md)) |
| 합성 표지판 이미지 | `카메라기능+한국어카드/examples/synthetic-*.jpg`, `features/photo-ocr/backend/signs/` | 팀 자체 제작 | 프로젝트 라이선스(MIT) |
| PaddleOCR 한국어 인식 모델 | `카메라기능+한국어카드/seoulution_photo/assets/ocr-models/korean_PP-OCRv5_rec_mobile.onnx` | RapidOCR 배포본(원 저작권 Baidu/PaddleOCR) | Apache-2.0 ([MODEL_LICENSES](카메라기능+한국어카드/seoulution_photo/assets/ocr-models/MODEL_LICENSES.md)) |
| Tesseract 학습 데이터 (eng, kor) | `.../ocr-models/tessdata/*.traineddata` | tesseract-ocr/tessdata_best | Apache-2.0 |

글꼴 파일은 포함하지 않습니다(시스템 글꼴만 지정).

### 데이터 빌드 도구

위 OpenStreetMap 데이터를 다시 만들 때만 쓰는 도구입니다. 앱 실행에는 필요하지 않아 `requirements` 파일에 넣지 않았습니다.

| 패키지 | 버전 | 라이선스 | 사용처 |
|---|---|---|---|
| `osmium` (pyosmium) | 4.x | BSD-2-Clause | `scripts/build-seoul-places.py`, `scripts/build-facilities.py` |

## 5. Python 패키지

기준: `server/ocr-requirements-lock.txt`(고정 버전), `backend/requirements.txt`. 라이선스는 설치된 패키지 메타데이터 기준입니다.

| 패키지 | 버전 | 라이선스 | 사용처 | 의존 |
|---|---|---|---|---|
| `fastapi` | 0.167.0 | MIT | OCR, 경로 백엔드 | 직접 |
| `httpx` | 0.29.0 | BSD-3-Clause | OCR, 경로 백엔드 | 직접 |
| `onnxruntime` | 1.32.0 | MIT | OCR | 직접 |
| `pillow` | 13.0.0 | MIT-CMU | OCR | 직접 |
| `pydantic` | 2.14.4 | MIT | OCR | 직접 |
| `python-multipart` | 0.0.34 | Apache-2.0 | OCR | 직접 |
| `rapidocr` | 3.10.1 | Apache-2.0 | OCR | 직접 |
| `uvicorn` | 0.56.0 | BSD-3-Clause | OCR, 경로 백엔드 | 직접 |
| `annotated-doc` | 0.0.7 | MIT | OCR·백엔드 하위 의존 | 간접 |
| `annotated-types` | 0.8.0 | MIT | OCR·백엔드 하위 의존 | 간접 |
| `anyio` | 4.16.0 | MIT | OCR·백엔드 하위 의존 | 간접 |
| `certifi` | 2026.11.20 | MPL-2.0 | OCR·백엔드 하위 의존 | 간접 |
| `charset-normalizer` | 3.5.3 | MIT | OCR·백엔드 하위 의존 | 간접 |
| `click` | 8.5.1 | BSD-3-Clause | OCR·백엔드 하위 의존 | 간접 |
| `colorlog` | 6.12.0 | MIT | OCR·백엔드 하위 의존 | 간접 |
| `flatbuffers` | 25.12.19 | Apache-2.0 | OCR·백엔드 하위 의존 | 간접 |
| `h11` | 0.16.0 | MIT | OCR·백엔드 하위 의존 | 간접 |
| `httpcore` | 1.0.9 | BSD-3-Clause | OCR·백엔드 하위 의존 | 간접 |
| `idna` | 3.22 | BSD-3-Clause | OCR·백엔드 하위 의존 | 간접 |
| `numpy` | 2.5.5 | BSD-3-Clause AND 0BSD AND MIT AND Zlib AND CC0-1.0 | OCR·백엔드 하위 의존 | 간접 |
| `omegaconf` | 2.4.0 | BSD | OCR·백엔드 하위 의존 | 간접 |
| `opencv-python-headless` | 5.1.0.95 | Apache-2.0 | OCR·백엔드 하위 의존 | 간접 |
| `opentelemetry-api` | 1.46.1 | Apache-2.0 | OCR·백엔드 하위 의존 | 간접 |
| `packaging` | 26.4 | Apache-2.0 OR BSD-2-Clause | OCR·백엔드 하위 의존 | 간접 |
| `protobuf` | 7.37.0 | BSD-3-Clause | OCR·백엔드 하위 의존 | 간접 |
| `pyclipper` | 1.4.0 | MIT | OCR·백엔드 하위 의존 | 간접 |
| `pydantic_core` | 2.50.5 | MIT | OCR·백엔드 하위 의존 | 간접 |
| `PyYAML` | 6.0.4 | MIT | OCR·백엔드 하위 의존 | 간접 |
| `requests` | 2.34.2 | Apache-2.0 | OCR·백엔드 하위 의존 | 간접 |
| `shapely` | 2.2.0 | BSD-3-Clause | OCR·백엔드 하위 의존 | 간접 |
| `six` | 1.17.0 | MIT | OCR·백엔드 하위 의존 | 간접 |
| `starlette` | 1.10.0 | BSD-3-Clause | OCR·백엔드 하위 의존 | 간접 |
| `tqdm` | 4.70.1 | MPL-2.0 AND MIT | OCR·백엔드 하위 의존 | 간접 |
| `typing-inspection` | 0.4.5 | MIT | OCR·백엔드 하위 의존 | 간접 |
| `typing_extensions` | 4.16.0 | PSF-2.0 | OCR·백엔드 하위 의존 | 간접 |
| `urllib3` | 2.8.0 | MIT | OCR·백엔드 하위 의존 | 간접 |

## 6. npm 패키지 (`frontend/`)

기준: `frontend/package-lock.json`.

| 패키지 | 버전 | 라이선스 | 용도 | 의존 |
|---|---|---|---|---|
| `@types/google.maps` | 3.67.1 | MIT | 개발 | 직접 |
| `@types/leaflet` | 1.9.23 | MIT | 개발 | 직접 |
| `@types/react` | 19.3.3 | MIT | 개발 | 직접 |
| `@types/react-dom` | 19.3.0 | MIT | 개발 | 직접 |
| `leaflet` | 1.9.4 | BSD-2-Clause | 런타임 | 직접 |
| `react` | 19.3.1 | MIT | 런타임 | 직접 |
| `react-dom` | 19.3.1 | MIT | 런타임 | 직접 |
| `typescript` | 5.9.3 | Apache-2.0 | 개발 | 직접 |
| `vite` | 7.3.8 | MIT | 개발 | 직접 |
| `@esbuild/aix-ppc64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/android-arm` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/android-arm64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/android-x64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/darwin-arm64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/darwin-x64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/freebsd-arm64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/freebsd-x64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/linux-arm` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/linux-arm64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/linux-ia32` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/linux-loong64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/linux-mips64el` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/linux-ppc64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/linux-riscv64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/linux-s390x` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/linux-x64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/netbsd-arm64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/netbsd-x64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/openbsd-arm64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/openbsd-x64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/openharmony-arm64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/sunos-x64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/win32-arm64` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/win32-ia32` | 0.28.2 | MIT | 개발 | 간접 |
| `@esbuild/win32-x64` | 0.28.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-android-arm-eabi` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-android-arm64` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-android-x64` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-darwin-arm64` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-darwin-x64` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-freebsd-arm64` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-freebsd-x64` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-linux-arm-gnueabihf` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-linux-arm-musleabihf` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-linux-arm64-gnu` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-linux-arm64-musl` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-linux-loong64-gnu` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-linux-loong64-musl` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-linux-ppc64-gnu` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-linux-ppc64-musl` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-linux-riscv64-gnu` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-linux-riscv64-musl` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-linux-s390x-gnu` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-linux-x64-gnu` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-linux-x64-musl` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-openbsd-x64` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-openharmony-arm64` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-win32-arm64-msvc` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-win32-ia32-msvc` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-win32-x64-gnu` | 4.70.2 | MIT | 개발 | 간접 |
| `@rollup/rollup-win32-x64-msvc` | 4.70.2 | MIT | 개발 | 간접 |
| `@types/estree` | 1.0.11 | MIT | 개발 | 간접 |
| `@types/geojson` | 7946.0.16 | MIT | 개발 | 간접 |
| `csstype` | 3.2.4 | MIT | 개발 | 간접 |
| `esbuild` | 0.28.2 | MIT | 개발 | 간접 |
| `fdir` | 6.5.0 | MIT | 개발 | 간접 |
| `fsevents` | 2.3.3 | MIT | 개발 | 간접 |
| `nanoid` | 3.3.20 | MIT | 개발 | 간접 |
| `picocolors` | 1.1.1 | ISC | 개발 | 간접 |
| `picomatch` | 4.0.7 | MIT | 개발 | 간접 |
| `postcss` | 8.5.34 | MIT | 개발 | 간접 |
| `rollup` | 4.70.2 | MIT | 개발 | 간접 |
| `scheduler` | 0.28.0 | MIT | 런타임 | 간접 |
| `source-map-js` | 1.3.0 | BSD-3-Clause | 개발 | 간접 |
| `tinyglobby` | 0.2.17 | MIT | 개발 | 간접 |

## 7. 참고용 모듈 `features/photo-ocr/` 의존성

통합 앱에서는 실행되지 않으며, 이 폴더를 따로 실행할 때만 사용됩니다.

| 구분 | 패키지 | 버전 | 라이선스 |
|---|---|---|---|
| npm | `react`, `react-dom` | 18.3.1 | MIT |
| npm | `jsqr` | 1.4.0 | Apache-2.0 |
| npm (개발) | `vite` | 5.4.11 | MIT |
| npm (개발) | `@vitejs/plugin-react` | 4.3.4 | MIT |
| Python | `fastapi` | 0.115.6 | MIT |
| Python | `uvicorn[standard]` | 0.32.1 | BSD-3-Clause |
| Python | `httpx` | 0.28.1 | BSD-3-Clause |
| Python | `Pillow` | 13.0.0 | MIT-CMU |
| Python | `rapidocr` | 3.10.1 | Apache-2.0 |
| Python | `onnxruntime` | 1.32.0 | MIT |
| Python | `tesserocr` (선택) | 2.13.0 | MIT (Tesseract 엔진은 Apache-2.0) |
| Python (테스트) | `pytest` | 8.3.4 | MIT |
| Python (테스트) | `pytest-asyncio` | 0.24.0 | Apache-2.0 |

이 폴더에는 팀이 직접 만든 MCP 서버(`backend/app/mcp_server.py`, 표준 라이브러리만 사용하는 stdio JSON-RPC)가 있습니다. 외부 MCP 라이브러리는 쓰지 않습니다.

다음 자료는 출처가 저장소에 기록되어 있지 않아 **확인이 필요합니다.**

| 항목 | 경로 |
|---|---|
| 정류장 데모 이미지 | `frontend/public/demo/stop-02150.png`, `stop-02151.png` |
| 앱 아이콘 | `frontend/public/icons/seoulution-192.png`, `seoulution-512.png` |
| 지하철 역·노선 데이터 | `backend/data/seoul_subway.json` (생성 스크립트 `tools/build_subway_data.py`가 저장소에 없음) |
| 환승 출입문 데이터 | `frontend/src/lib/transfer-doors.json` |
| 도보 연결 데이터 | `frontend/src/data/walking.json` |

## 8. AI 도구·MCP 모듈

| 도구 | 제공 | 용도 |
|---|---|---|
| OpenAI Codex | OpenAI | 기능 구현과 테스트 작성(참가신청서 개발계획). 작업 지침 문서 `AGENTS.md`를 코드 주석이 참조하지만 저장소에는 아직 없습니다. |
| Claude Code (Claude 데스크톱 앱) | Anthropic | 저장소 점검, 실행 환경 구성, 문서(LICENSE·README·SBOM) 작성 |
| 내장 브라우저 도구 (Claude 데스크톱 앱) | Anthropic | 로컬 앱 화면 확인 |
| _(팀원별 사용 도구 추가 필요)_ | | |

외부 MCP 모듈은 앱에 포함되지 않습니다. 참고용 모듈 `features/photo-ocr/`에는 팀이 직접 만든 MCP 서버가 있습니다(7절). 이 표에는 개발 중 사용한 도구만 기록합니다. 외부 AI에는 실제 개인정보나 재단 내부자료를 입력하지 않았습니다.

## 9. 갱신 방법

- npm: `frontend/package-lock.json`의 `packages` 항목에서 이름·버전·`license`를 읽습니다.
- Python: `server/ocr-requirements-lock.txt`와 `backend/requirements.txt`의 패키지를 `.venv`에 설치한 뒤 `importlib.metadata`로 라이선스를 읽습니다.
- 패키지·데이터·외부 서비스를 추가하거나 바꾸면 이 문서도 함께 고칩니다.
