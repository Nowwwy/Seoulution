"""Image analysis agent: turns a sign reading into one clue for the verifier, or a reason the photo
cannot be used. It never decides direction itself."""
from __future__ import annotations

import re
import unicodedata
from typing import Any


def norm(value: Any) -> str:
    s = unicodedata.normalize('NFKC', (value if isinstance(value, str) else '').strip()[:200]).lower()
    s = re.sub(r'(?:\s+station|역)$', '', s)
    return re.sub(r'\s+', '', s)


_SPLIT = re.compile(r'[\s/|,·()\[\]]+')
_HANGUL = re.compile(r'[가-힣]+')


def name_parts(value: Any) -> set[str]:
    """Normalized forms of a sign reading. Seoul signs are bilingual ("명동 Myeongdong", "충무로 Chungmuro"),
    so the Korean part and the Latin part are also candidates. This applies only when the reading looks like
    one name in two scripts (one Korean word, a few Latin words); anything longer must match as a whole, so a
    reading that mentions several stations or carries extra text is never matched by one of its parts."""
    raw = unicodedata.normalize('NFKC', value if isinstance(value, str) else '').strip()[:200]
    if not raw:
        return set()
    whole = norm(raw)
    tokens = [t for t in _SPLIT.split(raw) if t]
    korean = [t for t in tokens if _HANGUL.search(t)]
    latin = [t for t in tokens if not _HANGUL.search(t)]
    if len(korean) > 1 or len(latin) > 3:
        return {whole} if whole else set()
    parts = {whole, *(norm(t) for t in korean)}
    if latin:
        parts.add(norm(' '.join(latin)))
    return {p for p in parts if p}


def name_matches(name: Any, value: Any) -> bool:
    target = norm(name)
    return bool(target) and target in name_parts(value)


_ROUTE = re.compile(r'^[0-9a-z가-힣-]{0,4}\d[0-9a-z가-힣-]{0,4}$', re.I)


def line_conflicts(read: Any, planned: list, bus: bool) -> bool:
    """True only when the sign clearly names other lines. A bus stop sign lists several routes, so one
    listed route that matches is enough; text that is not a route number is ignored for buses."""
    raw = read if isinstance(read, str) else ''
    if not raw.strip():
        return False
    tokens = [t for t in _SPLIT.split(unicodedata.normalize('NFKC', raw)) if t]
    if any(line_matches(line, raw) for line in planned):
        return False
    if any(line_matches(line, t) for line in planned for t in tokens):
        return False
    if bus:
        return bool(tokens) and all(_ROUTE.match(t) for t in tokens)
    return True


def line_matches(left: Any, right: Any) -> bool:
    def label(value):
        s = unicodedata.normalize('NFKC', (value if isinstance(value, str) else '').strip()).lower()
        s = re.sub(r'^(?:수도권|서울|seoul|line)\s*', '', s)
        return re.sub(r'(?:호선|번|line)$', '', s).strip()
    return label(left) != '' and label(left) == label(right)


def interpret(evidence: dict, step: dict, onboard: bool = False) -> dict:
    """Returns {value, reason?, evidence}."""
    kept = {k: evidence.get(k) for k in ('line', 'current', 'next', 'toward', 'stop')}
    wanted = 'stop' if step['type'] == 'bus' else 'next'
    if wanted == 'next' and not onboard and not evidence.get('next') and evidence.get('toward'):
        wanted = 'toward'
    if not evidence.get('clear') or wanted in (evidence.get('unreadable') or []):
        return {'value': '', 'reason': 'unreadable', 'evidence': kept}
    # A current station or line that contradicts the planned segment means the photo is from elsewhere.
    check_board = not (onboard and step.get('railStops') and evidence.get('next'))
    if check_board and step['type'] != 'bus' and evidence.get('current') and not any(
            name_matches(name, evidence['current']) for name in (step.get('from'), step.get('fromKo'), step.get('fromEn'))):
        return {'value': '', 'reason': 'conflict', 'evidence': kept}
    if line_conflicts(evidence.get('line'), [*step['lines'], *step['linesKo']], step['type'] == 'bus'):
        return {'value': '', 'reason': 'conflict', 'evidence': kept}
    value = evidence.get(wanted) or ''
    return {'value': value, 'evidence': kept} if value else {'value': '', 'reason': 'unreadable', 'evidence': kept}
