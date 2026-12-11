"""Optional same-origin demo. Existing apps only need seoulution_photo.api.router."""
from pathlib import Path
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from seoulution_photo.api import router

root = Path(__file__).resolve().parent
app = FastAPI()
app.include_router(router)
app.mount('/web', StaticFiles(directory=root / 'web'), name='web')


@app.get('/')
def home():
    return FileResponse(root / 'examples' / 'index.html')
