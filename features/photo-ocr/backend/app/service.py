"""Journey service: state transitions, direction checks, recovery and provider calls.

The React screen renders what this returns and never decides direction itself.
"""
from __future__ import annotations

import asyncio
from importlib.util import find_spec
import math
import os
import re
import uuid
from pathlib import Path
from typing import Any, Callable

import httpx

from .agents.clarify import candidates
from .agents.guide import card_prompt, decide, guidance, korean_card
from .agents.intent import intent_of
from .agents.sign_reader import interpret, line_matches
from .agents.verifier import odsay_sides, station_indices, verified_sides, verify
from .contracts import LANGS, SOURCES
from .facility_path import ahead_places, search_centers
from .guard import ApiError, Metrics, code, enforce, is_loopback, text, valid_point
from .providers.kakao import Kakao
from .providers.city import CityTransit, term
from .providers.city_web import CityWeb
from .providers.train_display import ocr_view
from .providers.numbered_board import badge_readings, numbered_cells
from .providers.device_ocr import read_words
from .providers.scene_ocr import read_scene
from .providers import tess_words
from .agents.photo_context import context_verdict
from .providers.board_sign import board_context, board_arrow
from .providers.device_ocr import small_board_views, CURRENT_LABEL, enhanced_photo, literal_evidence, reported_station, read_device_photo, station_phrase
from .providers.mock import MockPhoto, mock_handler
from .providers.odsay import MAP_BASE, Odsay, create_query
from .providers.seoul import SeoulBus, SubwayIndex, SubwayLive
from .providers.openai import explain_step, classify_intent, normalize_evidence, read_photo
from .signs import Signs
from .store import MemoryTrips, now_ms

FACILITY_QUERIES = {'tourism': '관광안내소', 'police': '파출소', 'hospital': '종합병원'}
EXPIRY_MS = 6 * 60 * 60 * 1000
SEGMENT = re.compile(r'^\d+:[12]:\d+:\d+$')
BUS_SEGMENT = re.compile(r'^(\d+):1:(\d+):(\d+)$')


def map_segments(map_object: str) -> list[str]:
    """Lane segments of an ODsay mapObj. Real responses are "4:2:424:422@2:2:205:211"; some carry a leading
    "x:y" base point, which is dropped. Any malformed token rejects the whole object."""
    tokens = [t for t in (map_object or '').split('@') if t]
    if tokens and MAP_BASE.match(tokens[0]) and not SEGMENT.match(tokens[0]):
        tokens = tokens[1:]
    if not tokens or len(tokens) > 20 or not all(SEGMENT.match(t) for t in tokens):
        return []
    return tokens


def prefer_same_line(options: list[dict], step: dict | None) -> dict:
    """After getting off, prefer a route whose first ride is the line just left (ride back the other way)."""
    left = [*(step or {}).get('lines', []), *(step or {}).get('linesKo', [])]
    for option in options:
        ride = next((s for s in option['steps'] if s['type'] != 'walk'), None)
        if ride and step and ride['type'] == step.get('type') and any(
                line_matches(l, line) for line in [*ride['lines'], *ride['linesKo']] for l in left):
            return {'route': option, 'reason': 'sameLine'}
    return {'route': options[0], 'reason': 'first'}


class Stations:
    """Neighbouring stations: saved Seoul data first, ODsay only when that data does not cover the station."""
    def __init__(self, index: SubwayIndex, odsay: Odsay, city=None):
        self.city = city
        self.index = index
        self.odsay = odsay

    async def sides(self, step: dict, lang: str):
        if self.city and step.get("cityBoard"):
            return self.city.sides(step, lang)
        found = self.index.sides(step, lang) if self.index else None
        return found if found is not None else await odsay_sides(self.odsay, step, lang)


def local_lines(plan: dict) -> list[dict] | None:
    """Route lines from stop coordinates already in the route answer, or None when any ride lacks them."""
    rides = [s for s in plan.get('steps') or [] if s.get('type') != 'walk']
    if not rides or any(len(s.get('path') or []) < 2 for s in rides):
        return None
    return [{'type': s['type'], 'points': s['path']} for s in rides]


