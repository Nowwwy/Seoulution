"""Find facilities along the remaining part of a single, ordered transit segment."""
from math import hypot
from .guard import valid_point


def ahead_places(places, center, points):
    if len(points) < 2:
        return None
    xy = [((lon - center['lon']) * 88170, (lat - center['lat']) * 111195) for lat, lon in points]

    def project(x, y):
        distance, along, travelled = float('inf'), 0, 0
        for (ax, ay), (bx, by) in zip(xy, xy[1:]):
            dx, dy = bx - ax, by - ay
            length = hypot(dx, dy)
            if length == 0:
                continue
            t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / length ** 2))
            gap = hypot(x - ax - t * dx, y - ay - t * dy)
            if gap < distance:
                distance, along = gap, travelled + t * length
            travelled += length
        return distance, along

    error, current = project(0, 0)
    if error > 150:
        return None
    results = []
    for place in places:
        if valid_point(place):
            gap, at = project((place['lon'] - center['lon']) * 88170, (place['lat'] - center['lat']) * 111195)
            if gap <= 450 and 10 <= at - current <= 4000:
                results.append((at - current, gap, place))
    return [p for _, _, p in sorted(results, key=lambda e: e[:2])]


def search_centers(center, points):
    """Bias one extra lookup down the route so results need not be clustered at the origin."""
    centers = [center]
    if len(points) < 2:
        return centers
    best = None
    for i, ((a, b), (c, d)) in enumerate(zip(points, points[1:])):
        x, y = (b - center['lon']) * 88170, (a - center['lat']) * 111195
        dx, dy = (d - b) * 88170, (c - a) * 111195
        length = hypot(dx, dy)
        if length:
            t = min(1, max(0, -(x * dx + y * dy) / length**2))
            candidate = (hypot(x + t*dx, y + t*dy), i, a + t*(c-a), b + t*(d-b))
            if best is None or candidate[0] < best[0]:
                best = candidate
    if best is None or best[0] > 150:
        return centers
    _, i, lat, lon = best
    remaining = 2000
    for next_lat, next_lon in points[i + 1:]:
        length = hypot((next_lat-lat)*111195, (next_lon-lon)*88170)
        if length >= remaining:
            ratio = remaining/length
            centers.append({'lat': lat+(next_lat-lat)*ratio, 'lon': lon+(next_lon-lon)*ratio})
            break
        remaining -= length
        lat, lon = next_lat, next_lon
    return centers
