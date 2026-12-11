from __future__ import annotations

import re
from typing import Any




class ApiError(Exception):
    def __init__(self, status: int, reason: str):
        super().__init__(reason)
        self.status = status
        self.reason = reason


def code(status: int, reason: str) -> ApiError:
    return ApiError(status, reason)


def is_num(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and value == value and abs(value) != float('inf')


def valid_point(p: Any) -> bool:
    """Seoul-area rectangle used for every coordinate the server accepts or returns."""
    return (isinstance(p, dict) and is_num(p.get('lat')) and is_num(p.get('lon'))
            and 37.40 <= p['lat'] <= 37.72 and 126.70 <= p['lon'] <= 127.23)


def text(value: Any, limit: int = 200) -> str:
    return value.strip()[:limit] if isinstance(value, str) else ''


_CONTROL = re.compile('[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]')


def evidence_text(value: Any) -> str | None:
    """Text read from a photo is evidence only: no control characters, capped length."""
    if not isinstance(value, str):
        return None
    clean = re.sub(r'\s+', ' ', _CONTROL.sub(' ', value)).strip()
    return clean[:40] if clean else None


IMAGE_PATTERN = re.compile(r'^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$')



def ars(value):
    return re.sub(r"[^0-9]", "", str(value or ""))
