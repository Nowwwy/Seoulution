"""Harness: checks before a tool runs and before guidance leaves the server."""
from __future__ import annotations

import re
import time
from contextlib import asynccontextmanager
from typing import Any

from .contracts import NEXT, STATUS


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


def enforce(result: dict) -> tuple[dict, bool]:
    """Output invariants. A result that breaks one is downgraded to `unknown` instead of being sent."""
    broken = (
        result.get('status') not in STATUS
        or result.get('next') not in NEXT
        or (result.get('next') == 'alight' and not (result.get('status') == 'reverse' and result.get('onboard') is True))
        or (result.get('status') == 'reverse' and not valid_point(result.get('location')))
        or (result.get('status') == 'stopMismatch' and result.get('stopTarget') and not valid_point(result.get('stopTarget')))
        or (result.get('status') == 'unknown' and not result.get('reason'))
    )
    if not broken:
        return result, False
    rest = {k: v for k, v in result.items() if k not in ('location', 'stopTarget')}
    rest.update(status='unknown', reason='noData', next='card')
    return rest, True


class Metrics:
    """Per-stage timings so a slow answer can be traced. Never stores coordinates, photos or questions."""

    def __init__(self):
        self.stages: dict[str, dict] = {}
        self.counters: dict[str, int] = {}

    @asynccontextmanager
    async def time(self, stage: str):
        started = time.perf_counter()
        try:
            yield
        finally:
            ms = (time.perf_counter() - started) * 1000
            entry = self.stages.setdefault(stage, {'count': 0, 'totalMs': 0.0, 'maxMs': 0.0})
            entry['count'] += 1
            entry['totalMs'] += ms
            entry['maxMs'] = max(entry['maxMs'], ms)

    def count(self, name: str):
        self.counters[name] = self.counters.get(name, 0) + 1

    def snapshot(self) -> dict:
        return {
            'stages': {name: {'count': e['count'], 'avgMs': round(e['totalMs'] / e['count']), 'maxMs': round(e['maxMs'])}
                       for name, e in self.stages.items()},
            'counters': dict(self.counters),
        }


def is_loopback(address: str | None) -> bool:
    return address in ('127.0.0.1', '::1', '::ffff:127.0.0.1', 'testclient')
