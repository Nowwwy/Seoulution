"""Independent offline recognition of Korean sign text in original-image coordinates."""
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageOps

DATA = Path(__file__).resolve().parents[1] / 'assets' / 'ocr-models' / 'tessdata'


def available():
    from importlib.util import find_spec
    return find_spec('tesserocr') is not None and all((DATA / f'{lang}.traineddata').is_file() for lang in ('kor', 'eng'))


@lru_cache(maxsize=1)
def _api():
    from tesserocr import OEM, PSM, PyTessBaseAPI
    return PyTessBaseAPI(path=str(DATA), lang='kor+eng', oem=OEM.LSTM_ONLY, psm=PSM.SPARSE_TEXT)


def detect_words(image, lexicon):
    """Called under the scene reader lock. Only join syllables adjacent on a printed line."""
    from tesserocr import RIL, iterate_level
    scale = min(2.2, 1500 / max(image.size))
    size = tuple(max(1, round(d * scale)) for d in image.size)
    view = ImageOps.autocontrast(image.convert('L').resize(size, Image.Resampling.LANCZOS))
    api = _api()
    try:
        api.SetImage(view)
        api.Recognize()
        it = api.GetIterator()
        if it is None:
            return [], []
        words, line, rows = [], [], []
        for token in iterate_level(it, RIL.WORD):
            try:
                value = (token.GetUTF8Text(RIL.WORD) or '').strip()
                bounds = token.BoundingBox(RIL.WORD)
            except RuntimeError:
                continue
            if not value or not bounds:
                continue
            x, y, r, b = (v / scale for v in bounds)
            if r <= x or b <= y:
                continue
            score = token.Confidence(RIL.WORD) / 100
            word = dict(t=value, score=score, x=x, y=y, w=r-x, h=b-y)
            if token.IsAtBeginningOf(RIL.TEXTLINE) or not rows:
                rows.append([])
            rows[-1].append(word)
            if token.IsAtBeginningOf(RIL.TEXTLINE) or (line and x - line[-1]['x'] - line[-1]['w'] > .63 * max(b-y, line[-1]['h'])):
                line = []
            line.append(word)
            words.append(word)
            for length in range(2, min(10, len(line)) + 1):
                group = line[-length:]
                joined = ''.join(w['t'] for w in group)
                if joined not in lexicon or min(w['score'] for w in group) < .44:
                    continue
                left, top = min(w['x'] for w in group), min(w['y'] for w in group)
                right, bottom = max(w['x']+w['w'] for w in group), max(w['y']+w['h'] for w in group)
                words.append(dict(t=joined, score=sum(w['score'] for w in group)/length,
                                  x=left, y=top, w=right-left, h=bottom-top))
        # Keep explicit 'current/next station' headings with their printed line.
        # Row-level strings are not used as bounding boxes in the arrow finder.
        return words, [' '.join(w['t'] for w in row) for row in rows
                       if row and min(w['score'] for w in row) >= .60]
    finally:
        api.Clear()
        api.ClearAdaptiveClassifier()
