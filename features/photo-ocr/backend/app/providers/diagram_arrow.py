"""Associate the printed end of a station diagram with the neighbour beneath it."""
from functools import lru_cache

import cv2
import re
from PIL import Image
from .board_sign import single_arrow
import numpy as np


@lru_cache(maxsize=1)
def arrow_patterns():
    patterns = []
    for h in (10, 15, 21, 28, 36):
        for width in (.44, .65, .85, 1.15, 1.6):
            for weight in (.085, .16):
                w = round(width*h)
                thickness = max(1, round(h*weight))
                pad = thickness + 2
                mask = np.zeros((h+2*pad+1, w+2*pad+1), np.uint8)
                tip = (pad, pad+h//2)
                for tail in [(pad+round(w*.46),pad),(pad+round(w*.46),pad+h),(pad+w,pad+h//2)]:
                    cv2.line(mask, tip, tail, 255, thickness, cv2.LINE_AA)
                patterns.append(mask)
    return patterns


def endpoint_score(strip, start, end, flip, tip_limit):
    tile = strip[:, start:end]
    if not tile.size:
        return 0
    if flip:
        tile = cv2.flip(tile, 1)
    best = 0
    for pattern in arrow_patterns():
        h,w = pattern.shape
        if tile.shape[0] < h or tile.shape[1] < w:
            continue
        scores = cv2.matchTemplate(tile, pattern, cv2.TM_CCOEFF_NORMED)[:, :tip_limit]
        _,strength,_,(x,y) = cv2.minMaxLoc(np.abs(scores))
        if strength <= max(.76,best):
            continue
        # The tail must lead into the station diagram. Look for its printed line
        # or repeated dots at the same height, continuing past the local glyph.
        mid = y + h//2
        tail = tile[max(0,mid-h//2):mid+h//2+1, x+w:x+w+max(18,w)]
        if tail.shape[1]<10 or tail.shape[0]<8:
            continue
        background=(np.median(tail[:3],axis=0)+np.median(tail[-3:],axis=0))*.5
        center=tail[tail.shape[0]//2-2:tail.shape[0]//2+3].astype(float)
        delta=background[None,:]-center
        if scores[y,x]>0:
            delta=-delta
        if (delta.max(axis=0)>12).mean()>=.17:
            best = float(strength)
    return best


def curved_endpoint(tile, limit):
    """Check a foreshortened arrow and the continuing dots on a cylindrical sign."""
    # A sloping tail is common near the edge of a pillar. Score the arrowhead,
    # then independently require a dotted or solid track with the same slope.
    best=0.
    for h in (12,16,20,24,30):
        for halfwidth in (.20,.32,.46):
            head=max(3,round(h*halfwidth))
            for slope in (-.32,-.16,.16,.32):
                tail=head+max(4,h//2)
                for thick in (1,2,3):
                    pad=3
                    height=h+2*pad+1
                    pattern=np.zeros((height,tail+2*pad+1),np.uint8)
                    y=pad+h//2
                    tip=(pad,y)
                    for point in ((head+pad,pad),(head+pad,pad+h),(tail+pad,y+round(tail*slope))):
                        cv2.line(pattern,tip,point,255,thick,cv2.LINE_AA)
                    if tile.shape[0]<height or tile.shape[1]<pattern.shape[1]:continue
                    score=cv2.matchTemplate(tile,pattern,cv2.TM_CCOEFF_NORMED)[:,:limit]
                    low,high,lxy,hxy=cv2.minMaxLoc(score)
                    strength=max(-low,high)
                    if strength<max(best,.72):continue
                    x0,y0=lxy if -low>high else hxy
                    x0+=pad;y0+=y
                    offsets=np.arange(tail+2,tail+max(16,h)+2,dtype=int)
                    xs=x0+offsets;ys=y0+np.rint(offsets*slope).astype(int)
                    margin=max(4,h//3)
                    if xs[-1]>=tile.shape[1] or min(ys)<margin or max(ys)+margin>=tile.shape[0]:continue
                    center=np.stack([tile[ys+i,xs] for i in (-1,0,1)]).astype(float)
                    background=(tile[ys-margin,xs].astype(float)+tile[ys+margin,xs])/2
                    ink=background-center.min(axis=0) if -low>high else center.max(axis=0)-background
                    if (ink>15).mean()>=.30 and np.mean(ink)>9:best=strength
    return best


def diagram_reading(image, current, left, right):
    """Rectify the neighbour row before examining each end of the printed line."""
    def center(box):return (box['x']+box['w']/2,box['y']+box['h']/2)
    lx,ly = center(left)
    rx,ry = center(right)
    cx,cy = center(current)
    gap=rx-lx
    height=(left['h']+right['h'])/2
    if not (lx < cx < rx and 1.6*height < gap < 22*height and
            .5 < left['h']/right['h'] < 2 and abs(ry-ly)<.65*gap and
            1.45*height < (ly+ry)/2-cy < 15*height):
        return None
    # Each anchor's x and the average neighbour text height define a common frame.
    slope=(ry-ly)/gap
    sx= min(1.8, 46/height)
    sy=sx
    width=round(2.7*gap*sx)
    h=round(2.28*height*sy)
    if width<=0 or width>2400 or h<10:
        return None
    x0=lx-.85*gap
    y0=ly+slope*(x0-lx)-2.28*height
    matrix=np.float32([[sx,0,-x0*sx],[-slope*sy,sy,(slope*x0-y0)*sy]])
    strip=cv2.warpAffine(np.asarray(image.convert('L')),matrix,(width,h),
                         flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
    # Include enough of the tail for validation even when the arrowhead is near a boundary.
    end=min(width,round(1.02*gap*sx))
    tip_limit=max(1,round(.71*gap*sx))
    scores=(endpoint_score(strip,0,end,False,tip_limit),endpoint_score(strip,width-end,width,True,tip_limit))
    if max(scores)<.79:
        scores=(curved_endpoint(strip[:,:end],tip_limit),curved_endpoint(cv2.flip(strip[:,width-end:],1),tip_limit))
        if max(scores)<.76 or abs(scores[0]-scores[1])<.07:return None
    elif min(scores)>=.76:return None
    return 'left' if scores[0]>scores[1] else 'right'


def middle_arrow(image,main,left,right):
    """A separate arrow between two adjacent-station captions under a main name."""
    top=min(left['y'],right['y']);unit=min(left['h'],right['h'])
    x0=int(left['x']+left['w']);x1=int(right['x'])
    if not (x0 < main['x']+main['w']/2 < x1 and top>main['y']+main['h'] and
            .6*unit<x1-x0<8*unit and abs(left['y']-right['y'])<.55*unit):return None
    y0=max(0,int(top-.8*unit));y1=min(image.height,int(top+2.25*unit))
    tile=np.asarray(image.crop((x0,y0,x1,y1)).convert('L'))
    votes={-1:set(),1:set()}
    for threshold in (5,15,26,42,60,77,90):
        for polarity in (cv2.THRESH_BINARY,cv2.THRESH_BINARY_INV):
            _,mask=cv2.threshold(tile,float(np.percentile(tile,threshold)),255,polarity)
            _,labels,stats,_=cv2.connectedComponentsWithStats(mask)
            for i,(x,y,w,h,area) in enumerate(stats[1:],1):
                if (not .45*unit<h<1.8*unit or not .75*h<w<2.5*h or min(x,y)<1 or
                    x+w>=tile.shape[1] or y+h>=tile.shape[0]):continue
                d=single_arrow(Image.fromarray(np.uint8(labels[y:y+h,x:x+w]==i)*255))
                if d:votes[d].add(threshold)
    found=[key for key in votes if len(votes[key])>=2 and not votes[-key]]
    return ('right' if found[0]==1 else 'left') if found else None


def strip_reading(image, current, adjacent, words):
    """Look for a separate high-contrast arrow in the row of a two-sided wall sign."""
    if len(adjacent)!=2:
        return None
    (left_name,left),(right_name,right)=sorted(adjacent.items(),key=lambda item:item[1]['x'])
    def center(box):return (box['x']+box['w']/2,box['y']+box['h']/2)
    lx,ly=center(left);rx,ry=center(right);cx,cy=center(current)
    height=(left['h']+right['h'])/2
    if not lx<cx<rx or abs(ry-ly)>.20*(rx-lx) or abs(cy-(ly+ry)/2)>1.12*height:
        return None
    slope=(ry-ly)/(rx-lx)
    scale=min(2.3,40/height,1600/(rx-lx))
    x0=max(0,left['x']-3.4*left['h'])
    far=min(image.width,right['x']+right['w']+3.4*right['h'])
    y0=ly+slope*(x0-lx)-1.85*height
    matrix=np.float32([[scale,0,-x0*scale],[-slope*scale,scale,(slope*x0-y0)*scale]])
    w=round((far-x0)*scale);h=round(3.7*height*scale)
    if min(w,h)<12:return None
    view=cv2.warpAffine(np.asarray(image.convert('L')),matrix,(w,h),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
    excluded=np.zeros_like(view)
    for box in words:
        bx,by=center(box)
        if abs(by-ly-slope*(bx-lx))<=height and x0<=bx<=far and re.search(r'출구|환승|exit|transfer',box['t'],re.I):
            return None
        if not re.search(r'[가-힣A-Za-z0-9]{2}',box['t']):continue
        corners=np.float32([[[box['x'],box['y']],[box['x']+box['w'],box['y']],
                             [box['x']+box['w'],box['y']+box['h']],[box['x'],box['y']+box['h']]]])
        cv2.fillConvexPoly(excluded,cv2.transform(corners,matrix)[0].astype('int32'),255)
    # Keep both arrow votes; two disagreeing symbols cannot designate one platform.
    votes=set()
    for cut in (12,25,45,65,82,94):
        for polarity in (cv2.THRESH_BINARY,cv2.THRESH_BINARY_INV):
            ink=cv2.threshold(view,float(np.percentile(view,cut)),255,polarity)[1]
            n,labels,stats,_=cv2.connectedComponentsWithStats(ink)
            for index in range(1,n):
                x,y,bw,bh,area=stats[index]
                if not (.37*height*scale<bh<1.9*height*scale and .76*bh<bw<2.8*bh and
                        x>0 and y>0 and x+bw<w and y+bh<h and abs(y+bh/2-h/2)<1.15*height*scale):
                    continue
                mask=np.uint8(labels[y:y+bh,x:x+bw]==index)*255
                if np.count_nonzero(mask & excluded[y:y+bh,x:x+bw])>area*.13:continue
                direction=single_arrow(Image.fromarray(mask))
                if not direction:continue
                xpos=x0+(x+bw/2)/scale
                if direction==-1 and xpos<current['x']:votes.add(left_name)
                if direction==1 and xpos>current['x']+current['w']:votes.add(right_name)
    return next(iter(votes)) if len(votes)==1 else None
