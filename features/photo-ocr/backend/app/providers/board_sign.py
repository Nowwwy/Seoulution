"""Read arrows in the band above a pair of neighbouring station labels."""
import base64
from functools import lru_cache
from io import BytesIO
import re

from PIL import Image, ImageChops, ImageDraw, ImageOps

from ..agents.sign_reader import line_matches
from .city import term
from .numbered_board import outside_arrow
from .platform_sign import arrow_direction, components


@lru_cache(maxsize=1)
def arrow_templates():
    out = []
    for head in (0.36, 0.52, 0.70):
        x = round(40 * (1-head))
        for stroke in (2, 4, 6):
            arrow = Image.new('1', (41, 25))
            d = ImageDraw.Draw(arrow)
            d.line([(1,12), (39,12)], fill=1, width=stroke)
            d.line([(x,1), (39,12), (x,23)], fill=1, width=stroke)
            out.append(arrow)
        for half in (2, 4, 6):
            arrow = Image.new('1',(41,25))
            ImageDraw.Draw(arrow).polygon([(0,12-half),(x,12-half),(x,0),(40,12),(x,24),(x,12+half),(0,12+half)],fill=1)
            out.append(arrow)
    return out


def single_arrow(mask):
    w,h = mask.size
    if h < 6 or not .73 <= w/h <= 4.5:
        return None
    sample = mask.resize((41,25),Image.Resampling.NEAREST).convert('1')
    def score(m):
        return max(ImageChops.logical_and(m,t).histogram()[-1] /
                   max(1,ImageChops.logical_or(m,t).histogram()[-1]) for t in arrow_templates())
    left,right = score(ImageOps.mirror(sample)),score(sample)
    if max(left,right) >= .72 and abs(left-right) >= .14:
        return 1 if right>left else -1
    return arrow_direction(mask)


def word_boxes(words, aliases):
    boxes = []
    spellings={re.sub("[-']", "", a) for a in aliases}
    for w in words:
        cleaned = str(w['t']).strip('.,:;()[]·')
        if re.sub("[-']", "", term(cleaned)) in spellings and w['h']>0 and w['w']>0:
            boxes.append(w)
    return boxes


def between_labels(image, words, source_names, forward_names, reverse_names):
    """Use actual label positions, not the order of the words returned by OCR."""
    sets=[word_boxes(words,a) for a in (source_names,forward_names,reverse_names)]
    if not all(sets):
        return None
    pairs=[]
    for f in sets[1]:
        for r in sets[2]:
            fx,rx = f['x']+f['w']/2,r['x']+r['w']/2
            fy,ry = f['y']+f['h']/2,r['y']+r['h']/2
            h=max(f['h'],r['h'])
            if abs(fy-ry)>.8*h or abs(fx-rx)<2*h:
                continue
            top=min(f['y'],r['y'])
            above=[c for c in sets[0] if c['y']+c['h'] <= top and min(fx,rx)<c['x']+c['w']/2<max(fx,rx)]
            if above:
                lo=max(max(c['y']+c['h'] for c in above),top-5*h)
                # Include a same-row arrow only in the space between the printed labels.
                l,rr=sorted((f,r),key=lambda w:w['x'])
                for box in [(min(fx,rx),lo,max(fx,rx),top),(l['x']+l['w'],top,rr['x'],max(fy,ry)+h*.8)]:
                    if box[2]-box[0]>8 and box[3]-box[1]>5:
                        pairs.append((box,fx>rx))
    if not pairs:
        return None
    with Image.open(BytesIO(base64.b64decode(image.split(',',1)[1]))) as im:
        grey=ImageOps.exif_transpose(im).convert('L')
        votes=set()
        for box,forward_right in pairs:
            x0,y0,x1,y1=box
            for word in words:
                token=word['t'].strip()
                if x0<=word['x']+word['w']/2<=x1 and y0<=word['y']+word['h']/2<=y1:
                    if token in ('↔','⟷','⇄','⇆','↔️'):
                        return None
                    if token in ('←','⬅','⟵','⇐','→','➡','⟶','⇒'):
                        votes.add((token in ('→','➡','⟶','⇒'))==forward_right)
        for box,forward_right in pairs[:20]:
            region=grey.crop(tuple(map(round,box)))
            region.thumbnail((480,160))
            lo,hi=region.getextrema()
            if hi-lo<40:
                continue
            for part in (.40,.58):
                threshold=lo+(hi-lo)*part
                for polarity in (False,True):
                    mask=region.point(lambda v: 255 if (v>threshold)==polarity else 0)
                    for rect in components(mask):
                        way=single_arrow(mask.crop(rect))
                        if way:
                            votes.add((way>0)==forward_right)
        return votes.pop() if len(votes)==1 else None


