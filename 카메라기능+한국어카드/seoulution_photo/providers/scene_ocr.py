"""Read photographed station signs locally. Station names are resolved without the user's route."""
import base64
from functools import lru_cache
from io import BytesIO
from pathlib import Path
import re
from threading import Lock

from PIL import Image, ImageOps

from .city import term
from .device_ocr import literal_evidence, CURRENT_LABEL, NEXT_LABEL, station_phrase
from .train_display import display_columns
from . import tess_words
from .scene_context import context_clues, resolve_clues, scoped_labels

_lock = Lock()


@lru_cache(maxsize=1)
def engine():
    import onnxruntime
    onnxruntime.disable_telemetry_events()
    from rapidocr import RapidOCR, LangRec, ModelType, OCRVersion
    weights=Path(__file__).resolve().parents[1]/'assets'/'ocr-models'/'korean_PP-OCRv5_rec_mobile.onnx'
    return RapidOCR(params={
        **({'Rec.model_path':str(weights)} if weights.is_file() else {}),
        'Global.log_level':'error', 'Global.use_cls':False, 'Global.text_score':.45,
        'Rec.lang_type':LangRec.KOREAN, 'Rec.ocr_version':OCRVersion.PPOCRV5,
        'Rec.model_type':ModelType.MOBILE, 'EngineConfig.onnxruntime.intra_op_num_threads':3,
        'EngineConfig.onnxruntime.inter_op_num_threads':1,
    })


def detect(image, width, height):
    view = image.resize((width,height),Image.Resampling.LANCZOS)
    observed = engine()(view)
    regions = []
    if observed.boxes is None:return regions
    for text, confidence, corners in zip(observed.txts, observed.scores, observed.boxes):
        left,top = corners.min(axis=0)
        right,bottom = corners.max(axis=0)
        regions.append(dict(t=text.strip(), score=float(confidence), x=left*image.width/width,
                            y=top*image.height/height, w=(right-left)*image.width/width,
                            h=(bottom-top)*image.height/height))
    return regions


def close_name(detected, aliases):
    # Repair one inserted syllable only when a separately read station code identifies this name.
    return any(detected == alias or (len(alias)>=2 and len(detected)==len(alias)+1 and
               any(detected[:i]+detected[i+1:]==alias for i in range(len(detected)))) for alias in aliases)


def same_panel(number, label):
    dx=abs((number['x']+number['w']/2)-(label['x']+label['w']/2))
    dy=(label['y']+label['h']/2)-(number['y']+number['h']/2)
    return (dx<max(label['w']*.7,number['w']) and 0<dy<3.1*max(label['h'],number['h'])) or (
        -label['h']*.75 < dy < label['h']*.75 and dx < label['w']*1.45+number['w'])


def plaque_for(image, word):
    # A blue name plate on an older horizontal station strip is visually distinct from the side panels.
    import numpy as np
    import cv2
    x,y,w,h=(word[k] for k in ('x','y','w','h'))
    patch=image.crop((max(0,int(x)),max(0,int(y)),min(image.width,int(x+w)+1),min(image.height,int(y+h)+1)))
    hsv=cv2.cvtColor(np.asarray(patch),cv2.COLOR_RGB2HSV)
    hue,sat,val=cv2.split(hsv)
    return float(((hue>=90)&(hue<=145)&(sat>=34)&(val>=24)).mean())>.52


