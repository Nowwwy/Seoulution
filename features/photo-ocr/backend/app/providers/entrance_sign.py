"""Read upright Hangul stacked on subway entrance pylons, in either orientation."""
import re
from functools import lru_cache

from PIL import Image
from .scene_context import station
from . import tess_words


@lru_cache(maxsize=1)
def line_reader():
    from tesserocr import PyTessBaseAPI, OEM, PSM
    return PyTessBaseAPI(path=str(tess_words.DATA),lang='kor',oem=OEM.LSTM_ONLY,psm=PSM.SINGLE_LINE)


def poles(image):
    import cv2
    import numpy as np
    scale=min(1,1200/max(image.size))
    view=image.resize(tuple(max(1,round(v*scale)) for v in image.size),Image.Resampling.LANCZOS)
    hsv=cv2.cvtColor(np.asarray(view),cv2.COLOR_RGB2HSV)
    mask=cv2.inRange(hsv,(13,95,110),(39,255,255))
    n,_,stats,_=cv2.connectedComponentsWithStats(mask)
    options=[]
    for x,y,w,h,area in stats[1:n]:
        if not (9<=w<=view.width*.23 and .35<=w/h<=2.8 and area>.39*w*h):continue
        # A saturated yellow entrance badge borders a long, much darker sign face.
        for sign in (1,-1):
            edge=y+h if sign==1 else y
            y0,y1=sorted([edge,edge+sign*round(w*4.8)])
            y0=max(0,y0);y1=min(view.height,y1)
            if y1-y0<2.4*w:continue
            column=hsv[y0:y1,x+w//5:x+max(w//5+1,4*w//5),2]
            dark=(column<151).mean()
            if dark<.52:continue
            options.append((dark*min(w,50),(round(x/scale),round(y0/scale),round((x+w)/scale),round(y1/scale))))
    return [box for _,box in sorted(options,reverse=True)[:6]]


def rows_for_face(face):
    import cv2
    import numpy as np
    im=np.asarray(face.convert('L'))
    if im.shape[1]<9:return
    for left,right in ((.04,.96),(.08,.67),(.31,.94)):
        band=im[:,int(im.shape[1]*left):max(1,int(im.shape[1]*right))]
        resized=cv2.resize(band,(64,max(2,round(band.shape[0]*64/band.shape[1]))),interpolation=cv2.INTER_CUBIC)
        if resized.shape[0]>950:continue
        for low in (44,69):
            background=cv2.GaussianBlur(resized,(0,0),9)
            ink=((resized.astype(float)-background>low)&(resized>100))
            occupied=ink.sum(axis=1)>=3
            occupied=cv2.morphologyEx(occupied.astype('uint8')[:,None],cv2.MORPH_CLOSE,np.ones((3,1),'uint8'))[:,0]
            runs=np.flatnonzero(np.diff(np.r_[0,occupied,0]))
            cells=[]
            for y0,y1 in runs.reshape(-1,2):
                if not 7<=y1-y0<=60:continue
                ys,xs=np.where(ink[y0:y1])
                if not len(xs):continue
                l,r=np.percentile(xs,[1,99]).astype(int)
                if not .48<(r-l+1)/(y1-y0)<2.2:continue
                cells.append((y0,y1,l,r))
            for i in range(len(cells)):
                group=[]
                for y0,y1,l,r in cells[i:i+9]:
                    if group:
                        a,b,pl,pr=group[-1]
                        if y0-b>1.65*max(b-a,y1-y0) or not .55<(y1-y0)/(b-a)<1.85 or abs(l+r-pl-pr)>32:break
                    group.append((y0,y1,l,r))
                if len(group)<2:continue
                tiles=[]
                for y0,y1,l,r in group:
                    patch=resized[max(0,y0-2):y1+2,max(0,l-2):r+3]
                    patch=cv2.normalize(patch,None,0,255,cv2.NORM_MINMAX)
                    tile=cv2.resize(255-patch,(max(12,round(patch.shape[1]*44/patch.shape[0])),44))
                    tiles.append(np.pad(tile,((0,0),(3,3)),constant_values=255))
                yield Image.fromarray(np.pad(np.hstack(tiles),((12,12),(14,14)),constant_values=255))


def read_pole(city,image):
    if not tess_words.available():return None
    reader=line_reader()
    found={}
    try:
        for box in poles(image):
            seen=set()
            for row in rows_for_face(image.crop(box)):
                reader.SetImage(row)
                value=re.sub(r'\s+','',reader.GetUTF8Text() or '')
                confidence=reader.MeanTextConf()
                if confidence<66 or not re.fullmatch('[가-힣]{2,12}',value):continue
                name=station(city,value)
                if name:
                    seen.add(name)
                    found.setdefault(name,[]).append(confidence)
            if len(seen)>1:return None
    finally:
        reader.Clear()
        reader.ClearAdaptiveClassifier()
    candidates=[n for n,scores in found.items() if len(scores)>=2 and max(scores)>=80]
    return candidates[0] if len(candidates)==1 else None
