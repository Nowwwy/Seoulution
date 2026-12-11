"""Give an action for the part of the journey that the photo actually establishes."""
import re

from .sign_reader import line_matches
from ..providers.city import term


def loop_for_leg(city, step):
    if not any(line_matches(label,'2호선') for label in step.get('linesKo',())):return None
    codes=[]
    for role in ('fromKo','nextKo'):
        ids=city.rail_by_name.get(term(step.get(role)),[])
        main=[s for s in ids if re.fullmatch(r'2호선/2\d\d',s)]
        if len(main)!=1:return None
        codes.append(int(main[0].split('/')[1]))
    a,b=codes
    if not 201<=a<=243 or not 201<=b<=243:return None
    if f'2호선/{b}' not in city.neighbours.get(('2호선',f'2호선/{a}'),()):return None
    if (b-a)%43==1:return 'inner'
    if (a-b)%43==1:return 'outer'


def context_verdict(city, step, evidence, aboard, at_exit=False):
    circle=evidence.get('_loop')
    if circle:
        route=loop_for_leg(city,step)
        if not route:return None
        ok=circle==route
        return dict(status='match' if ok else 'directionMismatch',photoContext='loopYes' if ok else 'loopOther',
                    circle=circle,requiredCircle=route)
    source=evidence.get('_placeSign')
    name=evidence.get('current')
    if not name or source not in ('entrance','display','map'):return None
    def same(a):return a and term(a)==term(name)
    stops=step.get('railStops') or []
    hits=[i for i,s in enumerate(stops) if same(s.get('nameKo'))]
    after=stops[hits[0]+1] if len(hits)==1 and hits[0]+1<len(stops) else None
    expected={'nameKo':step.get('nextKo'),'name':step.get('next')}
    if after:expected={k:after.get(k) for k in ('name','nameKo')}
    if same(step.get('toKo')):
        key='arrivedDisplay' if source=='display' and aboard else 'atExitStation'
    elif at_exit:
        key='otherExitStation'
    elif same(step.get('fromKo')):
        key='rightEntrance' if source=='entrance' else 'atBoardStation'
    elif hits:
        key='stationAlongRoute'
    else:
        key='otherEntrance' if source=='entrance' else 'otherStation'
    return dict(status='placeMismatch' if key in ('otherEntrance','otherStation','otherExitStation') else 'placeMatch',
                photoContext=key,expected=expected,placeSource=source)
