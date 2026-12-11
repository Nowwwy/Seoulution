"""Loop step: when the next station cannot be read, offer the two verified neighbours of the boarding
station as choices. Never builds candidates for branches or missing data."""
from __future__ import annotations

from .verifier import verified_sides


async def candidates(step: dict | None, odsay, lang: str) -> list[dict]:
    if not step or step.get('type') != 'subway':
        return []
    sides = await verified_sides(step, odsay, lang)
    if sides.get('reason'):
        return []
    forward, opposite = dict(sides['forward']), sides['opposite']
    if not forward['nameKo']:
        forward['nameKo'] = step.get('nextKo') or ''
    return [
        {'id': forward['id'], 'name': forward['name'] or forward['nameKo'], 'nameKo': forward['nameKo'] or forward['name'], 'side': 'forward'},
        {'id': opposite['id'], 'name': opposite['name'] or opposite['nameKo'], 'nameKo': opposite['nameKo'] or opposite['name'], 'side': 'opposite'},
    ]
