"""Import router into an existing FastAPI app, or serve this module independently."""
import asyncio
import base64
import os
from contextlib import asynccontextmanager, nullcontext
from functools import lru_cache
from io import BytesIO

import httpx
from fastapi import APIRouter, FastAPI, File, Form, HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import ValidationError

from .agents.guide import card_prompt, korean_card
from .context import Context
from .guard import ApiError
from .providers.card_writer import immediate_card
from .providers.city import station_index
from .reader import PhotoReader
from .verdict import decision

router = APIRouter(prefix='/api/photo-card', tags=['photo-card'])
MAX_BYTES = 12 * 1024 * 1024


@lru_cache(maxsize=1)
def reader():
    return PhotoReader(station_index())


def prepare_image(raw):
    try:
        with Image.open(BytesIO(raw)) as original:
            if original.format not in ('JPEG', 'PNG', 'WEBP'):
                raise HTTPException(415, 'JPEG, PNG 또는 WebP 사진을 사용해 주세요.')
            if original.width * original.height > 64_000_000:
                raise HTTPException(413, '사진 해상도가 너무 큽니다.')
            original.draft('RGB', (3200,3200))
            image = ImageOps.exif_transpose(original).convert('RGB')
        image.thumbnail((3840,3840), Image.Resampling.LANCZOS)
        out = BytesIO()
        image.save(out, format='JPEG', quality=94)
        return 'data:image/jpeg;base64,' + base64.b64encode(out.getvalue()).decode('ascii')
    except (OSError, UnidentifiedImageError, Image.DecompressionBombError, ValueError) as exc:
        raise HTTPException(422, '사진 파일을 열 수 없습니다.') from exc


@router.post('/check')
async def check(photo: UploadFile = File(...), context: str = Form(...)):
    try:
        selected = Context.model_validate_json(context)
    except ValidationError as exc:
        raise HTTPException(422, 'context의 현재 구간, 탑승 상태, 언어를 확인해 주세요.') from exc
    data = await photo.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, '사진은 12 MiB 이하로 보내 주세요.')
    image = await asyncio.to_thread(prepare_image, data)
    engine = reader()
    try:
        async with (httpx.AsyncClient() if os.environ.get('OPENAI_API_KEY') else nullcontext(None)) as client:
            evidence = await engine.read(image, selected.leg.mode, client)
    except (ApiError, OSError, TimeoutError):
        evidence = {'unavailable': True}
    result = await decision(selected, evidence, image)
    if evidence.get('unavailable'):
        result['reason'] = 'readerUnavailable'
    immediate_card(selected, result)
    return result


@router.post('/card')
def card(context: Context):
    return {'ko': korean_card(context.to_step(), context.state == 'aboard', None), 'prompt': card_prompt(context.lang)}


@asynccontextmanager
async def lifespan(app):
    if reader().scene_ocr:
        from .providers.scene_ocr import warm_reader
        try:
            await asyncio.to_thread(warm_reader)
        except (OSError, RuntimeError, ImportError):
            # The normal reader can still use Windows OCR when model loading fails.
            pass
    yield


app = FastAPI(title='Seoulution Camera + Korean Card',lifespan=lifespan)
app.include_router(router)
