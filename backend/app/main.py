from pathlib import Path
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .routers.places import router as places_router
from .routers.routes import odsay, router as routes_router
from .services.errors import ApiError
from .settings import settings

app = FastAPI(title="Seoulution Navigation")
app.include_router(routes_router)
app.include_router(places_router)


@app.exception_handler(ApiError)
async def api_error_handler(_: Request, error: ApiError):
    headers = {"Retry-After": str(int(error.retry_after))} if error.retry_after is not None else None
    return JSONResponse(error.body(), status_code=error.status, headers=headers)


class Coordinate(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class Destination(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    coordinate: Coordinate


class SearchRequest(BaseModel):
    origin: Coordinate
    destination: Destination


class RerouteRequest(SearchRequest):
    previousRouteId: str = Field(min_length=1)
    eventId: str = Field(min_length=1)


def simulated_route(request: SearchRequest):
    start, end = request.origin, request.destination.coordinate
    middle = Coordinate(lat=start.lat, lng=end.lng)
    points = [[point.lng, point.lat] for point in (start, middle, end)]
    points = [point for index, point in enumerate(points) if index == 0 or point != points[index - 1]]
    usable = len(points) >= 2
    return {
        "routeId": str(uuid4()),
        "source": "SIMULATION",
        "destination": request.destination,
        "legs": [{
            "legId": "demo-walk",
            "mode": "WALK",
            "instruction": "가상 도보 구간",
            "geometryStatus": "VERIFIED" if usable else "UNAVAILABLE",
            "geometry": {"type": "LineString", "coordinates": points} if usable else None,
        }],
    }


@app.get("/api/health")
def health():
    # 키 값은 반환하지 않는다. configured=true는 키가 입력됐다는 뜻일 뿐 유효성 검증 결과가 아니다.
    return {
        "status": "ok",
        "providers": settings.configured(),
        # 관측용 호출 수(이 서버 프로세스 시작 이후). 키·좌표·응답은 포함하지 않는다.
        "providerCalls": {"odsay": dict(odsay.call_counts)},
        "compliance": {"googleCoordinatesToOdsay": settings.google_coordinates_to_odsay_confirmed},
    }


@app.post("/api/simulation/routes/search")
def search(request: SearchRequest):
    return simulated_route(request)


@app.post("/api/simulation/routes/reroute")
def reroute(request: RerouteRequest):
    return simulated_route(request)


# One origin serves the built app and its API on a phone. Vite still proxies /api in development.
dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if (dist / "index.html").is_file():
    app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
