"""Run the same photo-first OCR pipeline used by the Seoulution camera demo."""
import asyncio
import base64
import os
from importlib.util import find_spec
from io import BytesIO

from PIL import Image, ImageOps

from .agents.sign_reader import line_matches
from .guard import ApiError
from .providers.city import term
from .providers.device_ocr import literal_evidence, read_device_photo, read_words, small_board_views
from .providers.numbered_board import badge_readings, numbered_cells
from .providers.openai import read_photo
from .providers.scene_ocr import _lock, detect, read_scene
from .providers.train_display import ocr_view


def read_bus(image):
    with Image.open(BytesIO(base64.b64decode(image.partition(',')[2]))) as original:
        view = ImageOps.exif_transpose(original).convert('RGB')
    view.thumbnail((2000, 2000))
    with _lock:
        words = detect(view, *view.size)
    return literal_evidence('\n'.join(w['t'] for w in words if w['score'] >= .65), 'bus')


class PhotoReader:
    def __init__(self, index):
        self.city = index
        self.env = os.environ
        self.scene_ocr = all(find_spec(mod) is not None for mod in ('rapidocr', 'onnxruntime', 'cv2'))
        self.device_ocr = os.name == 'nt'

    async def read(self, image, kind, client):
        result = await read_photo(image, kind, self.env, client)
        scene = {}
        if kind == 'bus' and not result.get('clear') and self.scene_ocr:
            try:
                local_bus = await asyncio.to_thread(read_bus, image)
            except (ImportError, OSError, RuntimeError, ValueError):
                local_bus = {}
            if local_bus.get('clear'):
                return {**local_bus, 'reader': 'scene'}
        if kind == 'subway' and self.scene_ocr and self.city:
            try:
                scene = await asyncio.to_thread(read_scene, image, self.city)
            except (ImportError, OSError, RuntimeError, ValueError):
                pass
        if scene.get('_noTextEdges') and not result.get('clear'):
            return {**literal_evidence('',kind),'reader':'scene'}
        if scene.get('_conflict'):
            return {**literal_evidence('',kind),'reader':'scene','_conflict':True}
        board = scene.get('_sceneBoard') or {}
        if result.get('_placeSign') and self.city:
            name=self.city.rail_names.get(term(result.get('current')))
            if not name:result.pop('_placeSign',None)
            else:result['current']=name
        if result.get('_loop') and scene.get('_loop') and result['_loop']!=scene['_loop']:
            return {**literal_evidence('',kind),'reader':'scene','_conflict':True}
        if scene.get('_loop') or scene.get('_placeSign'):
            # A label with a known role outranks a guessed adjacent station.
            # When both readers actually label incompatible stations, withhold the action.
            if result.get('current') and scene.get('current') and term(result['current']) != term(scene['current']):
                return {**literal_evidence('',kind), 'reader':'scene', '_conflict':True}
            return {**scene,'reader':'scene'}
        if result.get('_placeSign') or result.get('_loop'):
            if (scene.get('clear') and (scene.get('next') or scene.get('toward'))) or (
                    board and (board.get('arrow') or (result.get('current') and term(board['current'])!=term(result['current'])))):
                return {**literal_evidence('',kind),'reader':'scene','_conflict':True}
            return result
        if board and result.get('clear'):
            # A station-name board and a labelled train display are different evidence.
            # Conflicting readers must not turn an observed station into a ride instruction.
            current = result.get('current')
            target = result.get('toward')
            def same_station(a, b):
                return self.city.rail_names.get(term(a),term(a)) == self.city.rail_names.get(term(b),term(b))
            if ((current and not same_station(current, board['current'])) or result.get('next') or
                    (board.get('arrow') and target and not same_station(target, board['arrow']))):
                return {**literal_evidence('',kind), 'reader':'scene', '_conflict':True}
        if board.get('arrow') or (scene.get('clear') and (scene.get('next') or scene.get('toward'))):
            if result.get('clear') and any(scene.get(k) and result.get(k) and
                    self.city.rail_names.get(term(scene[k]),term(scene[k])) !=
                    self.city.rail_names.get(term(result[k]),term(result[k])) for k in ('current','next','toward')):
                return {**literal_evidence('',kind), 'reader':'scene', '_conflict':True}
            return {**scene, 'reader':'scene'}
        if board.get('confirmedStrip') and not result.get('clear'):
            return {**scene, 'reader':'scene'}
        retry_local = kind == 'subway' and not result.get('clear') and not result.get('next')
        if (not self.device_ocr and not (self.scene_ocr and kind=='subway')) or (not result.get('unavailable') and not retry_local):
            return result
        evidence = literal_evidence('',kind)
        if self.device_ocr:
            try:
                evidence = await read_device_photo(image,kind)
            except (ApiError, TimeoutError) as exc:
                if not self.scene_ocr or kind!='subway' or isinstance(exc,ApiError) and exc.status==400:
                    raise
        recognised = any(self.city.rail_names.get(term(evidence.get(k))) for k in ('next','toward')) if self.city else False
        if board and evidence.get('current') and term(evidence['current']) != term(board['current']):
            return {**literal_evidence('',kind), 'reader':'scene', '_conflict':True}
        if kind != 'subway' or not self.city or (evidence.get('clear') and recognised and not board):
            return {**evidence, 'reader':'device'}
        # Read the paired number panels at their native resolution before resizing the rest.
        if not evidence.get('current') and not evidence.get('next'):
            numbered = await asyncio.to_thread(numbered_cells, image)
            if numbered:
                sheet, pairs = numbered
                try:
                    digits = await read_words(sheet) if self.device_ocr else {}
                except (ApiError, TimeoutError):
                    digits = {}
                badges = badge_readings(digits.get('words') or [], pairs)
                if badges:
                    evidence['_numbered'] = badges
        if scene:
            if scene.get('_sceneBoard'):
                known = evidence.get('current')
                if not known or term(known)==term(scene['current']):
                    return {**literal_evidence('',kind), **{k:evidence[k] for k in ('_numbered',) if k in evidence}, **scene, 'reader':'scene'}
            if scene.get('current') and not evidence.get('current'):
                evidence.update(current=scene['current'], line=evidence.get('line') or scene.get('line'))
            if scene.get('unlabelledLines'):
                evidence['unlabelledLines'] = list(dict.fromkeys(
                    [*(evidence.get('unlabelledLines') or []), *scene['unlabelledLines']]))
        if not self.device_ocr:
            return evidence
        if evidence.get('unreadable') == ['next'] and not evidence.get('next'):
            lines = list(evidence.get('unlabelledLines') or [])
            views = await asyncio.to_thread(small_board_views, image)
            if not views:
                views = [await asyncio.to_thread(ocr_view, image)]
            for view in views:
                try:
                    second = await read_device_photo(view, kind)
                except (ApiError, TimeoutError):
                    continue
                if evidence.get('line') and second.get('line') and not line_matches(evidence['line'],second['line']):
                    continue
                lines.extend(second.get('unlabelledLines') or [])
                keep = {k:evidence[k] for k in ('_numbered',) if k in evidence}
                if second.get('clear') or second.get('current') or second.get('_boardWords'):
                    evidence = {**second, **keep, '_boardImage':view, 'line':second.get('line') or evidence.get('line'),
                                'current':second.get('current') or evidence.get('current')}
                evidence['unlabelledLines'] = list(dict.fromkeys(lines))
                if evidence.get('clear'):break
        return {**evidence, 'reader':'device'}
