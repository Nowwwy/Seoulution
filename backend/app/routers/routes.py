"""POST /api/routes/search, /api/routes/reroute (ODsay). 경로 계산은 ODsay만 사용한다."""

from __future__ import annotations

from fastapi import APIRouter

from ..schemas.navigation import RerouteRequest, RouteSearchRequest
from ..services.odsay_client import OdsayClient
from ..services.route_service import search_routes
from ..settings import settings

router = APIRouter(prefix="/api/routes", tags=["routes"])
odsay = OdsayClient(settings.key("odsay"), timeout=settings.request_timeout_seconds, max_retries=settings.max_retries,
                    force_ipv4=settings.odsay_force_ipv4)


@router.post("/search")
async def search(request: RouteSearchRequest):
    return await search_routes(odsay, request, google_confirmed=settings.google_coordinates_to_odsay_confirmed)


@router.post("/reroute")
async def reroute(request: RerouteRequest):
    # 목적지는 요청의 기존 목적지를 그대로 쓴다. 이전 경로는 클라이언트가 새 경로 수신 전까지 유지한다.
    return await search_routes(odsay, request, google_confirmed=settings.google_coordinates_to_odsay_confirmed)
