# Seoulution

2026 서울관광 프롬프톤 Track1 프로젝트입니다.

## 개발 준비 상태

현재는 3인 협업을 위한 Git 초기 설정 단계입니다. 기술 스택, 폴더 구조, 공통 인터페이스는 기능 개발을 시작할 때 팀과 확정합니다.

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
- 기획서의 요구사항은 기능 설계의 참고 자료입니다. 현재 커밋은 Git 협업 설정만 포함하며 기능 구현이나 배포는 포함하지 않습니다.
