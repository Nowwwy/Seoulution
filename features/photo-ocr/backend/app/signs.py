"""Prepared sign photos for the live demo (plan p.9: "미리 준비한 전광판 사진도 선택할 수 있도록").

The photos sit in backend/signs/ and are listed in backend/signs/signs.json:

    [{"file": "line4-aboard-hoehyeon.jpg", "label": "4호선 차내 · 다음 역 회현", "type": "subway", "synthetic": false}]

Choosing one sends exactly that file through the same reading path as a camera photo (real AI reading in
live mode), so the result is not staged. The screen labels the result as a prepared photo, and as a
synthetic image when `synthetic` is true. Entries that do not validate are skipped, never guessed.
"""
from __future__ import annotations

import base64
import json
import re
from pathlib import Path

SIGNS_DIR = Path(__file__).resolve().parents[1] / 'signs'
TYPES = {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp'}
MAX_BYTES = 5 * 1024 * 1024   # stays under the 8MB JSON body limit once base64-encoded
ID = re.compile(r'^[a-z0-9][a-z0-9-]{0,59}$')


class Signs:
    def __init__(self, folder: Path = SIGNS_DIR):
        self.items: dict[str, dict] = {}
        manifest = folder / 'signs.json'
        try:
            entries = json.loads(manifest.read_text(encoding='utf-8')) if manifest.is_file() else []
        except ValueError:
            entries = []
        root = folder.resolve()
        for entry in entries if isinstance(entries, list) else []:
            if not isinstance(entry, dict) or not isinstance(entry.get('file'), str):
                continue
            path = (folder / entry['file']).resolve()
            ident = path.stem.lower()
            label = entry.get('label')
            if (path.parent != root or path.suffix.lower() not in TYPES or not ID.match(ident) or ident in self.items
                    or entry.get('type') not in ('subway', 'bus') or not isinstance(label, str) or not 0 < len(label) <= 40
                    or not path.is_file() or path.stat().st_size > MAX_BYTES):
                continue
            self.items[ident] = {'id': ident, 'label': label, 'type': entry['type'],
                                 'synthetic': entry.get('synthetic') is True, 'path': path}

    def listing(self) -> list[dict]:
        return [{k: v for k, v in item.items() if k != 'path'} for item in self.items.values()]

    def get(self, ident) -> dict | None:
        return self.items.get(ident) if isinstance(ident, str) else None

    def media_type(self, item: dict) -> str:
        return TYPES[item['path'].suffix.lower()]

    def data_url(self, item: dict) -> str:
        return 'data:' + self.media_type(item) + ';base64,' + base64.b64encode(item['path'].read_bytes()).decode('ascii')
