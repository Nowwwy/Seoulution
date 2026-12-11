"""Read an isolated, light-coloured arrow on a verified horizontal station strip."""
from functools import lru_cache

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter


@lru_cache(maxsize=64)
def outline(width, height):
    # Include the empty area around the printed strokes. This rejects many letter fragments.
    pad=max(2,round(height*.22))
    w,h=width+2*pad,height+2*pad
    glyph=Image.new('L',(w*5,h*5))
    draw=ImageDraw.Draw(glyph)
    x,y=(pad+1.1)*5,(pad+height/2)*5
    weight=max(3,round(height*.7))
    draw.line([(x+height*2.25,(pad+.5)*5),(x,y),(x+height*2.25,(pad+height-.5)*5)],
              fill=255,width=weight)
    draw.line([(x,y),((pad+width-1)*5,y)],fill=255,width=weight)
    return np.asarray(glyph.resize((w,h),Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(.5)))


def strip_glyph(image, bands, main, sides, neighbors, words):
    if len(neighbors)!=2 or not sides or len(set(sides.values()))!=len(sides):
        return None
    cy=main['y']+main['h']/2
    band=[(a,b) for a,b in bands if a-.4*(b-a)<=cy<=b+.4*(b-a)]
    if len(band)!=1:
        return None
    top,bottom=band[0]
    y0,y1=max(0,int(top)),min(image.height,int(bottom)+1)
    if y1<=y0:
        return None
    # Work at a fixed strip height. Taking the darkest channel enhances white ink on saturated ink.
    scale=min(3,30/(bottom-top))
    rgb=image.crop((0,y0,image.width,y1)).resize(
        (max(1,round(image.width*scale)),max(1,round((y1-y0)*scale))),Image.Resampling.BICUBIC)
    patch=np.asarray(rgb)
    grey=np.ascontiguousarray(patch.min(axis=2))
    saturation=cv2.cvtColor(patch,cv2.COLOR_RGB2HSV)[:,:,1]
    results={}
    left_edge, right_edge=main['x'],main['x']+main['w']
    for side in ('left','right'):
        x0,x1=(0,max(0,int(left_edge*scale))) if side=='left' else (int(right_edge*scale),grey.shape[1])
        tile=grey[:,x0:x1]
        for height in (6,8,10,12,14):
            for ratio in (1.0,1.2,1.5,1.8):
                pat=outline(round(height*ratio),height)
                h,w=pat.shape
                if min(tile.shape[0]-h,tile.shape[1]-w)<0:continue
                normal=cv2.matchTemplate(tile,pat,cv2.TM_CCOEFF_NORMED)
                mirror=cv2.matchTemplate(tile,cv2.flip(pat,1),cv2.TM_CCOEFF_NORMED)
                scores,opposite=(normal,mirror) if side=='left' else (mirror,normal)
                ys,xs=np.where((scores>=.81)&(scores-opposite>=.22))
                for y,x in zip(ys,xs):
                    cx,py=(x0+x+w/2)/scale,y0+(y+h/2)/scale
                    if not top+.15*(bottom-top)<py<bottom-.12*(bottom-top):continue
                    if any(v['x']<=cx<=v['x']+v['w'] and v['y']<=py<=v['y']+v['h']
                           for v in words if any(ch.isalnum() for ch in v['t'])):continue
                    ink=tile[y:y+h,x:x+w]
                    if np.percentile(ink,90)-np.percentile(ink,20)<23:continue
                    if np.median(saturation[y:y+h,x0+x:x0+x+w])<70:continue
                    results.setdefault(side,set()).add(height)
    winners=[side for side,heights in results.items() if len(heights)>=2]
    if len(winners)!=1:return None
    side=winners[0]
    matches={name for name in neighbors if sides.get(name)==side}
    if not matches:
        matches=neighbors-set(sides)
    return next(iter(matches)) if len(matches)==1 else None
