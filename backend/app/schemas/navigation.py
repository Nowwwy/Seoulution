"""팀 공통 정규화 모델(AGENTS.md 4.1)의 요청 스키마."""

from __future__ import annotations

import math
from typing import Literal

from pydantic import BaseModel, Field, field_validator

# 좌표 출처. GOOGLE 좌표를 ODsay에 넘기는 것은 계약 확인 플래그로 제어한다.
CoordinateSource = Literal["SEOUL", "KAKAO", "OSM", "ODSAY", "GOOGLE", "SIMULATION", "GPS", "MANUAL"]


class Coordinate(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)

    @field_validator("lat", "lng")
    @classmethod
    def finite(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("좌표는 유한한 숫자여야 합니다.")
        return value


class Endpoint(BaseModel):
    coordinate: Coordinate
    source: CoordinateSource


class Destination(Endpoint):
    name: str = Field(min_length=1, max_length=100)


class RouteSearchRequest(BaseModel):
    origin: Endpoint
    destination: Destination


class RerouteRequest(RouteSearchRequest):
    previousRouteId: str = Field(min_length=1, max_length=64)
    eventId: str = Field(min_length=1, max_length=64)