def board_context(city, step, evidence, lang):
    if step.get('type')!='subway' or evidence.get('next'):
        return None
    lines=evidence.get('unlabelledLines') or []
    visible=set(city.sign_station_names(lines))
    current=evidence.get('current')
    toward=evidence.get('toward')
    if current:
        visible.add(city.rail_names.get(term(current),current))
    if toward:
        visible.add(city.rail_names.get(term(toward),toward))
    if len(visible)>3 or any(re.search(r'출구|환승|exit|transfer',s,re.I) for s in lines):
        return None
    if evidence.get('line') and not any(line_matches(evidence['line'],l) for l in step['linesKo']):
        return None
    codes={n for s in lines for n in re.findall(r'(?<!\w)([1-9]\d{2,3})(?!\w)',s)}
    latin=[term(w) for s in lines for w in re.findall('[a-zA-Z]{5,}',s)]
    stops=step.get('railStops') or [{'nameKo':step.get('fromKo')},{'nameKo':step.get('nextKo')}]
    candidates=[]
    for a,b in zip(stops,stops[1:]):
        for stop_id in city.rail_by_name.get(term(a.get('nameKo')),()):
            line,code=stop_id.split('/',1)
            if not any(line_matches(line,l) for l in step['linesKo']):
                continue
            sides=city.neighbours.get((line,stop_id),set())
            if len(sides)!=2:
                continue
            forward=[v for v in sides if term(b.get('nameKo')) in city.terms[v]]
            if len(forward)!=1:
                continue
            f=forward[0]; r=next(v for v in sides if v!=f)
            names={city.name(s) for s in (stop_id,f,r)}
            if visible-names or current and term(current) not in city.terms[stop_id]:
                continue
            # On a small photo the station number can disambiguate a noisy romanisation.
            roman=term(city.name(stop_id,'en'))
            roman_ok=roman in latin or (len(roman)>=5 and roman+roman[-1] in latin)
            anchored=(current and term(current) in city.terms[stop_id] and (toward or len(visible)>1)) or (
                code in codes and (city.name(stop_id) in visible or roman_ok))
            codes_by_side = {f.split('/',1)[1],r.split('/',1)[1]}
            numbered = [(boxes,code_pair[0] == f.split('/',1)[1])
                        for boxes,code_pair in evidence.get('_numbered',[]) if set(code_pair)==codes_by_side]
            scene_id=(evidence.get('_sceneBoard') or {}).get('id')
            if names!=visible and not anchored and len(numbered)!=1 and scene_id!=stop_id:
                continue
            if toward and not any(term(toward) in city.terms[v] for v in sides):
                continue
            candidates.append((stop_id,f,r,numbered))
    if len(candidates)!=1:
        return None
    c,f,r,numbered=candidates[0]
    def entry(s):
        return dict(name=city.name(s,lang),nameKo=city.name(s),**city.point(s))
    return {'ids':(c,f,r),'numbered':numbered,'current':entry(c),'forward':entry(f),'opposite':entry(r)}


def board_arrow(city, ctx, evidence, image):
    if evidence.get('toward') and evidence.get('clear') and 'toward' not in (evidence.get('unreadable') or []):
        target=term(evidence['toward'])
        if target in city.terms[ctx['ids'][1]]: return True
        if target in city.terms[ctx['ids'][2]]: return False
    scene=evidence.get('_sceneBoard') or {}
    if scene.get('id')==ctx['ids'][0] and scene.get('arrow'):
        if scene['arrow']==ctx['forward']['nameKo']:return True
        if scene['arrow']==ctx['opposite']['nameKo']:return False
    if ctx.get('numbered') and image:
        boxes,forward_left=ctx['numbered'][0]
        decision=outside_arrow(image,boxes,forward_left)
        if decision is not None:
            return decision
    words=evidence.get('_boardWords') or []
    if not words or not image:
        return None
    aliases=[city.terms[s] | {s.split('/',1)[1]} for s in ctx['ids']]
    return between_labels(evidence.get('_boardImage') or image,words,*aliases)
