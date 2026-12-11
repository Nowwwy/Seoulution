"""On-demand OSM place and pedestrian lookups, bounded to the supported area."""

import asyncio
import math
import time
from collections import OrderedDict

from ..guard import code, valid_point

AGENT = {"User-Agent": "Seoulution/1.0 (+https://github.com/Nowwwy/Seoulution)"}


class CityWeb:
    def __init__(self, client):
        self.client = client
        self.cache = OrderedDict()
        self.locks = {name: asyncio.Lock() for name in ("photon", "walk")}
        self.last = {}

    async def fetch(self, kind, url, params):
        key = (url, tuple(params.items()))
        async with self.locks[kind]:
            now = time.monotonic()
            hit = self.cache.get(key)
            if hit and now - hit[0] < 1800:
                return hit[1]
            await asyncio.sleep(max(0, 1 - (now - self.last.get(kind, 0))))
            self.last[kind] = time.monotonic()
            try:
                response = await self.client.get(
                    url, params=params, headers=AGENT, timeout=5
                )
                response.raise_for_status()
                data = response.json()
            except Exception:
                raise code(502, "provider")
            self.cache[key] = (time.monotonic(), data)
            if len(self.cache) > 256:
                self.cache.popitem(last=False)
            return data

    async def places(self, query, center=None):
        center = center or {"lat": 37.5665, "lon": 126.9780}
        data = await self.fetch(
            "photon",
            "https://photon.komoot.io/api/",
            {
                "q": query,
                "lat": round(center["lat"], 4),
                "lon": round(center["lon"], 4),
                "bbox": "126.70,37.40,127.23,37.72",
                "limit": 8,
            },
        )
        places = []
        for feature in data.get("features", []):
            coords = feature.get("geometry", {}).get("coordinates", [])
            if len(coords) != 2:
                continue
            props = feature.get("properties", {})
            address = " ".join(
                str(props[k])
                for k in ("city", "district", "street", "housenumber")
                if props.get(k)
            )
            place = {
                "name": props.get("name") or address,
                "address": address,
                "lat": coords[1],
                "lon": coords[0],
            }
            if place["name"] and valid_point(place):
                places.append(place)
        return places

    async def walk(self, a, b):
        if not valid_point(a) or not valid_point(b):
            raise code(400, "input")
        if (
            math.hypot((a["lat"] - b["lat"]) * 111195, (a["lon"] - b["lon"]) * 88170)
            > 8000
        ):
            return None
        pair = ";".join(f"{p['lon']:.5f},{p['lat']:.5f}" for p in (a, b))
        data = await self.fetch(
            "walk",
            "https://routing.openstreetmap.de/routed-foot/route/v1/driving/" + pair,
            {"geometries": "geojson", "overview": "full", "radiuses": "70;70"},
        )
        routes = data.get("routes") or []
        if data.get("code") != "Ok" or not routes:
            return None
        points = [[y, x] for x, y in routes[0]["geometry"]["coordinates"]]
        return (
            {"points": points, "meters": round(routes[0]["distance"])}
            if len(points) > 1
            else None
        )
