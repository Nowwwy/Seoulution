"""Build the Seoul place search snapshot from a BBBike Seoul .osm.pbf extract.

Usage: python scripts/build-seoul-places.py Seoul.osm.pbf
Requires osmium 4.x only when rebuilding. Source: https://download.bbbike.org/osm/bbbike/Seoul/
Data: © OpenStreetMap contributors, https://www.openstreetmap.org/copyright (ODbL 1.0).
"""
import gzip
import json
import sys
from pathlib import Path

import osmium


def names_and_address(tags):
    default = tags.get('name:ko') or tags.get('name')
    if not default or not any(tags.get(key) for key in (
        'tourism', 'amenity', 'leisure', 'shop', 'historic', 'office', 'place', 'building', 'aeroway'
    )):
        return None
    if tags.get('railway') or tags.get('public_transport') or tags.get('highway') == 'bus_stop':
        return None
    # Exclude private residences and unnamed or generic building-only records.
    if tags.get('building') in {'apartments', 'residential', 'house', 'detached', 'dormitory'}:
        if not any(tags.get(key) for key in ('tourism', 'amenity', 'shop', 'historic', 'office')):
            return None
    names = [default, *(tags.get('name:' + lang, '') for lang in ('en', 'ja', 'zh'))]
    aliases = set()
    for key in ('name', 'alt_name', 'short_name', 'official_name', 'name:zh-Hans', 'name:zh-Hant'):
        aliases.update(v.strip() for v in tags.get(key, '').split(';') if v.strip())
    address = ' '.join(filter(None, (tags.get('addr:district'), tags.get('addr:street'), tags.get('addr:housenumber'))))
    return names, sorted(aliases.difference(names)), address


def center(nodes):
    points = [(n.lon, n.lat) for n in nodes if n.location.valid()]
    if not points:
        return None
    xs, ys = zip(*points)
    return ((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2)


def build(source):
    rows = []
    for obj in osmium.FileProcessor(source).with_locations().with_areas():
        if obj.is_relation() or (obj.is_area() and obj.from_way()):
            continue
        info = names_and_address(obj.tags)
        if info is None:
            continue
        if obj.is_node():
            if not obj.location.valid():
                continue
            point, key = (obj.lon, obj.lat), f'n{obj.id}'
        elif obj.is_way():
            point, key = center(obj.nodes), f'w{obj.id}'
        elif obj.is_area():
            point, key = center(n for ring in obj.outer_rings() for n in ring), f'r{obj.orig_id()}'
        else:
            continue
        if point and 126.76 <= point[0] <= 127.19 and 37.41 <= point[1] <= 37.72:
            names, aliases, address = info
            rows.append([key, round(point[0], 6), round(point[1], 6), names, aliases, address])
    return sorted(rows)


if __name__ == '__main__':
    rows = build(sys.argv[1])
    target = Path(__file__).resolve().parents[1] / 'server/providers/seoul-places.json.gz'
    content = json.dumps(rows, ensure_ascii=False, separators=(',', ':')).encode()
    target.write_bytes(gzip.compress(content, compresslevel=9, mtime=0))
    print(f'{len(rows)} places, {target.stat().st_size} bytes')
