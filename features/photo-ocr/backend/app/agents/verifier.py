"""Transit verification agent: compares one clue with the planned stop order.

Returns match / reverse / unknown (subway) or stopMatch / stopMismatch / unknown (bus).
"""
from __future__ import annotations

import re

from ..guard import valid_point
from ..providers.odsay import ars
from .sign_reader import name_matches


def _same(names, value) -> bool:
    return any(name and name_matches(name, value) for name in names)


async def odsay_sides(odsay, step: dict, lang: str) -> list[list[dict]]:
    sides = await odsay.neighbours(step['startId'], lang)
    if lang != 'ko' and any(not s['nameKo'] for side in sides for s in side):
        korean = await odsay.neighbours(step['startId'], 'ko')
        names = {s['id']: s['name'] for side in korean for s in side}
        sides = [[{**s, 'nameKo': s['nameKo'] or names.get(s['id'], '')} for s in side] for side in sides]
    return sides


async def verified_sides(step: dict, stations, lang: str) -> dict:
    """Both sides of the boarding station, only when the pair is unbranched.

    `stations` is either the ODsay provider or an object with `sides(step, lang)` (saved Seoul data first,
    ODsay as fallback)."""
    if step.get('type') != 'subway' or not step.get('startId') or not step.get('nextId'):
        return {'reason': 'noData'}
    sides = await stations.sides(step, lang) if hasattr(stations, 'sides') else await odsay_sides(stations, step, lang)
    if isinstance(sides, dict):
        return {'reason': sides.get('reason') or 'noData'}
    forward = next((i for i, side in enumerate(sides) if any(s['id'] == step['nextId'] for s in side)), -1)
    if forward < 0:
        return {'reason': 'noData'}
    # Only unbranched station pairs support a confident reverse-direction call.
    if any(len(side) != 1 for side in sides):
        return {'reason': 'branch'}
    return {'forward': sides[forward][0], 'opposite': dict(sides[1 - forward][0])}


def station_indices(stops, value):
    return [i for i, stop in enumerate(stops)
            if _same([stop.get('name'), stop.get('nameKo'), stop.get('nameEn')], value)]


async def verify(step: dict, value: str, onboard: bool, odsay, lang: str, current: str = '') -> dict:
    if step['type'] == 'bus':
        # An ARS number verifies a boarding point, never the vehicle or its destination.
        if onboard:
            return {'status': 'unknown', 'reason': 'busOnboard'}
        if not re.fullmatch(r'\d{5}', ars(value)):
            return {'status': 'unknown', 'reason': 'unreadable'}
        if not re.fullmatch(r'\d{5}', step.get('stopCode') or ''):
            return {'status': 'unknown', 'reason': 'noData'}
        if ars(value) == step['stopCode']:
            return {'status': 'stopMatch'}
        result = {'status': 'stopMismatch'}
        if valid_point(step.get('stop')):
            result['stopTarget'] = {**step['stop'], 'name': step['from'], 'nameKo': step['fromKo'], 'ars': step['stopCode']}
        return result
    base = {'expected': {'name': step['next'], 'nameKo': step['nextKo']}} if step.get('nextId') else {}
    if not value:
        return {**base, 'status': 'unknown', 'reason': 'unreadable'}
    stops = step.get('railStops') or []
    positions = station_indices(stops, value) if value else []
    if current and onboard:
        starts = station_indices(stops, current)
        if len(starts) == len(positions) == 1:
            a, b = starts[0], positions[0]
            target = {key: stops[b][key] for key in ('name', 'nameKo')}
            if b == a + 1:
                return {'status': 'match', 'expected': target, 'confirmedPair': True, 'atLegEnd': b == len(stops)-1}
            if b == a - 1 and valid_point(stops[b]['location']):
                return {'status': 'reverse', 'location': {**target, **stops[b]['location']}}
        if starts and positions:
            return {**base, 'status': 'unknown', 'reason': 'pairGap'}
        if not _same([step['from'], step['fromKo'], step.get('fromEn')], current):
            return {**base, 'status': 'unknown', 'reason': 'conflict'}
    if step.get('nextId') and _same([step['next'], step['nextKo'], step.get('nextEn')], value):
        return {**base, 'status': 'match'}
    if len(positions) == 1 and positions[0] > 1 and not current:
        return {**base, 'status': 'unknown', 'reason': 'needCurrent' if onboard else 'laterStop',
                'observedNext': stops[positions[0]]['nameKo']}
    sides = await verified_sides(step, odsay, lang)
    if sides.get('reason'):
        return {**base, 'status': 'unknown', 'reason': sides['reason']}
    forward = sides['forward']
    if _same([forward['name'], forward['nameKo'], forward.get('nameEn')], value):
        return {**base, 'status': 'match'}
    opposite = sides['opposite']
    if not _same([opposite['name'], opposite['nameKo'], opposite.get('nameEn')], value):
        return {**base, 'status': 'unknown', 'reason': 'notAdjacent', 'observedNext': value}
    if not valid_point(opposite.get('location')):
        return {**base, 'status': 'unknown', 'reason': 'noData'}
    return {**base, 'status': 'reverse', 'location': {
        **opposite['location'], 'name': opposite['name'] or opposite['nameKo'], 'nameKo': opposite['nameKo'] or opposite['name']}}
