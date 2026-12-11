"""The host app supplies its selected transit leg; this module never generates a route."""
from typing import Annotated, Literal
from pydantic import BaseModel, Field, ConfigDict, StringConstraints

from .providers.city import station_index, term

Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class Leg(BaseModel):
    model_config = ConfigDict(extra='forbid')
    mode: Literal['subway', 'bus'] = 'subway'
    line: Label
    board: Label
    alight: Label
    stops: list[Label] = Field(default_factory=list, max_length=250)
    stopCode: str = Field(default='', pattern=r'^(?:[0-9]{5})?$')


class Context(BaseModel):
    model_config = ConfigDict(extra='forbid')
    leg: Leg
    state: Literal['platform', 'aboard']
    lang: Literal['ko', 'en', 'ja', 'zh'] = 'ko'

    def to_step(self):
        city = station_index()
        leg = self.leg

        def official(name):
            return city.rail_names.get(term(name), name) if leg.mode == 'subway' else name

        first, last = official(leg.board), official(leg.alight)
        ordered = [official(name) for name in leg.stops]
        # Incomplete or unordered host data must never supply an invented next station.
        if len(ordered) < 2 or ordered[0] != first or ordered[-1] != last:
            ordered = []
        stops = []
        for name in ordered:
            sid = city.station_id(name, leg.line) if leg.mode == 'subway' else None
            stops.append({'nameKo': name, 'name': city.name(sid, self.lang) if sid else name,
                          'nameEn': city.name(sid, 'en') if sid else '',
                          'location': city.point(sid) if sid else None})
        following = stops[1] if len(stops) > 1 else {}
        sid = city.station_id(first, leg.line)
        next_name = following.get('nameKo', '')
        return {'type': leg.mode, 'from': first, 'fromKo': first, 'to': last, 'toKo': last,
                'startId': sid, 'nextId': city.station_id(next_name, leg.line) or next_name,
                'next': following.get('name', ''), 'nextKo': next_name,
                'lines': [leg.line], 'linesKo': [leg.line], 'railStops': stops if leg.mode == 'subway' else [],
                'stopCode': leg.stopCode, 'stop': None}
