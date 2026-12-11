# Seoulution · 카메라 기능 + 한국어 카드

팀 앱에서 선택한 대중교통 구간과 촬영한 사진을 보내면, 화면에 바로 표시할 방향 안내와 한국어 도움 카드를 돌려줍니다. 길찾기는 팀 앱이 담당합니다. 이 폴더만 복사해서 기존 화면에 붙일 수 있습니다.

## 화면에서 보여 줄 내용

| 사진에서 확인한 단서 | 앱에서 보여 줄 내용 |
| --- | --- |
| 차내 전광판의 다음 역이 선택 구간의 진행 순서와 일치 | 계속 탑승하거나 다음 역에서 내릴 준비를 하라는 안내 |
| 차내 전광판으로 반대 방향이 확인됨 | 하차할 역과 반대 방면으로 갈아타라는 안내 |
| 승강장 벽면 화살표가 이웃 역을 가리킴 | 화살표 방면과 목적지 방향을 비교한 안내. 차내에서 벽면 표지를 찍었을 때는 열차 진행 방향을 별도로 확인 |
| 출입구에 현재 역명만 보임 | 확인된 장소와 다음으로 볼 표지 안내 |
| 사진이 흐리거나 다음 역·화살표가 불명확함 | 사진에서 읽은 정보와 현재 구간에 맞는 한국어 질문 카드 |
| 버스 정류장 번호가 보임 | 예정된 승차 정류장과 번호 대조. 차량의 운행 방향은 별도 확인 |

## 팀 앱 연결

1. **백엔드 담당**은 이 폴더의 `seoulution_photo` 전체를 서버의 파이썬 import 경로에 복사하고 `requirements.txt`의 의존성을 설치합니다. 기존 FastAPI 앱에 아래 두 줄을 추가합니다.

   ```python
   from seoulution_photo.api import router as photo_card_router
   app.include_router(photo_card_router)
   ```

2. **경로 담당**은 사용자가 선택한 지하철·버스 구간의 승차 지점, 하차 지점, 노선명, 순서가 보존된 전체 정차 목록을 전달합니다. 환승하면 새 구간을 넘깁니다. ODsay의 구간 객체는 아래 헬퍼로 변환할 수 있습니다. 도보 구간에서는 카메라 방향 판정을 호출하지 않습니다.
3. **화면 담당**은 `web/photo-card.mjs`를 복사해 촬영 또는 갤러리의 원본 `File`을 넘깁니다. 사진 아래에 `message`를 표시하고, `card.visible`이 참이면 한국어 카드도 표시합니다. 사진 없이 카드 열기를 눌렀을 때는 `getKoreanCard`를 사용합니다.

```javascript
import {legFromODsay, checkPhoto, getKoreanCard} from "./photo-card.mjs";

const context = {
  leg: legFromODsay(selectedSubPath),
  state: "aboard", // 승강장에서 기다릴 때는 "platform"
  lang: "ko"      // ko, en, ja, zh
};
const result = await checkPhoto(file, context);
showMessage(result.message);
if (result.card.visible) showCard(result.card.ko);

// 사용자가 직접 카드 열기를 눌렀을 때
const card = await getKoreanCard(context);
showCard(card.ko);
```

`selectedSubPath`, `file`, `showMessage`, `showCard`는 팀 앱에서 연결할 값과 화면 함수입니다. 이전 사진의 카드와 메시지는 새 촬영·환승 시 지우세요. 두 요청 함수 모두 세 번째 인자(카드 함수에서는 두 번째 인자)로 `{signal, baseUrl}`을 받을 수 있습니다. 동작하는 브라우저 예시는 `examples/index.html`에 있습니다.

## API 입출력

| 기능 | 요청 |
| --- | --- |
| 사진 판독과 카드 생성 | `POST /api/photo-card/check` · multipart 폼의 `photo`에 JPEG·PNG·WebP 파일(최대 12 MiB), `context`에 아래 JSON을 문자열로 전달 |
| 사진 없이 한국어 카드 열기 | `POST /api/photo-card/card` · 같은 JSON을 요청 본문으로 전달. 응답은 한국어 문장 `ko`와 선택 언어로 된 안내 `prompt` |

