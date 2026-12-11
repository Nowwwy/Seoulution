"""Seoul place/address lookup when Google Places is unavailable."""
from typing import Literal

import httpx
from fastapi import APIRouter, Query

from ..services.errors import ApiError
from ..services.route_geometry import position

router = APIRouter(prefix='/api/places')


@router.get('/search')
async def places(q: str = Query(min_length=2, max_length=100), lang: Literal["ko", "en", "ja", "zh"] = "ko"):
    try:
        async with httpx.AsyncClient(timeout=5, trust_env=False) as client:
            resp = await client.get('https://photon.komoot.io/api/', params={
                'q': q.strip(), 'bbox': '126.76,37.41,127.19,37.72', 'limit': 6,
            }, headers={'Accept-Language': lang, 'User-Agent': 'Seoulution/1.0 (+https://github.com/Nowwwy/Seoulution)'})
            resp.raise_for_status()
            data = resp.json()
    except (httpx.HTTPError, ValueError):
        raise ApiError('UPSTREAM_UNAVAILABLE', '장소를 검색할 수 없습니다.', status=503, provider='PHOTON') from None
    results = []
    for f in data.get('features', []):
        props = f.get('properties', {})
        coords = f.get('geometry', {}).get('coordinates')
        if not isinstance(coords, list) or len(coords) != 2:
            continue
        pt = position({'x': coords[0], 'y': coords[1]})
        if not pt:
            continue
        address = ' '.join(str(v) for v in (props.get('street'), props.get('housenumber')) if v)
        name = props.get('name') or address
        if name:
            results.append({'name': name, 'coordinate': {'lng':pt[0], 'lat':pt[1]}, 'source':'OSM',
                            'placeId': f"osm:{props.get('osm_type')}:{props.get('osm_id')}",
                            'kind': 'rail' if props.get('osm_key') == 'railway' and props.get('osm_value') in ('station', 'halt') else
                                    'bus' if props.get('osm_value') in ('bus_stop', 'bus_station') else 'place',
                            'detail': address if address != name else props.get('district')})
    return {'places': results}