class Service:
    def __init__(self, env: dict | None = None, transport: httpx.AsyncBaseTransport | None = None,
                 trips: MemoryTrips | None = None, read_photo_fn: Callable | None = None, classify: Any = ...,
                 subway: SubwayIndex | None = None, signs: Signs | None = None):
        self.env = dict(os.environ if env is None else env)
        self.mock = self.env.get('SEOULUTION_MOCK') == '1'
        injected = transport is not None
        if transport is None and self.mock:
            transport = httpx.MockTransport(mock_handler)
        self.client = httpx.AsyncClient(transport=transport)
        self.trips = trips or MemoryTrips()
        self.metrics = Metrics()
        self.mock_photo = MockPhoto(self.env.get('SEOULUTION_MOCK_PHOTO')) if self.mock else None
        if read_photo_fn:
            self.read_photo = read_photo_fn
        elif self.mock:
            self.read_photo = self.mock_photo.read
        else:
            self.read_photo = self._read_sign
        self.device_ocr = os.name == 'nt' and not self.mock and not injected and self.env.get('SEOULUTION_CITY') != '0'
        self.scene_ocr = (not self.mock and not injected and find_spec('rapidocr') is not None and find_spec('onnxruntime') is not None
                          and self.env.get('SEOULUTION_CITY') != '0')
        self.photo_enabled = self.mock or self.device_ocr or self.scene_ocr or bool(self.env.get('OPENAI_API_KEY'))
        if classify is ...:
            classify = None if self.mock else (lambda q, ctx: classify_intent(q, ctx, self.env, self.client))
        self.classify = classify
        self.city = CityTransit() if not self.mock and not injected and self.env.get("SEOULUTION_CITY") != "0" else None
        self.city_web = CityWeb(self.client)
        self.configured = self.mock or bool(self.city) or bool(self.env.get('KAKAO_REST_API_KEY') and self.env.get('ODSAY_API_KEY'))
        query = create_query(self.client, self.metrics)
        self.odsay = Odsay(self.env.get('ODSAY_API_KEY'), query)
        self.kakao = Kakao(self.env.get('KAKAO_REST_API_KEY'), query)
        # Seoul public data replaces ODsay for station neighbours and bus shapes (real mode only).
        # An injected transport means a controlled provider (tests), so the saved data is left out by default.
        if subway is None:
            subway = SubwayIndex() if not self.mock and not injected else SubwayIndex(Path('-missing-'))
        self.subway = subway
        self.seoul_bus = SeoulBus(None if self.mock else self.env.get('DATA_GO_KR_KEY'), query)
        self.qr_bus = SeoulBus('mock', query) if self.mock else self.seoul_bus
        self.stations = Stations(self.subway, self.odsay, self.city)
        self.live = SubwayLive(None if self.mock else self.env.get('SEOUL_SUBWAY_KEY'), query, self.subway)
        self.signs = signs if signs is not None else Signs()
        self.limits: dict[str, dict] = {}

    async def _read_sign(self, image, kind):
        result = await read_photo(image, kind, self.env, self.client)
        scene = {}
        if kind == 'subway' and self.scene_ocr and self.city:
            try:
                scene = await asyncio.to_thread(read_scene, image, self.city)
            except (ImportError, OSError, RuntimeError, ValueError):
                pass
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

    # ---------- helpers ----------
    def _allow(self, address: str):
        now = now_ms()
        self.trips.prune(now)
        for ip in [ip for ip, e in self.limits.items() if e['expires'] <= now]:
            del self.limits[ip]
        entry = self.limits.get(address) or {'expires': now + 60_000, 'count': 0}
        entry['count'] += 1
        if entry['count'] > 60 or (address not in self.limits and len(self.limits) >= 2000):
            raise code(429, 'rate')
        self.limits[address] = entry

    @staticmethod
    def _place(value: Any) -> dict:
        if not valid_point(value) or not text(value.get('name')):
            raise code(400, 'input')
        return {'lat': value['lat'], 'lon': value['lon'], 'name': text(value['name']), 'address': text(value.get('address'))}

    @staticmethod
    def _step(trip: dict) -> dict | None:
        steps = trip['route']['steps']
        return steps[trip['index']] if trip['index'] < len(steps) else None

    def _check_step(self, trip):
        step = self._step(trip)
        if step and step['type'] == 'walk':
            steps = trip['route']['steps']
            following = steps[trip['index'] + 1:trip['index'] + 2]
            return following[0] if following and following[0]['type'] == 'subway' else None
        return step

    @staticmethod
    def _reset(nxt: dict):
        nxt.update(result=None, aboard=False, asked=0)

    async def _bus_geometry(self, trip: dict) -> dict:
        step = self._step(trip)
        if step and step.get('cityBoard') and step['type'] == 'subway':
            return {'sections': [], 'stops': step['path']}
        if not step or step['type'] != 'bus' or not step.get('busId'):
            return {'sections': []}
        shape = await self.seoul_bus.section(step.get('routeId') or '', step.get('stop') or {}, step.get('end') or {})
        if shape:
            return {'sections': [shape]}
        if step.get('cityBoard'):
            return {'sections': [], 'stops': step['path']}
        tokens = map_segments(trip['route'].get('mapObject') or '')
        segments = [t for t in tokens if (m := BUS_SEGMENT.match(t)) and int(m[1]) == step['busId'] and m[2] != m[3]]
        if len(segments) != 1:
            return {'sections': []}
        lines = await self.odsay.lanes(segments)
        return {'sections': [line['points'] for line in lines if line['type'] == 'bus']}

    def _finish(self, raw: dict, step: dict, onboard: bool, source: str, asked: int, lang: str) -> dict:
        """Wrap a verified result with the next action, Korean card and guidance line, after the harness check."""
        draft = {**raw, 'onboard': onboard, 'source': source}
        draft['next'] = decide(draft, onboard, asked, step['type'])
        result, downgraded = enforce(draft)
        if downgraded:
            self.metrics.count('harness.downgrade')
        result['card'] = {'ko': korean_card(step, onboard, result), 'prompt': card_prompt(lang)}
        result['say'] = guidance(result, step, lang)
        return result

    async def _photo_recovery(self, trip, step, result):
        """Preview a real route without moving the traveller until they confirm."""
        if result['status'] == 'reverse':
            origin = result['location'] if result['onboard'] else {
                **(step.get('stop') or {}), 'name': step.get('from') or step.get('fromKo')}
        elif result['status'] == 'stopMismatch':
            origin = result.get('observedStop')
        else:
            return
        if not valid_point(origin) or not origin.get('name'):
            return
        recovery = {'origin': self._place(origin), 'destination': trip['destination']['name'], 'lang': trip['lang']}
        result['recovery'] = recovery
        try:
            search = self.routes(recovery['origin'], trip['destination'], trip['lang'])
            # Show the confirmed direction even if the optional route preview is slow.
            if result.get('source') == 'photo' and step['type'] == 'subway':
                options = await asyncio.wait_for(search, timeout=3)
            else:
                options = await search
        except (ApiError, httpx.RequestError, TimeoutError):
            return  # Keep the verified correction and allow a retry from the same place.
        if options:
            recovery.update(prefer_same_line(options, step) if result['onboard']
                            else {'route': options[0], 'reason': 'first'})

    @staticmethod
    def _photo_anchor(step, fix):
        if not isinstance(fix, dict) or not valid_point(fix):
            return None
        accuracy, timestamp = fix.get('accuracy'), fix.get('timestamp')
        if not isinstance(accuracy, (int, float)) or not 0 <= accuracy <= 45:
            return None
        if not isinstance(timestamp, (int, float)) or not -1000 <= now_ms() - timestamp <= 45000:
            return None
        nearby = []
        for stop in step.get('railStops') or []:
            point = stop.get('location')
            if valid_point(point) and math.hypot((fix['lat']-point['lat'])*111195, (fix['lon']-point['lon'])*88170) + accuracy <= 100:
                nearby.append(stop['nameKo'])
        return nearby[0] if len(nearby) == 1 else None

    @staticmethod
    def _photo_choices(step, raw, seen, aboard):
        if not aboard or raw.get('reason') not in ('unlabelled', 'needCurrent', 'notAdjacent'):
            return
        stops = step.get('railStops') or []
        hits = station_indices(stops, seen)
        if len(hits) == 1:
            index = hits[0]
            raw['currentChoices'] = [{k: stops[i][k] for k in ('name', 'nameKo')}
                                     for i in (index - 1, index + 1) if 0 <= i < len(stops)]
            if raw.get('reason') == 'notAdjacent':
                raw.update(reason='needCurrent', observedNext=seen)

    @staticmethod
    def _board_reading(ctx, arrow):
        context = {k: ctx[k] for k in ('current','forward','opposite')}
        result = {'board':context,'expected':ctx['forward']}
        if arrow is None:
            return {**result,'reason':'boardTarget','status':'unknown'}
        if arrow:
            return {**result,'status':'match'}
        return {**result,'status':'reverse','location':ctx['opposite']}

    async def _confirm_photo(self, trip, data, nxt):
        old = trip.get('result') or {}
        if old.get('source') != 'photo' or old.get('status') != 'unknown':
            raise code(409, 'state')
        if old.get('reason') == 'boardTarget':
            ctx=old['board']
            chosen=text(data.get('seen'),100)
            if chosen not in (ctx['forward']['nameKo'],ctx['opposite']['nameKo']):
                raise code(409,'state')
            step=self._check_step(trip)
            onboard=trip.get('aboard') is True
            matched=chosen==ctx['forward']['nameKo']
            raw={'status':'match' if matched else 'reverse','expected':ctx['forward'],
                 'evidence':old.get('evidence'), 'confirmedByPassenger':chosen}
            if not matched:
                raw['location']=ctx['opposite']
            result=self._finish(raw,step,onboard,'photo',0,trip['lang'])
            if not matched:
                await self._photo_recovery(trip,step,result)
            nxt.update(result=result,asked=0)
            return
        current = text(data.get('current'), 100)
        choices = [stop['nameKo'] for stop in old.get('currentChoices', [])]
        if (choices or current) and current not in choices:
            raise code(409, 'state')
        if not choices and not old.get('stationCandidate'):
            raise code(409, 'state')
        step = self._check_step(trip)
        evidence = old['evidence']
        seen = evidence.get('next') or old.get('stationCandidate')
        onboard = trip.get('aboard') is True
        raw = await verify(step, seen, onboard, self.stations, trip['lang'], current)
        raw.update(evidence=evidence, confirmedCurrent=current or None)
        result = self._finish(raw, step, onboard, 'photo', 0, trip['lang'])
        for key in ('reader', 'sign'):
            if key in old:
                result[key] = old[key]
        if result['status'] == 'reverse':
            await self._photo_recovery(trip, step, result)
        nxt.update(result=result, asked=0)

    async def _check(self, trip: dict, data: dict, nxt: dict):
        step = self._check_step(trip)
        at_exit=False
        if not step and data.get('source')=='photo' and self._step(trip) and self._step(trip)['type']=='walk' and trip['index']>0:
            previous=trip['route']['steps'][trip['index']-1]
            if previous['type']=='subway':
                step=previous
                at_exit=True
        if not step or (self._step(trip)['type'] == 'walk' and data.get('aboard')):
            raise code(409, 'state')
        if data.get('source') not in SOURCES:
            raise code(400, 'input')
        # Older screens send `aboard` with each check; newer ones store it with `stage`.
        onboard = data['aboard'] if isinstance(data.get('aboard'), bool) else trip.get('aboard') is True
        asked = (trip.get('asked') or 0) if onboard == (trip.get('aboard') is True) else 0
        expected = {'expected': {'name': step['next'], 'nameKo': step['nextKo']}} if step['type'] == 'subway' and step.get('nextId') else {}
        if data['source'] == 'qr' and (step['type'] != 'bus' or not re.fullmatch(r'[0-9]{5}', str(data.get('value') or ''))):
            raise code(400, 'input')
        if data['source'] == 'unsure':
            raw = {**expected, 'status': 'unknown', 'reason': 'userUnsure'}
        elif data['source'] == 'photo':
            if not self.photo_enabled:
                raise code(503, 'photo')
            image = data.get('image')
            if 'sign' in data:
                # A prepared photo goes through the same reader as a camera photo; only its origin is labelled.
                sign = self.signs.get(data['sign'])
                if not sign or sign['type'] != step['type']:
                    raise code(400, 'input')
                image = self.signs.data_url(sign)
            async with self.metrics.time('photo'):
                evidence = await self.read_photo(image, step['type'])
            if isinstance(evidence, dict) and evidence.get('unavailable'):
                raise code(502, 'photo')
            # Normalize every reader's output (real, mock or injected) before it is used as evidence.
            normalized = normalize_evidence(evidence)
            if self.city and step['type']=='subway':
                for role in ('current','next','toward'):
                    value=normalized.get(role)
                    if value:
                        normalized[role]=self.city.rail_names.get(term(value),value)
            reading = interpret(normalized, step, onboard)
            raw = ({**expected, 'status': 'unknown', 'reason': reading['reason']} if reading.get('reason')
                   else await verify(step, reading['value'], onboard, self.stations, trip['lang'], normalized.get('current') or ''))
            literal = reading['evidence']
            if onboard and step['type'] == 'subway' and not reading.get('reason') and literal['next'] and not literal['current']:
                anchor = self._photo_anchor(step, data.get('fix'))
                if anchor:
                    raw = await verify(step, literal['next'], True, self.stations, trip['lang'], anchor)
            if step['type'] == 'subway' and not onboard and not reading.get('reason') and literal['toward']:
                direction = raw
                if literal['next'] or raw['status'] == 'unknown':
                    hop = self.city.platform_neighbour(step, literal['toward']) if self.city and step.get('cityBoard') else None
                    direction = await verify(step, hop or literal['toward'], False, self.stations, trip['lang'])
                if literal['next'] and direction['status'] != raw['status']:
                    raw = {**expected, 'status': 'unknown', 'reason': 'conflict'}
                else:
                    raw = direction
            if onboard and self.city and step.get('cityBoard') and not step.get('railStops') and literal['current'] and literal['next']:
                pair = self.city.onboard_pair(step, normalized, trip['lang'])
                if pair:
                    raw = pair
            if self.city and step['type'] == 'subway' and raw.get('reason') == 'unreadable' and not (literal['next'] or literal['toward']):
                if literal['current']:
                    station = self.city.rail_names.get(term(literal['current']))
                    if station:
                        raw.update(reason='currentOnly', currentStation=station)
                else:
                    names = self.city.sign_station_names(evidence.get('unlabelledLines') or [])
                    if names:
                        raw['readStations'] = names[:8]
                    if len(names) > 1:
                        raw['reason'] = 'severalNames'
                    elif names:
                        raw.update(reason='unlabelled', stationCandidate=names[0])
            if self.city and step['type']=='subway' and not literal['next']:
                ctx=board_context(self.city,step,evidence,trip['lang'])
                if ctx:
                    arrow=await asyncio.to_thread(board_arrow,self.city,ctx,evidence,image)
                    raw=self._board_reading(ctx,arrow)
                    raw['viewedAboard']=onboard
                    if arrow is not None:
                        literal['current']=ctx['current']['nameKo']
                        literal['toward']=(ctx['forward'] if arrow else ctx['opposite'])['nameKo']
                    raw['readStations']=self.city.sign_station_names(evidence.get('unlabelledLines') or [])
            scene=evidence.get('_sceneBoard')
            if scene and step['type']=='subway' and not literal.get('next') and not literal.get('toward'):
                # A station wall does not tell us which way a passenger's train is moving.
                if raw.get('board'):
                    side=scene['sides'].get(raw['board']['forward']['nameKo'])
                    if side:
                        raw['pointToSide']=side
                    literal['current']=scene['current']
                elif not any(line_matches(scene['id'].partition('/')[0],l) for l in step['linesKo']):
                    raw={**expected,'status':'unknown','reason':'conflict'}
            if step['type'] == 'subway':
                self._photo_choices(step, raw, literal['next'] or raw.get('stationCandidate'), onboard)
            clue = evidence
            if at_exit and scene and not evidence.get('_conflict'):
                clue={'_placeSign':'map','current':scene['current']}
                literal['current']=scene['current']
            if self.city and step['type']=='subway' and not evidence.get('_conflict'):
                local=context_verdict(self.city,step,clue,onboard,at_exit)
                if local:
                    raw=local
                elif at_exit:
                    raw={'status':'unknown','reason':'conflict'}
                elif raw.get('status')=='unknown' and raw.get('reason')=='unreadable' and not literal['current']:
                    anchor=self._photo_anchor(step,data.get('fix'))
                    stops=step.get('railStops') or []
                    indices=[i for i,stop in enumerate(stops) if stop['nameKo']==anchor]
                    if len(indices)==1 and indices[0]+1<len(stops):
                        following=stops[indices[0]+1]
                        raw.update(photoContext='gpsPhoto',gpsStation=anchor,
                                   expected={k:following.get(k) for k in ('name','nameKo')})

            if evidence.get('_conflict'):
                raw={**expected,'status':'unknown','reason':'conflict'}
            raw['evidence'] = literal
            if evidence.get('reader') in ('device','scene'):
                raw['reader'] = evidence['reader']
        else:
            value = text(data.get('value'), 100)
            current = text(data.get('current'), 100)
            if step['type'] == 'subway':
                value = reported_station(value) or value
                current = reported_station(current, CURRENT_LABEL) or current
            raw = await verify(step, value, onboard, self.stations, trip['lang'], current)
            if step['type'] == 'subway':
                raw['evidence'] = {'next': value, 'current': current or None}
        if raw.get('reason') == 'notAdjacent' and self.city and step.get('railStops'):
            station = self.city.rail_names.get(term(raw.get('observedNext')))
            if station:
                raw.update(reason='offLeg' if onboard else 'otherNext', observedNext=station)
        if raw['status'] == 'stopMismatch' and self.city:
            observed = raw.get('evidence', {}).get('stop') if data['source'] == 'photo' else data.get('value')
            origin = self.city.observed_stop(str(observed or '').replace('-', ''))
            if origin:
                raw['observedStop'] = origin
        if raw['status'] == 'stopMatch' and data['source'] in ('qr', 'photo', 'manual'):
            direction = self.city.bus_direction(step) if step.get('cityBoard') else await self.qr_bus.stop_direction(step)
            if direction:
                raw['busDirection'] = direction
        nxt['aboard'] = onboard
        nxt['asked'] = asked + (1 if raw.get('reason') == 'unreadable' else 0)
        nxt['result'] = self._finish(raw, step, False if raw.get('board') else onboard, data['source'], asked, trip['lang'])
        if data['source'] == 'photo' and not raw.get('board') and raw['status'] in ('reverse', 'stopMismatch'):
            await self._photo_recovery(trip, step, nxt['result'])
        photo_verdict = data['source'] == 'photo' and step['type'] == 'subway'
        if not photo_verdict and self.env.get('OPENAI_API_KEY') and not self.mock:
            nxt['result']['say'] = await explain_step(self.env,self.client,trip['lang'],step,nxt['result'])
        if data['source'] == 'photo' and 'sign' in data:
            nxt['result']['sign'] = {'id': sign['id'], 'label': sign['label'], 'synthetic': sign['synthetic']}

    async def _facilities(self, trip, category, center, ahead):
        step = self._step(trip) or {}
        origin = center if valid_point(center) else step.get('stop')
        origin = origin if valid_point(origin) else trip['origin']
        centers = search_centers(origin, step.get('path') or []) if ahead else [origin]
        places = []
        seen = set()
        provider = self.city_web if self.city and not self.kakao.key else self.kakao
        failure = None
        succeeded = False
        for point in centers:
            try:
                found = await provider.places(FACILITY_QUERIES[category], point)
                succeeded = True
            except ApiError as exc:
                failure = exc
                continue
            for place in found:
                ident = (place['name'], round(place['lat'], 4), round(place['lon'], 4))
                distance_sq = ((place['lat']-origin['lat'])*111195)**2 + ((place['lon']-origin['lon'])*88170)**2
                if ident not in seen and (provider is self.kakao or distance_sq <= 4450**2):
                    places.append(place)
                    seen.add(ident)
        if not succeeded and failure:
            raise failure
        if ahead:
            # Use the ordered waypoints of the current leg, not a straight line to the destination.
            filtered = ahead_places(places, origin, step.get('path') or [])
            if filtered is not None:
                return {'places': filtered, 'facilityScope': 'ahead'}
        return {'places': places, 'facilityScope': 'nearby'}

    async def _ask(self, trip: dict, data: dict) -> tuple[dict | None, dict]:
        question = text(data.get('text'), 200)
        if not question and not isinstance(data.get('image'), str):
            raise code(400, 'input')
        step = self._check_step(trip) or self._step(trip)
        if not step:
            raise code(409, 'state')
        onboard = trip.get('aboard') is True
        intent = await intent_of(question, {'stage': 'onboard' if onboard else 'platform'}, self.classify)

        def reply(result):
            return {'intent': intent['intent'], 'next': result['next'], 'say': result['say'], 'card': result['card']}
        if isinstance(data.get('image'), str) and step['type'] != 'walk' and intent['intent'] != 'facility':
            nxt = {**trip, 'rev': trip['rev'] + 1, 'expires': now_ms() + EXPIRY_MS}
            await self._check(trip, {'source': 'photo', 'image': data['image']}, nxt)
            return nxt, reply(nxt['result'])
        if step['type'] == 'subway' and intent['intent'] != 'facility':
            following = reported_station(question)
            current = reported_station(question, CURRENT_LABEL)
            if current or following:
                labels = literal_evidence(question, 'subway')
                if labels['current'] and labels['next'] and labels['clear']:
                    current, following = labels['current'], labels['next']
                if self.city and following and term(following) not in self.city.rail_names:
                    following = ''
            last = trip.get('result') or {}
            if last.get('reason') == 'needCurrent' and not following:
                candidate = current or station_phrase(question)
                if current or (self.city and term(candidate) in self.city.rail_names):
                    current, following = candidate, last['observedNext']
            if not following and self.city and term(question) in self.city.rail_names and not current:
                following = question
            if following:
                intent = {'intent': 'direction'}
                nxt = {**trip, 'rev': trip['rev'] + 1, 'expires': now_ms() + EXPIRY_MS}
                await self._check(trip, {'source': 'manual', 'value': following, 'current': current}, nxt)
                return nxt, reply(nxt['result'])
        if intent['intent'] == 'facility':
            category = intent.get('facility_category') or 'tourism'
            ahead = bool(re.search(r'가는|방향|경로|ahead|on (?:my|the) way|along|進行|向かう|途中|前方|沿途', question, re.I))
            found = await self._facilities(trip, category, data.get('center'), ahead)
            return None, {'intent': 'facility', 'next': 'nearby', 'category': category, **found}
        if intent['intent'] != 'other' and step['type'] != 'walk' and trip.get('result'):
            return None, reply(trip['result'])
        pending = {'status': 'unknown', 'reason': 'noData' if intent['intent'] == 'other' else 'unreadable', 'onboard': onboard}
        pending['next'] = 'card' if intent['intent'] == 'other' or step['type'] == 'walk' else 'ask'
        return None, {'intent': intent['intent'], 'next': pending['next'], 'say': guidance(pending, step, trip['lang']),
                      'card': {'ko': korean_card(step, onboard, None), 'prompt': card_prompt(trip['lang'])}}

    async def search_places(self, keyword):
        if not self.city:
            return await self.kakao.places(keyword)
        local, exact = self.city.search(keyword)
        if exact and local:
            station = local[0]['name']
            if (keyword.endswith(('역', '정류장', '駅', '站')) or keyword.replace('-', '').isdigit()
                    or keyword.lower() in ('홍대', 'hongdae')
                    or (station.endswith('역') and term(station[:-1]) == term(keyword))):
                return local
        try:
            remote = await self.kakao.places(keyword) if self.kakao.key else await self.city_web.places(keyword)
        except ApiError:
            if not local: raise
            return local
        ordered = (local[:1]+remote+local[1:]) if exact else (remote+local)
        unique = {}
        for place in ordered:
            unique.setdefault((place['name'],round(place['lat'],4),round(place['lon'],4)),place)
        return list(unique.values())[:10]

    async def routes(self, origin, destination, lang):
        if not self.city:
            return await self.odsay.route(origin, destination, lang)
        if self.odsay.key:
            try:
                return await self.odsay.route(origin, destination, lang)
            except ApiError as error:
                if error.status not in (422,502): raise
        return await asyncio.to_thread(self.city.routes, origin, destination, lang)

    # ---------- entry point ----------
    async def request(self, path: str, method: str, body: dict | None = None, address: str = 'local') -> Any:
        data = body if isinstance(body, dict) else {}
        if path == '/api/status' and method == 'GET':
            status = {'configured': self.configured, 'photo': self.photo_enabled, 'mock': self.mock}
            if self.city:
                status['city'] = self.city.version
                status['sceneOcr'] = self.scene_ocr
                status['tesseractOcr'] = self.scene_ocr and tess_words.available()
                status['localOcr'] = self.device_ocr and not self.env.get('OPENAI_API_KEY')
            if self.mock:
                status['mockPhoto'] = self.mock_photo.outcome
            return status
        if path == '/api/signs' and method == 'GET':
            return {'signs': self.signs.listing() if self.photo_enabled else []}
        if path == '/api/metrics' and method == 'GET':
            if not is_loopback(address):
                raise code(404, 'method')
            return self.metrics.snapshot()
        if path == '/api/mock/photo' and method == 'POST':
            if not self.mock:
                raise code(404, 'method')
            self.mock_photo.set(data.get('outcome'))
            return {'outcome': self.mock_photo.outcome}
        if not self.configured:
            raise code(503, 'setup')
        self._allow(address)
        if path == '/api/places' and method == 'POST':
            keyword = text(data.get('query'))
            if not 2 <= len(keyword) <= 100:
                raise code(400, 'input')
            return {'places': await self.search_places(keyword)}
        if path == '/api/walk' and method == 'POST' and self.city:
            return {'route': await self.city_web.walk(data.get('origin'), data.get('destination'))}
        if path == '/api/journeys' and method == 'POST':
            if data.get('lang') not in LANGS:
                raise code(400, 'input')
            origin, destination = self._place(data.get('origin')), self._place(data.get('destination'))
            if self.trips.count() >= 1500:
                raise code(503, 'capacity')
            options = await self.routes(origin, destination, data['lang'])
            trip = {'id': str(uuid.uuid4()), 'origin': origin, 'destination': destination, 'lang': data['lang'],
                    'route': options[0], 'options': options, 'rev': 0, 'index': 0, 'result': None,
                    'aboard': False, 'asked': 0, 'expires': now_ms() + EXPIRY_MS}
            self.trips.insert(trip)
            return trip
        match = re.fullmatch(r'/api/journeys/([a-f0-9-]+)', path)
        trip = self.trips.get(match[1] if match else None)
        if not trip:
            raise code(404, 'expired')
        if method == 'GET':
            return trip
        if method != 'POST':
            raise code(405, 'method')
        action = data.get('action')

        # Read-only actions.
        if action == 'nearby':
            if data.get('category') not in FACILITY_QUERIES:
                raise code(400, 'input')
            return await self._facilities(trip, data['category'], data.get('center'), data.get('ahead') is True)
        if action == 'arrivals':
            step = self._step(trip)
            if self.mock:
                # Sample trains so the screen can be built without keys; labelled as mock on screen.
                trains = [{'destination': '불암산', 'message': '전역 도착', 'toward': step.get('nextKo') or ''}]                     if step and step.get('type') == 'subway' and step.get('nextKo') else []
                return {'trains': trains, 'mock': True}
            return {'trains': await self.live.toward(step) if step else []}
        if data.get('rev') != trip['rev'] or isinstance(data.get('rev'), bool):
            raise code(409, 'stale')
        if action == 'tracking':
            step = self._step(trip)
            sections = []
            if step and step['type'] == 'bus':
                sections = (await self._bus_geometry(trip)).get('sections', [])
            elif step and step['type'] == 'subway' and not step.get('cityBoard'):
                rides = [s for s in trip['route']['steps'] if s['type'] != 'walk']
                tokens = map_segments(trip['route'].get('mapObject') or '')
                if len(tokens) == len(rides):
                    position = sum(s['type'] != 'walk' for s in trip['route']['steps'][:trip['index']])
                    token = tokens[position]
                    if token.split(':')[1] == '2':
                        try:
                            sections = [line['points'] for line in await self.odsay.lanes([token]) if line['type'] == 'subway']
                        except ApiError:
                            pass
            opposite = None
            if step and step['type'] == 'subway' and trip.get('aboard'):
                try:
                    sides = await verified_sides(step, self.stations, trip['lang'])
                    station = sides.get('opposite') or {}
                    if valid_point(station.get('location')):
                        opposite = station['location']
                except ApiError:
                    pass
            return {'sections': sections, 'opposite': opposite}
        if action == 'geometry':
            return await self._bus_geometry(trip)
        if action == 'overview':
            option = data.get('option')
            if option is None:
                plan = trip['route']
            elif isinstance(option, int) and not isinstance(option, bool) and trip.get('options') and 0 <= option < len(trip['options']):
                plan = trip['options'][option]
            else:
                raise code(400, 'input')
            drawn = local_lines(plan)
            if drawn is not None:
                return {'lines': drawn}
            segments = map_segments(plan.get('mapObject') or '')
            if not segments:
                return {'lines': []}
            return {'lines': await self.odsay.lanes(segments)}
        if action == 'clarify':
            return {'candidates': await candidates(self._check_step(trip), self.stations, trip['lang'])}
        if action == 'ask':
            nxt, answer = await self._ask(trip, data)
            if not nxt:
                return {**trip, 'answer': answer}
            if not self.trips.replace(trip, nxt):
                raise code(409, 'state')
            return {**nxt, 'answer': answer}

        # Changing actions.
        nxt = {**trip, 'rev': trip['rev'] + 1, 'expires': now_ms() + EXPIRY_MS}
        step = self._step(trip)
        if action == 'select':
            option = data.get('option')
            if (not isinstance(option, int) or isinstance(option, bool) or not trip.get('options')
                    or not 0 <= option < len(trip['options']) or trip['index'] != 0 or trip.get('result')):
                raise code(409, 'state')
            nxt['route'] = trip['options'][option]
            nxt['options'] = None
        elif action == 'stage':
            if not isinstance(data.get('aboard'), bool):
                raise code(400, 'input')
            if not self._check_step(trip) or (step['type'] == 'walk' and data['aboard']):
                raise code(409, 'state')
            # A platform result must never be reused as an onboard reason to get off, and vice versa.
            nxt.update(aboard=data['aboard'], result=None, asked=0)
        elif action == 'language':
            if data.get('lang') not in LANGS:
                raise code(400, 'input')
            nxt['lang'] = data['lang']
        elif action == 'check':
            async with self.metrics.time('fieldCheck'):
                await self._check(trip, data, nxt)
            if data.get('source') == 'photo':
                self.metrics.count('photo.' + nxt['result']['status'])
        elif action == 'confirm-photo':
            await self._confirm_photo(trip, data, nxt)
        elif action == 'advance':
            if trip['index'] >= len(trip['route']['steps']):
                raise code(409, 'state')
            result = trip.get('result') or {}
            if result.get('status') == 'reverse' and result.get('onboard'):
                raise code(409, 'mustAlight')
            nxt['index'] += 1
            nxt['options'] = None
            self._reset(nxt)
        elif action in ('alight', 'reroute'):
            if trip['index'] >= len(trip['route']['steps']):
                raise code(409, 'state')
            result = trip.get('result') or {}
            if action == 'alight' and not (result.get('status') == 'reverse' and result.get('onboard')):
                raise code(409, 'state')
            nxt['origin'] = self._place(result['location'] if action == 'alight' else data.get('origin'))
            preview = result.get('recovery') or {}
            if preview.get('route') and preview['origin'] == nxt['origin'] and preview['lang'] == trip['lang']:
                chosen = preview
            else:
                options = await self.routes(nxt['origin'], trip['destination'], trip['lang'])
                chosen = prefer_same_line(options, step) if action == 'alight' else {'route': options[0], 'reason': 'first'}
            nxt.update(route=chosen['route'], rerouteReason=chosen['reason'], options=None, index=0)
            self._reset(nxt)
        else:
            raise code(400, 'input')
        if not self.trips.replace(trip, nxt):
            raise code(409, 'state')
        return nxt


def create_service(**kwargs) -> Service:
    return Service(**kwargs)

