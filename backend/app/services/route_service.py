"""ODsay 대중교통 응답 → 팀 공통 RoutePlan 후보.

공식 명세의 필드를 읽어 화면 안내에 필요한 최소 정보만 담는다. 원본은 반환·저장하지 않는다.
경로 형상(geometry)은 계약 확인(AGENTS.md 2.2.1 제3조) 전까지 만들지 않고 UNAVAILABLE로 둔다.
"""

from __future__ import annotations

import math
import uuid
from datetime import datetime, timezone
from typing import Any

from ..schemas.navigation import RouteSearchRequest
from .errors import ApiError
from .odsay_client import OdsayClient

MAX_CANDIDATES = 3
TRAFFIC_MODES = {1: "SUBWAY", 2: "BUS", 3: "WALK"}
PATH_TYPES = {1: "SUBWAY", 2: "BUS", 3: "SUBWAY_BUS"}
SELECTION_RULE = "총 소요시간이 짧은 순 (같으면 환승이 적은 순)"


def _number(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _int(value: Any) -> int | None:
    number = _number(value)
    return int(number) if number is not None else None


def _text(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _coordinate(x: Any, y: Any) -> dict | None:
    lng, lat = _number(x), _number(y)  # ODsay x=경도, y=위도
    if lng is None or lat is None or not (-90 <= lat <= 90 and -180 <= lng <= 180):
        return None
    return {"lat": lat, "lng": lng}


def _line_name(mode: str, lanes: Any) -> str | None:
    if not isinstance(lanes, list) or not lanes:
        return None
    names = []
    for lane in lanes:
        if not isinstance(lane, dict):
            continue
        name = _text(lane.get("name")) if mode == "SUBWAY" else _text(lane.get("busNo"))
        if name and name not in names:
            names.append(name)
    return " / ".join(names) or None


def _leg(index: int, sub: dict) -> dict | None:
    mode = TRAFFIC_MODES.get(_int(sub.get("trafficType")))
    if mode is None:
        return None
    leg = {
        "legId": f"leg-{index}",
        "mode": mode,
        "sectionMinutes": _int(sub.get("sectionTime")),
        "distanceMeters": _number(sub.get("distance")),
        "startName": None,
        "endName": None,
        "start": None,
        "end": None,
        "lineName": None,
        "directionLabel": None,
        "stationCount": None,
        "stations": [],
        "providerStationIds": None,
        "geometry": None,
        "geometryStatus": "UNAVAILABLE",
        "geometrySource": None,
    }
    if mode != "WALK":
        stations = []
        pass_list = sub.get("passStopList")
        raw_stations = pass_list.get("stations") if isinstance(pass_list, dict) else None
        for station in raw_stations if isinstance(raw_stations, list) else []:
            if isinstance(station, dict) and _text(station.get("stationName")):
                stations.append({"name": _text(station.get("stationName")),
                                 "coordinate": _coordinate(station.get("x"), station.get("y"))})
        leg.update({
            "startName": _text(sub.get("startName")),
            "endName": _text(sub.get("endName")),
            "start": _coordinate(sub.get("startX"), sub.get("startY")),
            "end": _coordinate(sub.get("endX"), sub.get("endY")),
            "lineName": _line_name(mode, sub.get("lane")),
            "directionLabel": _text(sub.get("way")) if mode == "SUBWAY" else None,
            "stationCount": _int(sub.get("stationCount")),
            "stations": stations,
            # 공급자 내부 ID. 서울시/공공데이터 ID와 같다고 가정하지 않는다(AGENTS.md 2.4).
            "providerStationIds": {"start": _text(sub.get("startID")), "end": _text(sub.get("endID"))},
        })
    return leg


def normalize_paths(data: dict, request: RouteSearchRequest, now: datetime) -> list[dict]:
    result = data.get("result") if isinstance(data, dict) else None
    paths = result.get("path") if isinstance(result, dict) else None
    candidates = []
    for path in paths if isinstance(paths, list) else []:
        if not isinstance(path, dict):
            continue
        info = path.get("info") if isinstance(path.get("info"), dict) else {}
        subs = path.get("subPath") if isinstance(path.get("subPath"), list) else []
        legs = [_leg(i, sub) for i, sub in enumerate(subs) if isinstance(sub, dict)]
        if not legs or any(leg is None for leg in legs):
            continue  # 정의되지 않은 교통 유형이 섞인 경로는 안내하지 않는다
        total = _int(info.get("totalTime"))
        if total is None:
            continue
        transfers = sum(1 for leg in legs if leg["mode"] != "WALK") - 1
        candidates.append({
            "routeId": str(uuid.uuid4()),
            "source": "ODSAY",
            "pathType": PATH_TYPES.get(_int(path.get("pathType"))),
            "origin": request.origin.coordinate.model_dump(),
            "destination": {"name": request.destination.name, "coordinate": request.destination.coordinate.model_dump()},
            "totalMinutes": total,
            "totalFare": _int(info.get("payment")),
            "transfers": max(transfers, 0),
            "totalWalkMeters": _number(info.get("totalWalk")),
            "legs": legs,
            "fetchedAt": now.isoformat(),
            "expiresAt": None,  # 계약상 보관 기간 미확인: 임의 기간을 정하지 않는다
        })
    candidates.sort(key=lambda c: (c["totalMinutes"], c["transfers"]))
    return candidates[:MAX_CANDIDATES]


def check_coordinate_policy(request: RouteSearchRequest, google_confirmed: bool) -> None:
    sources = {request.origin.source, request.destination.source}
    if "GOOGLE" in sources and not google_confirmed:
        raise ApiError(
            "COMPLIANCE_PENDING",
            "Google 장소 좌표를 ODsay 경로 검색에 전달하는 것은 계약 확인 전이라 비활성화되어 있습니다. "
            "가상 장소를 선택하거나 확인 후 서버 설정을 변경하세요.",
            status=403, provider="ODSAY",
        )


async def search_routes(client: OdsayClient, request: RouteSearchRequest, *, google_confirmed: bool) -> dict:
    check_coordinate_policy(request, google_confirmed)
    origin, destination = request.origin.coordinate, request.destination.coordinate
    data = await client.get("searchPubTransPathT", {
        "SX": origin.lng, "SY": origin.lat, "EX": destination.lng, "EY": destination.lat,
    })
    candidates = normalize_paths(data, request, datetime.now(timezone.utc))
    if not candidates:
        raise ApiError("NO_ROUTE", "안내할 수 있는 대중교통 경로가 없습니다.", status=404, provider="ODSAY")
    return {"routes": candidates, "selectionRule": SELECTION_RULE, "attribution": "ODsay"}
