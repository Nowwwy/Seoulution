"""POST /api/routes/search, /api/routes/reroute (ODsay). 경로 계산은 ODsay만 사용한다."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Query

from ..schemas.navigation import RerouteRequest, RouteSearchRequest
from ..services.odsay_client import OdsayClient
from ..services.errors import ApiError
from ..services.route_service import search_routes
from ..settings import settings
from ..services.route_geometry import position

router = APIRouter(prefix="/api/routes", tags=["routes"])
odsay = OdsayClient(settings.key("odsay"), timeout=settings.request_timeout_seconds, max_retries=settings.max_retries,
                    force_ipv4=settings.odsay_force_ipv4)


@router.post("/search")
async def search(request: RouteSearchRequest):
    return await search_routes(odsay, request, google_confirmed=settings.google_coordinates_to_odsay_confirmed, walks=settings.odsay_paid_enabled)


@router.post("/reroute")
async def reroute(request: RerouteRequest):
    # 목적지는 요청의 기존 목적지를 그대로 쓴다. 이전 경로는 클라이언트가 새 경로 수신 전까지 유지한다.
    return await search_routes(odsay, request, google_confirmed=settings.google_coordinates_to_odsay_confirmed, walks=settings.odsay_paid_enabled)


@router.get("/stations")
async def stations(q: str = Query(min_length=2, max_length=100), lang: Literal["ko","en","ja","zh-CN"] = "ko"):
    name = q.strip()
    if lang == "ko" and len(name) >= 3 and name.endswith("역"):
        name = name[:-1]
    try:
        data = await odsay.get("searchStation", {"lang": {"ko":0,"en":1,"ja":2,"zh-CN":3}[lang],
                               "stationName": name, "CID": 1000, "stationClass": "1:2", "displayCnt": 20})
    except ApiError as error:
        if error.code == "NO_ROUTE":
            return {"places": []}
        raise
    places = []
    for station in data["result"].get("station") or []:
        pt = position(station)
        if pt and station.get("stationName"):
            label = station["stationName"]
            if lang == "ko" and "호선" in str(station.get("laneName", "")) and not label.endswith("역"):
                label += "역"
            places.append({"name": label, "coordinate": {"lng": pt[0], "lat": pt[1]},
                           "source": "ODSAY", "placeId": str(station.get("stationID", "")),
                           "kind": "rail" if station.get("laneName") else "bus" if station.get("arsID") else "stop",
                           "detail": station.get("laneName") or station.get("arsID") or station.get("localStationID") or ""})
    return {"places": places}