def platform_band(image):
    """Find a coloured station strip that continues on both sides of a central plaque."""
    import cv2
    import numpy as np
    thumb=image.copy()
    thumb.thumbnail((480,480),Image.Resampling.BILINEAR)
    hsv=cv2.cvtColor(np.asarray(thumb),cv2.COLOR_RGB2HSV)
    h,w=hsv.shape[:2]
    intervals=[]
    for row in range(h):
        hues,saturation,value=hsv[row].T
        vivid=(saturation>=85)&(value>=85)
        left=hues[w//12:w//3][vivid[w//12:w//3]]
        right=hues[2*w//3:11*w//12][vivid[2*w//3:11*w//12]]
        if min(left.size,right.size)<.10*w:continue
        hue=int(np.median(left))
        diff=np.abs(right.astype(int)-hue)
        if np.count_nonzero(np.minimum(diff,180-diff)<=12)<.10*w:continue
        if intervals and row==intervals[-1][1]+1:intervals[-1][1]=row
        else:intervals.append([row,row])
    bands=[(a*image.height/h,(b+1)*image.height/h) for a,b in intervals if .016*h<b-a<.24*h]
    return bands


def band_station(city,words,bands,width):
    """Require a matching printed code, name and lateral neighbour on the same band."""
    exact=[(city.rail_names.get(printed_name(w['t'])),w) for w in words if w['score']>=.74]
    candidates={}
    for code in words:
        if code['score']<.80:continue
        for sid in city.rail_code_ids.get(code['t'],()):
            near={city.name(n) for n in city.neighbours.get((sid.partition('/')[0],sid),())}
            for name,label in exact:
                if name!=city.name(sid):continue
                mid=label['x']+label['w']/2
                if not .20*width<=mid<=.80*width:continue
                for top,bottom in bands:
                    thickness=bottom-top
                    def on_band(box):
                        return top-.4*thickness<=box['y']+box['h']/2<=bottom+.4*thickness
                    if not on_band(code) or not on_band(label):continue
                    if abs(code['x']+code['w']/2-mid)>max(label['w']*1.5,thickness*3):continue
                    sides={}
                    for other,box in exact:
                        dx=box['x']+box['w']/2-mid
                        if other in near and on_band(box) and abs(dx)>.55*(box['w']+label['w']):
                            sides.setdefault(other,set()).add('right' if dx>0 else 'left')
                    if sides and all(len(side)==1 for side in sides.values()):
                        candidates[sid]=(label,{k:next(iter(v)) for k,v in sides.items()})
    return candidates


def printed_name(token):
    text=re.sub(r'^[←→➡⬅\s]+|[←→➡⬅\s]+$','',token)
    return term(re.sub(r'[（(][^()（）]{1,25}[)）]$','',text))


def strip_arrow(image, main, neighbors, words):
    """Read only the horizontal band between a current name and its printed neighbour."""
    import cv2
    import numpy as np
    from .board_sign import single_arrow
    votes=set()
    for neighbour,label in neighbors:
        cx=main['x']+main['w']/2
        nx=label['x']+label['w']/2
        right=nx>cx
        arrow='→' if right else '←'
        if (not right and main['t'].lstrip().startswith(arrow)) or (right and main['t'].rstrip().endswith(arrow)):
            votes.add(neighbour)
            continue
        x0=int(main['x']+main['w'] if right else label['x']+label['w'])
        x1=int(label['x'] if right else main['x'])
        hy=min(main['h'],label['h'])
        cy=(main['y']+main['h']/2+label['y']+label['h']/2)/2
        y0,y1=max(0,int(cy-hy)),min(image.height,int(cy+hy))
        if x1-x0<8 or y1-y0<8:continue
        gray=np.asarray(image.crop((x0,y0,x1,y1)).convert('L'))
        span=max(gray.shape)
        scale=min(1,420/span)
        gray=cv2.resize(gray,None,fx=scale,fy=scale,interpolation=cv2.INTER_AREA)
        for polarity in (cv2.THRESH_BINARY,cv2.THRESH_BINARY_INV):
            _,ink=cv2.threshold(gray,0,255,polarity|cv2.THRESH_OTSU)
            for w in words:
                if w['t'].strip() in ('←','→'):
                    continue
                # Suppress recognised lettering; the target arrow has to be a separate graphic.
                l,t=round((w['x']-x0)*scale),round((w['y']-y0)*scale)
                r,b=round((w['x']+w['w']-x0)*scale),round((w['y']+w['h']-y0)*scale)
                cv2.rectangle(ink,(l,t),(r,b),0,-1)
            n,_,stats,_=cv2.connectedComponentsWithStats(ink)
            for l,t,w,h,area in stats[1:n]:
                if .25*hy*scale<=h<=1.40*hy*scale and l>0 and t>0 and l+w<ink.shape[1] and t+h<ink.shape[0]:
                    direction=single_arrow(Image.fromarray(ink[t:t+h,l:l+w]))
                    if direction==(1 if right else -1):votes.add(neighbour)
    return next(iter(votes)) if len(votes)==1 else None


def band_arrow(image, main, neighbors, sides, adjacent_names, words):
    """Locate a printed arrow on the horizontal line of a verified station/name strip."""
    import cv2
    import numpy as np
    from .board_sign import single_arrow
    if not neighbors or len(adjacent_names)!=2 or not sides:
        return None
    by_side={s:{n for n,position in sides.items() if position==s} for s in ('left','right')}
    if any(len(v)>1 for v in by_side.values()):
        return None
    cx=main['x']+main['w']/2
    # Follow the printed neighbour row; the current name is often above this baseline.
    reference=max(neighbors,key=lambda v:(bool(re.search('[가-힣]',v[1]['t'])),v[1]['h']))[1]
    cy=reference['y']+reference['h']/2
    h=max(5,reference['h'])
    span=max(abs(w['x']+w['w']/2-cx) for _,w in neighbors)+3*h
    x0,y0=max(0,int(cx-span)),max(0,int(cy-1.1*h))
    x1,y1=min(image.width,int(cx+span)),min(image.height,int(cy+1.1*h))
    if x1<=x0 or y1<=y0:return None
    region=np.asarray(image.crop((x0,y0,x1,y1)).convert('L'))
    scale=min(5,48/h,1600/region.shape[1])
    region=cv2.resize(region,None,fx=scale,fy=scale,interpolation=cv2.INTER_CUBIC)
    region=cv2.GaussianBlur(region,(0,0),max(.55,.32*scale))
    unit=h*scale
    votes={}
    for part in (2,4,6,8,10,*range(12,91,6),94,96,98):
        threshold=np.percentile(region,part)
        for invert in (False,True):
            ink=np.uint8(region<threshold if invert else region>threshold)*255
            n,_,stats,_=cv2.connectedComponentsWithStats(ink)
            for l,t,w,hh,area in stats[1:]:
                if not (.29*unit<=hh<=2.15*unit and .74*hh<=w<=2.9*hh and
                        l>0 and t>0 and l+w<ink.shape[1] and t+hh<ink.shape[0]):continue
                x=x0+(l+w/2)/scale; y=y0+(t+hh/2)/scale
                if abs(x-cx)<main['w']*.5 or abs(y-cy)>.78*h:continue
                if any(v['x']<=x<=v['x']+v['w'] and v['y']<=y<=v['y']+v['h']
                       for v in words if any(ch.isalnum() for ch in v['t'])):continue
                side='left' if x<cx else 'right'
                direction=single_arrow(Image.fromarray(ink[t:t+hh,l:l+w]))
                if direction!=(-1 if side=='left' else 1):continue
                # Require the same actual glyph at multiple contrast levels.
                key=(side,round(x/max(h*.45,1)),round(y/max(h*.45,1)))
                votes.setdefault(key,set()).add(part)
    winners={s for (s,_,_),levels in votes.items() if len(levels)>=3}
    if len(winners)!=1:return None
    side=winners.pop()
    other='right' if side=='left' else 'left'
    targets=by_side[side] or (adjacent_names-by_side[other])
    return next(iter(targets)) if len(targets)==1 else None


def identify(city,image,words,bands=()):
    # All stations compete before a route can influence the result.
    codes=[w for w in words if w['score']>=.80 and re.fullmatch(r'[0-9]{3,4}',w['t'])]
    exact=[(city.rail_names[printed_name(w['t'])],w) for w in words if w['score']>=.65 and printed_name(w['t']) in city.rail_names]
    candidates=set()
    for code in codes:
        for st in city.rail_code_ids.get(code['t'],()):
            if any(w['score']>=.54 and same_panel(code,w) and close_name(printed_name(w['t']),city.terms[st])
                   for w in words if re.search('[가-힣a-zA-Z]',w['t'])):
                candidates.add(st)
    striped=band_station(city,words,bands,image.width) if bands else {}
    candidates.update(striped)
    # A central name panel plus a different, adjacent name in the horizontal strip.
    horizontal={}
    painted={id(w):plaque_for(image,w) for _,w in exact}
    for name,w in exact:
        if not painted[id(w)]:continue
        for other,v in exact:
            if other==name or painted[id(v)]:continue
            # A clearly read station code plus its name independently anchors this plate.
            confirmed=any(city.name(st)==name for st in candidates)
            if v['score']<(.70 if confirmed else .78):continue
            dx=(v['x']+v['w']/2)-(w['x']+w['w']/2)
            dy=abs((v['y']+v['h']/2)-(w['y']+w['h']/2))
            if abs(dx)<.55*(v['w']+w['w']) or dy>1.35*max(w['h'],v['h']):continue
            for st in city.rail_by_name[term(name)]:
                if any(city.name(n)==other for n in city.neighbours.get((st.partition('/')[0],st),())):
                    horizontal.setdefault(st,{}).setdefault(other,set()).add('right' if dx>0 else 'left')
    # On standard line strips the biggest station name sits between its two verified neighbours.
    centers=set()
    for st in candidates:
        neighbors={city.name(n) for n in city.neighbours.get((st.partition('/')[0],st),())}
        if len(neighbors)!=2:continue
        for name,w in exact:
            if name!=city.name(st):continue
            left,right=set(),set()
            for other,v in exact:
                if other not in neighbors or v['h']*1.12>w['h'] or abs(v['y']+v['h']/2-w['y']-w['h']/2)>w['h']*.95:continue
                (left if v['x']<w['x'] else right).add(other)
            if left and right and left.isdisjoint(right):centers.add(st)
    # On a cropped strip the neighbour's number also identifies that neighbour.
    # Give the central name plate priority only with independent size and topology evidence.
    if len(candidates)>1 and not centers:
        sizes={st:max((w['h'] for name,w in exact if name==city.name(st) and re.search('[가-힣]',w['t'])),default=0)
               for st in candidates}
        ranked=sorted(sizes,key=sizes.get,reverse=True)
        winner=ranked[0]
        if sizes[ranked[1]] and sizes[winner]>1.5*sizes[ranked[1]] and all(
                st in city.neighbours.get((winner.partition('/')[0],winner),()) for st in ranked[1:]):
            centers.add(winner)
    # A coloured neighbour can also look like a painted plaque. Code + name +
    # neighbouring strip identifies which of those labels is the station itself.
    candidates = centers or (candidates if striped else candidates | horizontal.keys())
    if len(candidates)!=1:return None
    station=next(iter(candidates))
    sides={k:next(iter(v)) for k,v in horizontal.get(station,{}).items() if len(v)==1}
    if station in striped:
        sides.update(striped[station][1])
    near={city.name(n) for n in city.neighbours.get((station.partition('/')[0],station),())}
    central=sorted((w for k,w in exact if k==city.name(station)), key=lambda w:w['h'],reverse=True)
    arrow=None
    if central:
        w=central[0]
        adjacent=[(k,v) for k,v in exact if k in near and v['score']>=.70
                  and abs(v['y']+v['h']/2-w['y']-w['h']/2)<1.3*max(w['h'],v['h'])
                  and abs(v['x']+v['w']/2-w['x']-w['w']/2)>.55*(w['w']+v['w'])]
        if station in centers:
            for k,v in adjacent:
                sides[k]='right' if v['x']>w['x'] else 'left'
        if station in striped:
            from .strip_glyph import strip_glyph
            arrow=strip_glyph(image,bands,w,sides,near,words)
        if not arrow:
            arrow=strip_arrow(image,w,adjacent,words)
        if not arrow:
            arrow=band_arrow(image,w,adjacent,sides,near,words)
    # Stacked diagrams put both neighbours below the current station. Both must be
    # independently read and must be actual neighbours on this particular line.
    if not arrow and central and len(near)==2:
        from .diagram_arrow import diagram_reading, strip_reading, middle_arrow
        main=central[0]
        pairs={}
        for name,box in exact:
            if name in near and box['score']>=.72 and re.search('[가-힣]',box['t']):
                if name not in pairs or box['score']>pairs[name]['score']:
                    pairs[name]=box
        if len(pairs)==2:
            (a,left),(b,right)=sorted(pairs.items(),key=lambda item:item[1]['x'])
            side=middle_arrow(image,main,left,right) or diagram_reading(image,main,left,right)
            if side:
                sides={a:'left',b:'right'}
                arrow=a if side=='left' else b
            else:
                arrow=strip_reading(image,main,pairs,words)
    return {'id':station,'current':city.name(station),'sides':sides,'arrow':arrow, 'confirmedStrip':station in striped}


def panel_regions(image):
    """Find sign-sized rectangles, then cover off-centre small lettering with overlapping crops."""
    import cv2
    import numpy as np
    if max(image.size)<1300:return []
    scale=min(1,960/max(image.size))
    thumb=np.asarray(image.resize((max(1,round(image.width*scale)),max(1,round(image.height*scale)))).convert('L'))
    edges=cv2.Canny(cv2.GaussianBlur(thumb,(3,3),0),35,105)
    edges=cv2.morphologyEx(edges,cv2.MORPH_CLOSE,np.ones((3,5),np.uint8))
    contours,_=cv2.findContours(edges,cv2.RETR_LIST,cv2.CHAIN_APPROX_SIMPLE)
    found=[]
    for cont in contours:
        x,y,w,h=cv2.boundingRect(cont)
        if not (w>=50 and h>=15 and 1.15<=w/h<=13 and .002<=w*h/edges.size<=.38):continue
        density=cv2.contourArea(cont)/(w*h)
        if density<.58:continue
        pad=max(8,h*.32)
        box=(max(0,round((x-pad)/scale)),max(0,round((y-pad)/scale)),
             min(image.width,round((x+w+pad)/scale)),min(image.height,round((y+h+pad)/scale)))
        found.append((density*w*h,box))
    result=[]
    for _,box in sorted(found,reverse=True):
        if any(sum(abs(a-b) for a,b in zip(box,old))<.18*(box[2]-box[0]+box[3]-box[1]) for old in result):continue
        result.append(box)
        if len(result)==3:break
    w,h=image.size
    for x,y in ((0,0),(.43,0),(0,.43),(.43,.43)):
        result.append((round(x*w),round(y*h),round((x+.57)*w),round((y+.57)*h)))
    return result


def reading_views(image, sizes):
    scale=min(2,900/max(image.size))
    yield capped_words(image,max(1,round(image.width*scale)),max(1,round(image.height*scale))),False
    for width,height in sizes:
        yield detect(image,width,height),False
    for box in panel_regions(image):
        view=image.crop(box)
        scale=min(2.5,1080/max(view.size))
        words=detect(view,max(1,round(view.width*scale)),max(1,round(view.height*scale)))
        for word in words:
            word['x']+=box[0]
            word['y']+=box[1]
        yield words,True


def deskew(image):
    """Use agreement of long physical edges to straighten a tilted photo."""
    import cv2
    import numpy as np
    thumb=image.convert('L')
    thumb.thumbnail((780,780),Image.Resampling.LANCZOS)
    edge=cv2.Canny(np.asarray(thumb),50,140)
    lines=cv2.HoughLinesP(edge,1,np.pi/180,32,minLineLength=max(24,thumb.width//13),maxLineGap=8)
    if lines is None:return None
    angles=[];weights=[]
    for x,y,r,b in lines.reshape(-1,4):
        angle=np.degrees(np.arctan2(float(b-y),float(r-x)))
        angle=(angle+90)%180-90
        if abs(angle)<=35:
            angles.append(angle);weights.append(np.hypot(float(r-x),float(b-y)))
    if len(angles)<3:return None
    a=np.array(angles);w=np.array(weights)
    support=np.array([w[np.abs(a-k)<2.5].sum() for k in a])
    k=a[support.argmax()];near=np.abs(a-k)<2.5
    if near.sum()<3 or w[near].sum()<.45*w.sum():return None
    angle=float(np.average(a[near],weights=w[near]))
    if abs(angle)<2.5:return None
    view=image.copy()
    view.thumbnail((2100,2100),Image.Resampling.LANCZOS)
    return view.rotate(angle,Image.Resampling.BICUBIC,expand=True)


def capped_words(image,width,height):
    """Use the already-loaded model; caller holds the OCR lock."""
    model=engine()
    # Keep long, thin strips from being expanded to several thousand pixels.
    old_type,old_length=model.cfg.Det.limit_type,model.cfg.Det.limit_side_len
    try:
        model.cfg.Det.limit_type,model.cfg.Det.limit_side_len='max',736
        if model.text_det is not None:
            model.text_det.limit_type,model.text_det.limit_side_len='max',736
        return detect(image,width,height)
    finally:
        model.cfg.Det.limit_type,model.cfg.Det.limit_side_len=old_type,old_length
        if model.text_det is not None:
            model.text_det.limit_type,model.text_det.limit_side_len=old_type,old_length


def lacks_text_edges(image):
    """Skip repeated OCR on an image without even one sharp local stroke at native resolution."""
    import cv2
    import numpy as np
    gray=np.asarray(image.convert('L'))
    edges=cv2.Laplacian(gray,cv2.CV_16S)
    low,high,_min_pos,_max_pos=cv2.minMaxLoc(edges)
    return max(-low,high)<16


def quick_strip(image, city, bands):
    """Read one likely name board without scaling the short edge up to 736 pixels."""
    if not bands:
        return None
    # Seats and carriage walls can also form coloured bands. Try the thinnest sign-sized band once.
    sign_bands=[(a,b) for a,b in bands if (b-a)/image.width<.15]
    if not sign_bands:return None
    a,b=min(sign_bands,key=lambda band:band[1]-band[0])
    margin=max((b-a)*1.2,image.width*.045)
    top=max(0,int(a-margin))
    crop=image.crop((0,top,image.width,min(image.height,int(b+margin))))
    width=850
    with _lock:
        words=capped_words(crop,width,max(1,int(crop.height*width/crop.width)))
    for word in words:
        word['y']+=top
    if any(re.search(r'출구|환승|출입구|transfer|exit',w['t'],re.I) for w in words):
        return None
    board=identify(city,image,words,[(a,b)])
    if board and board.get('arrow'):
        return {'_sceneBoard':board,'current':board['current'],'_boardWords':words,
                'unlabelledLines':[board['current'],*board['sides']]}
    return None


def warm_reader():
    """Load the recognizer and detector before a passenger submits their first photo."""
    from PIL import ImageDraw
    sample=Image.new('RGB',(240,76),'white')
    ImageDraw.Draw(sample).text((12,12),'SEOUL 123',fill='black',font_size=32)
    with _lock:
        engine()(sample)


def read_scene(photo, city):
    with Image.open(BytesIO(base64.b64decode(photo.partition(',')[2]))) as src:
        if max(src.size)>4096:return {}
        image=ImageOps.exif_transpose(src).convert('RGB')
    if lacks_text_edges(image):return {'_noTextEdges':True}
    bands=platform_band(image)
    rapid=quick_strip(image,city,bands)
    if rapid:return rapid
    result=_read_image(image,city,bands)
    previous=result.get('_sceneBoard')
    if previous and previous.get('confirmedStrip'):
        return result
    if previous and not previous.get('arrow') and max(image.size)>2000:
        # Distant text and photographed screens can become clearer when moiré is averaged.
        smaller=image.copy()
        smaller.thumbnail((1800,1800),Image.Resampling.LANCZOS)
        second=_read_image(smaller,city)
        board=second.get('_sceneBoard')
        if board and board['id']==previous['id'] and board.get('arrow'):
            # OCR coordinates from the retry are not original-image coordinates.
            return {k:v for k,v in second.items() if k!='_boardWords'}
    if previous and not previous.get('arrow'):
        from .numbered_board import numbered_cells,badge_readings,outside_arrow
        line=previous['id'].partition('/')[0]
        adjacent={sid.partition('/')[2]:city.name(sid) for sid in city.neighbours.get((line,previous['id']),())}
        # Isolated number disks provide independent anchors even when the adjacent
        # name wraps onto a second line or OCR mistakes its first syllable.
        if len(adjacent)==2:
            cells=numbered_cells(photo)
            if cells:
                sheet,pairs=cells
                with Image.open(BytesIO(base64.b64decode(sheet.partition(',')[2]))) as labels, _lock:
                    tokens=detect(labels.convert('RGB'),*labels.size)
                choices=set()
                for pair,codes in badge_readings(tokens,pairs):
                    if set(codes)!=set(adjacent):continue
                    left=outside_arrow(photo,pair,True)
                    if left is not None:choices.add(adjacent[codes[0 if left else 1]])
                if len(choices)==1:
                    return {**result,'_sceneBoard':{**previous,'arrow':choices.pop()}}
        if max(image.size)<=650:
            # Suppress photographed-screen grid patterns before trying a second view.
            from PIL import ImageFilter
            v=image.resize((image.width*2,image.height*2),Image.Resampling.BICUBIC)
            v=v.filter(ImageFilter.GaussianBlur(.65))
            retry=_read_image(v,city)
            board=retry.get('_sceneBoard') or {}
            if board.get('id')==previous['id'] and board.get('arrow'):
                return {k:v for k,v in retry.items() if k!='_boardWords'}
    if not (result.get('clear') or result.get('_placeSign') or result.get('_loop') or
            (previous and previous.get('arrow'))) and max(image.size)>=550:
        view=deskew(image)
        if view is not None:
            retry=_read_image(view,city)
            board=retry.get('_sceneBoard') or {}
            if (not result.get('current') or not retry.get('current') or result['current']==retry['current']) and (
                    retry.get('clear') or retry.get('_placeSign') or retry.get('_loop') or board.get('arrow')):
                return {k:v for k,v in retry.items() if k!='_boardWords'}
    return result


def _read_image(image,city,bands=None):
    if bands is None:bands=platform_band(image)
    tiny=max(image.size)<550
    factor=min(3,1150/max(image.size))
    sizes=[(max(1,round(image.width*factor)),max(1,round(image.height*factor)))]
    if tiny:
        sizes.extend([image.size,(min(1700,image.width*4),min(1400,image.height*3))])
    else:
        sizes.append((round(sizes[0][0]*.72),round(sizes[0][1]*.72)))
    if bands:
        scale=850/max(image.size)
        fast=(max(1,int(image.width*scale)), max(1,int(image.height*scale)))
        sizes=[fast,*(size for size in sizes if size!=fast)]
    words=[]
    current_labels=set()
    line_labels=set()
    board_result=None
    tile_words=[]
    entrance_marker=False
    station_codes=set()
    votes={k:set() for k in ("gate","loop","map","display","next")}
    with _lock:
        extra, tess_rows = [], []
        def supplemental_words():
            if not tess_words.available():
                return [], []
            try:
                return tess_words.detect_words(image,city.rail_names)
            except (OSError, RuntimeError, ImportError):
                return [], []
        for attempt,(group,is_crop) in enumerate(reading_views(image,sizes)):
            if attempt==1:
                extra,tess_rows=supplemental_words()
                for key,values in context_clues(city,extra).items():
                    votes[key].update(values)
            observed=[w['t'].strip() for w in group if w['score']>=.72]
            entrance_marker |= any(re.search(r'지하철\s*입구|출입구|subway\s+entrance',v,re.I) for v in observed)
            station_codes.update(v for v in observed if re.fullmatch(r'\d{3,4}',v))
            for key,values in context_clues(city,group).items():
                votes[key].update(values)
            if not is_crop:
                words.extend(group)
            else:
                tile_words.extend(group)
            lines=[v['t'] for v in group if v['score']>=.64]
            explicit=literal_evidence('\n'.join(lines),'subway')
            cols=display_columns(group,CURRENT_LABEL,NEXT_LABEL,station_phrase)
            if cols:explicit.update(cols)
            positioned=scoped_labels(city,group)
            for field in ('current','next'):
                name=positioned.get(field)
                if name:
                    other=city.rail_names.get(term(explicit.get(field)))
                    if other and name!=other:
                        return {'_conflict':True,'unlabelledLines':[other,name]}
                    explicit[field]=name
            if positioned.get('next'):
                explicit.update(clear=True,unreadable=[])
            for role,labels in [('current',current_labels),('line',line_labels)]:
                value=explicit.get(role)
                if value:
                    label=city.rail_names.get(term(value)) if role=='current' else value
                    if label:labels.add(label)
            # Mixed or unknown station strings cannot become a next-stop observation.
            if explicit.get('next') and (explicit.get('clear') or (cols.get('next') and cols.get('current'))):
                recognized=city.rail_names.get(term(explicit['next']))
                if recognized:
                    explicit.update(next=recognized,clear=True,unreadable=[])
                    return explicit
            if explicit.get('clear') and explicit.get('toward') and not explicit.get('next'):
                recognized=city.rail_names.get(term(explicit['toward']))
                if recognized:
                    return {**explicit,'toward':recognized}
            visual_words=group if is_crop else words
            # Never feed Tesseract's extra syllable tokens into the legacy arrow
            # mask when its independent reading already found the sign.
            board=identify(city,image,visual_words,bands)
            if extra and not (board and board['arrow']):
                joined=[*visual_words,*extra]
                enhanced=identify(city,image,joined)
                if enhanced and (not board or (enhanced['id']==board['id'] and
                              (enhanced['arrow'] or len(enhanced['sides'])>len(board['sides'])))):
                    board,visual_words=enhanced,joined
            if not explicit.get('next') and extra and not is_crop and not board:
                # Text boxes from different engines stay separate for current/next display roles.
                labelled=literal_evidence('\n'.join(tess_rows),'subway')
                if labelled.get('clear') and labelled.get('next') and city.rail_names.get(term(labelled['next'])):
                    return {**labelled,'next':city.rail_names[term(labelled['next'])]}
                columns=display_columns(extra,CURRENT_LABEL,NEXT_LABEL,station_phrase)
                if columns.get('current') and columns.get('next') and all(
                        city.rail_names.get(term(columns[k])) for k in ('current','next')):
                    return {**columns,'clear':True,'unreadable':[]}

            if board:
                candidate={'_sceneBoard':board,'unlabelledLines':[city.name(board['id']),*board['sides']],
                           '_boardWords':list(visual_words),'current':board['current']}
                if board_result and board_result['_sceneBoard']['id']!=board['id']:
                    return {'unlabelledLines':list(dict.fromkeys(v['t'] for v in words))}
                if (board['arrow'] or board['confirmedStrip']) and not entrance_marker:return candidate
                if not board_result or len(board['sides'])>=len(board_result['_sceneBoard']['sides']):
                    board_result=candidate

        if not board_result and not any(votes[k] for k in ('loop','map','display','next','gate')):
            from .entrance_sign import read_pole
            name=read_pole(city,image)
            if not name and max(image.size)>2500:
                # Preserve distant vertical characters at two independent sampling scales.
                thumb=image.copy()
                thumb.thumbnail(tuple(round(v*.88) for v in image.size),Image.Resampling.LANCZOS)
                name=read_pole(city,thumb)
            if name:votes['gate'].add(name)
    contextual=resolve_clues(votes)
    if board_result:
        if contextual.get('_placeSign')=='entrance' and contextual['current']==board_result['current']:
            return contextual
        if entrance_marker:
            current=board_result['_sceneBoard']
            supported={city.name(st) for number in station_codes for st in city.rail_code_ids.get(number,())}
            if supported=={current['current']}:
                return {'_placeSign':'entrance','current':current['current']}
            return {'unlabelledLines':[current['current']]}
        # Overlapping tiles share original pixel coordinates. A long station strip
        # may put the left and right station names in two different crops.
        if tile_words and not board_result['_sceneBoard'].get('arrow'):
            fused=[]
            for box in sorted([*words,*tile_words],key=lambda w:w['score'],reverse=True):
                if box['score']<.65:break
                if any(old['t']==box['t'] and abs(box['x']-old['x'])<.55*box['h'] and
                       abs(box['y']-old['y'])<.55*box['h'] for old in fused):continue
                fused.append(box)
                if len(fused)>=180:break
            board=identify(city,image,fused)
            if board and board['id']==board_result['_sceneBoard']['id'] and board.get('arrow'):
                return {**board_result,'_sceneBoard':board,'_boardWords':fused}
        return board_result
    if contextual:
        return {**contextual,'unlabelledLines':list(dict.fromkeys(v['t'] for v in words if v['score']>=.7))}

    # Keep legible clues even on a sign whose layout we have never seen. Unlabelled
    # names remain unlabelled and cannot become a train direction on their own.
    return {'current':next(iter(current_labels)) if len(current_labels)==1 else None,
            'line':next(iter(line_labels)) if len(line_labels)==1 else None,
            'unlabelledLines':list(dict.fromkeys(v['t'] for v in [*words,*extra] if v['score']>=.78))}
