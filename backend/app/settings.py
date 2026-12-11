"""서버 전용 설정. 키 값은 절대 로그·응답·예외 메시지에 넣지 않는다."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"

# 공급자 이름 → 환경변수 이름 (AGENTS.md 3절, 대소문자 포함 일치)
PROVIDER_KEYS = {
    "odsay": "ODSay_API_KEY",
    "seoulOpenData": "SEOUL_OPEN_DATA_API_KEY",
    "seoulSubway": "SEOUL_SUBWAY_API_KEY",
    "publicData": "PUBLIC_DATA_API_KEY",
    "openai": "OPENAI_API_KEY",
}


def parse_env_file(text: str) -> dict[str, str]:
    """KEY=VALUE 형식만 읽는 최소 파서. 주석·빈 줄·잘못된 줄은 무시한다."""
    values: dict[str, str] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith("export "):
            line = line[len("export "):].lstrip()
        name, _, value = line.partition("=")
        name = name.strip()
        if not name.replace("_", "").isalnum():
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        elif " #" in value:
            value = value.split(" #", 1)[0].rstrip()
        values[name] = value
    return values


def load_env_file(path: Path = ENV_FILE, environ: dict[str, str] | os._Environ[str] = os.environ) -> None:
    """파일 값을 환경변수에 채운다. 이미 설정된 환경변수는 덮어쓰지 않는다."""
    if not path.is_file():
        return
    text = path.read_text(encoding="utf-8-sig")  # 메모장 BOM 허용
    for name, value in parse_env_file(text).items():
        if name not in environ:
            environ[name] = value


def _flag(environ, name: str, default: bool) -> bool:
    value = environ.get(name, "").strip().lower()
    if value in ("1", "true", "yes", "on"):
        return True
    if value in ("0", "false", "no", "off"):
        return False
    return default


def _number(environ, name: str, default: float, minimum: float) -> float:
    try:
        value = float(environ.get(name, ""))
    except ValueError:
        return default
    return value if value >= minimum else default


@dataclass(frozen=True)
class Settings:
    keys: dict[str, str]
    request_timeout_seconds: float
    max_retries: int
    live_api_test_enabled: bool
    odsay_paid_enabled: bool
    # AGENTS.md 2.1·2.2.1: Google Places 좌표를 ODsay에 전달하는 것은 계약 확인 전까지 비활성.
    google_coordinates_to_odsay_confirmed: bool
    odsay_force_ipv4: bool

    def key(self, provider: str) -> str | None:
        value = self.keys.get(provider, "")
        return value or None

    def configured(self) -> dict[str, bool]:
        """키 존재 여부만 반환한다. 존재가 유효함을 뜻하지는 않는다."""
        return {provider: bool(self.keys.get(provider)) for provider in PROVIDER_KEYS}

    def __repr__(self) -> str:  # 실수로 출력해도 키가 드러나지 않게 한다
        return f"Settings(configured={self.configured()})"


def read_settings(environ=os.environ) -> Settings:
    return Settings(
        keys={provider: environ.get(name, "").strip() for provider, name in PROVIDER_KEYS.items()},
        request_timeout_seconds=_number(environ, "API_REQUEST_TIMEOUT_SECONDS", 15, 1),
        max_retries=int(_number(environ, "API_MAX_RETRIES", 2, 0)),
        live_api_test_enabled=_flag(environ, "LIVE_API_TEST_ENABLED", True),
        odsay_paid_enabled=_flag(environ, "ODSAY_PAID_ENABLED", False),
        google_coordinates_to_odsay_confirmed=_flag(environ, "ODSAY_GOOGLE_COORDINATES_CONFIRMED", False),
        odsay_force_ipv4=_flag(environ, "ODSAY_FORCE_IPV4", True),
    )


load_env_file()
settings = read_settings()
