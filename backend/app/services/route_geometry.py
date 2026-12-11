"""Match ODsay section graphics to the selected itinerary without joining gaps."""
import math

from .errors import ApiError


def position(item):
    if not isinstance(item, dict):
        return None
    try:
        x, y = float(item['x']), float(item['y'])
    except (KeyError, TypeError, ValueError):
        return None
    return [x, y] if -180 <= x <= 180 and -90 <= y <= 90 else None


def parts_from(sections, field):
    parts = []
    for section in sections or []:
        line = []
        points = section.get(field) if isinstance(section, dict) else None
        for item in points if isinstance(points, list) else []:
            pt = position(item)
            if pt is None:
                if len(line) >= 2:
                    parts.append(line)
                line = []
            elif not line or line[-1] != pt:
                line.append(pt)
        if len(line) >= 2:
            parts.append(line)
    return parts


def distance(pt, anchor):
    return 111195 * math.hypot((pt[0] - anchor['lng']) * math.cos(math.radians(anchor['lat'])), pt[1] - anchor['lat'])


def attach(leg, parts, source):
    leg.update(geometry={'type': 'MultiLineString', 'coordinates': parts}, geometryStatus='VERIFIED', geometrySource=source)


def match_lanes(legs, lanes):
    # Response order can vary. Require both boarding and alighting ends and the transport class.
    options = []
    for lane in lanes if isinstance(lanes, list) else []:
        if isinstance(lane, dict):
            parts = parts_from(lane.get('section'), 'graphPos')
            if parts:
                raw_type = str(lane.get('type'))
                line_type = int(raw_type) if raw_type.isascii() and raw_type.isdigit() else None
                options.append((str(lane.get('class')), line_type, parts))
    for leg in legs:
        if leg['mode'] == 'WALK' or not (leg['start'] and leg['end']):
            continue
        types = {option['type'] for option in leg.get('lineOptions', []) if option['type'] is not None}
        matches = []
        for i, (kind, line_type, parts) in enumerate(options):
            if kind != ('2' if leg['mode'] == 'SUBWAY' else '1'):
                continue
            if types and line_type is not None and line_type not in types:
                continue
            a, b = parts[0][0], parts[-1][-1]
            for reverse, (first, last) in enumerate(((a, b), (b, a))):
                offsets = distance(first, leg['start']), distance(last, leg['end'])
                if max(offsets) <= 200:
                    matches.append((line_type is None, sum(offsets), i, reverse))
        if matches:
            _, _, i, reverse = min(matches)
            _, line_type, parts = options.pop(i)
            leg['geometryLineType'] = line_type
            attach(leg, [part[::-1] for part in parts[::-1]] if reverse else parts, 'ODSAY_LOAD_LANE')


async def enrich(client, plan, *, walks=False):
    legs = plan['legs']
    obj = plan.pop('_mapObj', None)
    if isinstance(obj, str) and obj.strip():
        tokens = obj.strip().split('@')
        if len(tokens[0].split(':')) == 2:
            tokens = tokens[1:]
        if tokens and all(len(token.split(':')) == 4 for token in tokens):
            try:
                data = await client.get('loadLane', {'mapObject': '0:0@' + '@'.join(tokens)})
                match_lanes(legs, data['result'].get('lane'))
            except ApiError as error:
                plan['geometryError'] = error.code
    walking = []
    for i, leg in enumerate(legs):
        if leg['mode'] != 'WALK':
            continue
        prev = legs[i-1] if i else {}
        following = legs[i+1] if i+1 < len(legs) else {}
        leg['start'] = prev.get('end') if prev else plan['origin']
        leg['end'] = following.get('start') if following else plan['destination']['coordinate']
        start, end = leg['start'], leg['end']
        if not start or not end or start == end or (leg['distanceMeters'] or 0) <= 0:
            continue
        # Station transfers and endpoints already at the station do not require a street exit.
        if (prev.get('mode'), following.get('mode')) != ('SUBWAY', 'SUBWAY') and distance([start['lng'],start['lat']],end) > 35:
            for side, gate in (('start',prev.get('endGate')), ('end',following.get('startGate'))):
                if gate:
                    coord = gate['coordinate']
                    if distance([coord['lng'],coord['lat']],leg[side]) <= 1500:
                        leg[side], leg[side+'GateNo'] = coord, gate['number']
        if leg['start'] != leg['end']:
            walking.append(leg)
    if not walks or not walking:
        return
    coords = ['{lng},{lat}'.format(**l['start']) + ',' + '{lng},{lat}'.format(**l['end']) for l in walking]
    try:
        data = await client.get('searchWalkPathV2', {'loc': '@'.join(coords), 'opt': 'short,reco'})
    except ApiError as error:
        plan['walkGeometryError'] = error.code
        return
    paths = data['result'].get('path')
    if not isinstance(paths, list) or len(paths) != len(walking):
        return
    for leg, path in zip(walking, paths):
        if not isinstance(path, dict) or path.get('hasPathResult') is not True:
            continue
        for key in ('shortest', 'recommend', 'recommended', 'reco'):
            result = path.get(key)
            parts = parts_from(result.get('routes'), 'coordinate') if isinstance(result, dict) else []
            if not parts or max(distance(parts[0][0], leg['start']), distance(parts[-1][-1], leg['end'])) > 100:
                continue
            attach(leg, parts, 'ODSAY_WALK')
            summary = result.get('summary')
            if isinstance(summary, dict):
                meters, seconds = summary.get('distance'), summary.get('duration')
                if isinstance(meters,(int,float)) and math.isfinite(meters) and meters > 0:
                    if plan.get('totalWalkMeters') is not None:
                        plan['totalWalkMeters'] += meters - leg['distanceMeters']
                    leg['distanceMeters'] = meters
                if isinstance(seconds,(int,float)) and 0 < seconds <= 86400:
                    minutes = math.ceil(seconds / 60)
                    if leg['sectionMinutes'] is not None:
                        plan['totalMinutes'] += minutes - leg['sectionMinutes']
                    leg['sectionMinutes'] = minutes
            break