```json
{
  "leg": {
    "mode": "subway",
    "line": "2호선",
    "board": "신당",
    "alight": "왕십리",
    "stops": ["신당", "상왕십리", "왕십리"]
  },
  "state": "aboard",
  "lang": "ko"
}
```

구간의 첫·마지막 역이 승하차 지점과 일치해야 합니다. 정차 순서가 없거나 불일치하면 지하철 진행 방향 판정을 보류합니다. 버스는 `mode: "bus"`와 승차 정류장의 5자리 ARS 번호(`stopCode`, 앞자리 0 포함)를 사용합니다. ODsay 응답에 번호가 없으면 팀 경로 모듈에서 확인한 값을 전달하세요.

| 응답 필드 | 용도 |
| --- | --- |
| `status` | `match`·`reverse`는 방향 일치·반대, `unknown`은 확인 보류. 장소는 `placeMatch`·`placeMismatch`, 순환 방면 불일치는 `directionMismatch`, 버스 정류장은 `stopMatch`·`stopMismatch`로 구분 |
| `message`, `messageKo` | 사진 아래에 표시할 사용자 언어 안내와 한국어 안내 |
| `action`, `reason` | 다음 행동과 판정 보류 사유. 하차 후 재탐색은 팀 앱에서 사용자가 하차 지점을 확인한 뒤 실행 |
| `evidence` | 사진에서 구별한 노선, 현재 역, 다음 역, 방면 또는 정류장 번호 |
| `card.visible`, `card.ko`, `card.prompt` | 자동 카드 표시 여부, 주변 사람에게 보여 줄 한국어 질문, 선택 언어로 된 카드 사용 안내 |

## 독립 실행과 재현

Windows에서 압축을 풀고 이 폴더 안에서 실행합니다. 서버와 화면이 같은 주소에서 열립니다.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn demo:app --host 0.0.0.0 --port 4200
```

PC에서는 `http://127.0.0.1:4200`을 엽니다. 휴대폰에서는 같은 Wi-Fi에 연결하고 PC의 LAN 주소와 포트 4200으로 접속합니다. 브라우저의 파일 선택기로 사진을 촬영하거나 갤러리 사진을 고를 수 있습니다. 샘플 화면은 충무로 출발 두 방면을 제공합니다. 기존 앱은 위 API로 다른 구간을 자유롭게 전달할 수 있습니다.

**재현 방법** 충무로 출발, 승강장 상태에서 `examples/chungmuro-line4-photo.jpg`를 선택하세요. 동대문역사문화공원 방면이면 화살표와 경로가 일치하고, 명동 방면으로 바꿔 같은 사진을 다시 선택하면 반대로 안내해야 합니다. 흐린 합성 사진은 한국어 카드 표시를 확인할 때 사용합니다. 공개 사진의 출처와 라이선스는 `examples/CREDITS.md`에 있습니다.

```powershell
$env:SEOULUTION_TEST_REAL_OCR = "1"
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
node --test tests/photo-card.test.mjs
```

## 판독 방식과 키

RapidOCR와 한국어 PP-OCRv5 모델이 텍스트와 위치를 읽습니다. Tesseract는 한글·영문을 보조 판독하고, OpenCV와 Pillow는 화살표와 인접한 역명의 위치 관계를 확인합니다. Windows에서는 기기 OCR도 보조로 사용합니다. 서울 역명·역번호·인접역 데이터와 팀 앱이 전달한 구간 순서를 대조한 뒤 상황별 한국어 문장을 선택합니다.

로컬 판독과 한국어 카드에는 API 키가 필요하지 않습니다. 서버에 `OPENAI_API_KEY`가 설정되어 있으면 사진을 지정된 OpenAI 호환 서비스에 전송해 판독도 수행합니다. 선택 사항으로 `OPENAI_MODEL`과 `OPENAI_BASE_URL`을 지정할 수 있습니다. 이 기능의 요청은 ODsay 길찾기 호출을 추가로 사용하지 않습니다.
