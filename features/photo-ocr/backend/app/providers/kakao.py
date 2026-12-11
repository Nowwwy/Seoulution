"""Kakao Local keyword search for places and nearby help facilities."""
from __future__ import annotations

from typing import Callable

from ..guard import code, text, valid_point
from .odsay import point


class Kakao:
    def __init__(self, key: str | None, query: Callable):
        self.key = key
        self.query = query

    async def places(self, query_text: str, center: dict | None = None) -> list[dict]:
        params = {'query': query_text, 'size': 8}
        if center:
            params.update(x=center['lon'], y=center['lat'], radius=4000, sort='distance')
        data = await self.query('https://dapi.kakao.com/v2/local/search/keyword.json', None, params,
                                {'Authorization': 'KakaoAK ' + (self.key or '')}, 'kakao')
        documents = data.get('documents') if isinstance(data, dict) else None
        if not isinstance(documents, list):
            raise code(502, 'provider')
        places = []
        for item in documents:
            spot = point(item.get('y'), item.get('x')) or {}
            place = {**spot, 'name': text(item.get('place_name')),
                     'address': text(item.get('road_address_name') or item.get('address_name'))}
            if place['name'] and valid_point(place):
                places.append(place)
        return places
