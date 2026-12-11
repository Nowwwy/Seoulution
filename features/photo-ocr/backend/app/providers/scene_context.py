"""Read literal signs, without knowing the traveller's origin, destination or itinerary."""
import re
from .city import term
from .device_ocr import CURRENT_LABEL, NEXT_LABEL


def station(city, value):
    value=re.sub(r'(?:역|station|stn\.?)$', '', value.strip(), flags=re.I)
    return city.rail_names.get(term(value))


def scoped_labels(city, words):
    """Current/next values on the same display row, including widely spaced Hangul."""
    result={}
    headings=(('current',CURRENT_LABEL),('next',NEXT_LABEL),('map',r'현\s*위\s*치|현재\s*위치|you\s*are\s*here'))
    for first in words:
        if first['score']<.65:continue
        height=first['h'];cy=first['y']+height/2
        row=sorted((w for w in words if w['score']>=.60 and w['x']>=first['x']
                   and abs(w['y']+w['h']/2-cy)<.42*max(height,w['h'])),key=lambda w:w['x'])
        heading='';end=first['x']
        for i,label in enumerate(row[:3]):
            if label['x']-end>.8*height:break
            heading=(heading+' '+label['t']).strip(' :：');end=label['x']+label['w']
            marker=next((k for k,pat in headings if re.fullmatch(pat,heading,re.I)),None)
            if not marker:continue
            name='';pos=end
            for value in row[i+1:]:
                if value['x']-pos>1.85*height or value['x']<pos-.36*height:break
                token=value['t'].strip()
                if not re.fullmatch(r'[가-힣A-Za-z0-9 -]+',token) or re.search(
                        r'내리실|출입문|doors?|transfer|다음|이번|next|current',token,re.I):break
                name+=token;pos=value['x']+value['w']
            found=station(city,name)
            if found:result.setdefault(marker,set()).add(found)
            break
    return {k:next(iter(v)) for k,v in result.items() if len(v)==1}


def context_clues(city, words):
    texts=[w['t'].strip() for w in words if w['score']>=.67]
    roles=scoped_labels(city,words)
    loops=set()
    gates=set()
    korean_suffix=set()
    named=set()
    exit_text=False
    for value in texts:
        v=re.sub(r'\s+','',value).casefold().strip(' .,。')
        if v in ('외선순환','외선순환선','outercircleline','outerloop'):loops.add('outer')
        if v in ('내선순환','내선순환선','innercircleline','innerloop'):loops.add('inner')
        if re.search(r'출입구|번출구|(?:^|\b)exit(?:\s|\d|$)|entrance',value,re.I):exit_text=True
        # A subway entrance sometimes shares its sign with an underground mall.
        mall=re.fullmatch(r'([가-힣0-9]+역)지하(?:도)?쇼핑(?:센터|몰)',v)
        if mall:
            n=station(city,mall[1])
            if n:gates.add(n)
        n=station(city,value)
        if n:
            named.add(n)
            if re.search(r'(?:역|station|stn\.?)$',value,re.I):korean_suffix.add(n)
    if exit_text:
        gates.update(korean_suffix or (named if len(named)==1 else set()))
    return {'gate':gates,'loop':loops,'map':{roles['map']} if roles.get('map') else set(),
            'display':{roles['current']} if roles.get('current') else set(),
            'next':{roles['next']} if roles.get('next') else set()}


def resolve_clues(votes):
    # Multiple entrances or both directions on a route map are ambiguous.
    if any(len(values)>1 for values in votes.values()):return {}
    if votes['gate'] and not any(votes[k] for k in ('display','next','map','loop')):
        return {'_placeSign':'entrance','current':next(iter(votes['gate']))}
    if votes['map'] and not any(votes[k] for k in ('gate','display','next','loop')):
        return {'_placeSign':'map','current':next(iter(votes['map']))}
    if votes['next'] and not votes['map'] and not votes['gate']:
        return {'next':next(iter(votes['next'])),'current':next(iter(votes['display']),None),'clear':True,'unreadable':[]}
    if votes['loop'] and not votes['map'] and not votes['gate']:
        return {'_loop':next(iter(votes['loop'])),'current':next(iter(votes['display']),None)}
    if votes['display'] and not votes['map'] and not votes['gate']:
        return {'_placeSign':'display','current':next(iter(votes['display']))}
    return {}
