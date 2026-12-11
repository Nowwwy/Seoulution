"""Build the nearby facility index. Requires pyosmium 4.
Run from the directory containing Geofabrik's south-korea-latest.osm.pbf:
python path/to/scripts/build-facilities.py south-korea-latest.osm.pbf
"""
import gzip
import json
from pathlib import Path
import sys

import osmium


def category(tags, name):
    amenity, health = tags.get('amenity'), tags.get('healthcare')
    if amenity == 'pharmacy' or health == 'pharmacy':
        return 'pharmacy'
    if amenity == 'hospital' or health == 'hospital':
        return 'hospital'
    if amenity == 'police' and any(label in name for label in ('파출소', '지구대', '치안센터')):
        return 'police'
    if tags.get('diplomatic') == 'embassy' or (amenity == 'embassy' and not tags.get('diplomatic') and '영사관' not in name and '관저' not in name):
        return 'embassy'
    if tags.get('tourism') == 'information':
        subtype = tags.get('information')
        if subtype in ('office', 'visitor_centre', 'visitor_center') or (
            subtype is None and any(label in name.lower() for label in ('안내소','관광안내','관광정보','tourist information'))
        ):
            return 'tourist'
    return None


def midpoint(nodes):
    coords = [(n.lon, n.lat) for n in nodes if n.location.valid()]
    if not coords:
        return None
    xs, ys = zip(*coords)
    return (min(xs) + max(xs))/2, (min(ys) + max(ys))/2


def build(source):
    result = {k: [] for k in ('tourist','police','hospital','pharmacy','embassy')}
    stream = osmium.FileProcessor(source).with_locations().with_areas()
    stream = stream.with_filter(osmium.filter.KeyFilter('amenity', 'healthcare', 'diplomatic', 'tourism'))
    for obj in stream:
        if obj.is_relation() or (obj.is_area() and obj.from_way()):
            continue
        tags = obj.tags
        name = tags.get('name:ko') or tags.get('name') or tags.get('name:en')
        if not name or any(tags.get(key) == 'yes' for key in ('disused','abandoned','demolished')):
            continue
        group = category(tags, name)
        if group is None:
            continue
        if obj.is_node() and obj.location.valid():
            key, point = f'n{obj.id}', (obj.lon, obj.lat)
        elif obj.is_way():
            key, point = f'w{obj.id}', midpoint(obj.nodes)
        elif obj.is_area():
            key, point = f'r{obj.orig_id()}', midpoint(n for ring in obj.outer_rings() for n in ring)
        else:
            continue
        if point is None:
            continue
        address = tags.get('addr:full', '')
        if not address and tags.get('addr:street'):
            address = ' '.join(filter(None, (tags.get('addr:city'), tags.get('addr:district'), tags.get('addr:street'), tags.get('addr:housenumber'))))
        result[group].append(dict(id='osm:'+key, name=name, coordinates=[round(v,6) for v in point], address=address))
    for group in result.values():
        group.sort(key=lambda entry: entry['id'])
    return result


if __name__ == '__main__':
    result = build(sys.argv[1])
    out = Path(__file__).resolve().parents[1] / 'server/providers/korea-facilities.json.gz'
    out.write_bytes(gzip.compress(json.dumps(result,ensure_ascii=False,separators=(',',':')).encode(),mtime=0))
    print({k:len(v) for k,v in result.items()}, flush=True)
