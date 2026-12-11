"""FastAPI server (plan p.9): calls the AI model and transit APIs, keeps journeys in memory, serves the
built React mobile web so a phone on the same network opens one address.

    uvicorn app.main:app --host 0.0.0.0 --port 8000        (from backend/)
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from urllib.parse import urlparse

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, Response

from .guard import ApiError
from .service import Service

BACKEND = Path(__file__).resolve().parents[1]
FRONTEND_DIST = BACKEND.parent / 'frontend' / 'dist'
MAX_BODY = 8 * 1024 * 1024


def load_env_file(path: Path):
    """Minimal .env reader so keys stay in a server-side file. Existing environment values win."""
    if not path.is_file():
        return
    for line in path.read_text(encoding='utf-8').splitlines():
        line = line.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        key, value = line.split('=', 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


load_env_file(BACKEND / '.env')
if os.environ.get('SEOULUTION_ENV_FILE'):
    load_env_file(Path(os.environ['SEOULUTION_ENV_FILE']))

MAP_TILES = os.environ.get('SEOULUTION_MAP_TILES', 'https://tile.openstreetmap.org/{z}/{x}/{y}.png')
_tiles = urlparse(MAP_TILES)
if _tiles.scheme != 'https' or not all(t in MAP_TILES for t in ('{z}', '{x}', '{y}')):
    raise RuntimeError('Invalid SEOULUTION_MAP_TILES URL template')
MAP_ORIGIN = f'{_tiles.scheme}://{_tiles.netloc}'
MAP_ATTRIBUTION = os.environ.get('SEOULUTION_MAP_ATTRIBUTION', '© OpenStreetMap contributors')
ATTRIBUTION_URL = os.environ.get('SEOULUTION_MAP_ATTRIBUTION_URL', 'https://www.openstreetmap.org/copyright')


def create_app(service: Service | None = None) -> FastAPI:
    app = FastAPI(title='Seoulution', docs_url=None, redoc_url=None, openapi_url=None)
    app.state.service = service or Service()
    if app.state.service.mock:
        print('SEOULUTION_MOCK=1: sample transit data only. Not real guidance.', file=sys.stderr)

    @app.middleware('http')
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
        response.headers['Content-Security-Policy'] = (
            "default-src 'self'; img-src 'self' data: blob: " + MAP_ORIGIN +
            "; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'")
        if request.url.path.startswith('/api/'):
            response.headers['Cache-Control'] = 'no-store'
        return response

    @app.exception_handler(ApiError)
    async def api_error(_: Request, error: ApiError):
        return JSONResponse({'error': error.status, 'reason': error.reason}, status_code=error.status)

    @app.get('/healthz')
    async def healthz():
        return {'status': 'ok'}

    @app.get('/api/map')
    async def map_config():
        return {'template': MAP_TILES, 'attribution': MAP_ATTRIBUTION, 'attributionUrl': ATTRIBUTION_URL}

    @app.get('/api/signs/{ident}')
    async def sign_image(ident: str):
        # Thumbnail for the prepared-photo picker. Only files listed in signs.json are served.
        service = app.state.service
        sign = service.signs.get(ident) if service.photo_enabled else None
        if not sign:
            raise ApiError(404, 'method')
        return FileResponse(sign['path'], media_type=service.signs.media_type(sign))

    @app.api_route('/api/{rest:path}', methods=['GET', 'POST'])
    async def api(rest: str, request: Request):
        body = None
        if request.method == 'POST':
            if not request.headers.get('content-type', '').lower().startswith('application/json'):
                raise ApiError(415, 'format')
            raw = await request.body()
            if len(raw) > MAX_BODY:
                raise ApiError(413, 'tooLarge')
            try:
                body = json.loads(raw or b'{}')
            except ValueError as error:
                raise ApiError(400, 'input') from error
        address = request.client.host if request.client else 'local'
        return await app.state.service.request('/api/' + rest, request.method, body, address)

    @app.get('/{rest:path}')
    async def frontend(rest: str):
        if not FRONTEND_DIST.is_dir():
            return Response('Frontend is not built. Run `npm run build` in frontend/, or use the Vite dev server.',
                            media_type='text/plain; charset=utf-8', status_code=503)
        target = (FRONTEND_DIST / rest).resolve()
        if rest and target.is_file() and FRONTEND_DIST.resolve() in target.parents:
            return FileResponse(target)
        return FileResponse(FRONTEND_DIST / 'index.html')

    return app


app = create_app()
