"""Locate paired station-number disks and the outer arrow printed beside each disk."""
from io import BytesIO
import base64
from PIL import Image, ImageFilter, ImageDraw, ImageOps, ImageStat
from .platform_sign import components
from .train_display import photo_url


def numbered_cells(image):
    with Image.open(BytesIO(base64.b64decode(image.partition(',')[2]))) as src:
        im=ImageOps.exif_transpose(src).convert('L')
    small=im.copy()
    small.thumbnail((480,480),Image.Resampling.LANCZOS)
    scale=im.width/small.width
    smooth=small.filter(ImageFilter.GaussianBlur(.65))
    pairs=[]
    for level in (120,145):
        mask=smooth.point(lambda v:255 if v<level else 0)
        badges=[]
        for box in components(mask):
            l,t,r,b=box
            w,h=r-l,b-t
            if h < 12 or not .60<w/h<1.42: continue
            blob=mask.crop(box)
            if not .44<ImageStat.Stat(blob).mean[0]/255<.88: continue
            # Disk edges leave the corners empty and the top and bottom centre inked.
            if sum(bool(blob.getpixel((x,y))) for x in (1,w-2) for y in (1,h-2))>1:continue
            if not all(blob.crop((int(.28*w),y,int(.72*w),y+2)).getbbox() for y in (1,h-3)):continue
            badges.append(box)
        for left in badges:
            l,t,r,b=left;h=b-t
            for right in badges:
                a,c,z,d=right
                if not (1.65*h < a-l < 7*h and abs((t+b-c-d)/2)<.57*h and .63<(d-c)/h<1.6): continue
                pair=tuple(tuple(round(v*scale) for v in box) for box in (left,right))
                if not any(abs(old[0][0]-pair[0][0])+abs(old[1][0]-pair[1][0])+abs(old[0][1]-pair[0][1])<h*scale*.43 for old in pairs):
                    pairs.append(pair)
    # Read both printed codes from isolated patches. Multiple plausible layouts cannot pick a route.
    if len(pairs)>12:return None
    if not pairs:return None
    page=Image.new('L',(620, len(pairs)*120),255)
    for i,pair in enumerate(pairs):
        for j,(l,t,r,b) in enumerate(pair):
            w,h=r-l,b-t
            region=im.crop((round(l-.02*w),round(t+.19*h),round(r+.02*w),round(b-.19*h)))
            region=region.filter(ImageFilter.GaussianBlur(max(.45,h/92)))
            region=ImageOps.invert(ImageOps.autocontrast(region,cutoff=2))
            # White digits on coloured disks. Remove the disk shade before passing to OCR.
            region=region.point(lambda v:0 if v<110 else 255)
            # Strip the background outside the disk (black corner wedges look like brackets).
            for yy in range(region.height):
                for xx in (0,region.width-1):
                    if region.getpixel((xx,yy)) == 0:
                        ImageDraw.floodfill(region,(xx,yy),255)
            region=region.resize((160,70),Image.Resampling.LANCZOS)
            page.paste(region,(65+j*310,25+i*120))
    return photo_url(page),pairs


def badge_readings(words,pairs):
    readings=[]
    for i,pair in enumerate(pairs):
        codes=[]
        for j in range(2):
            group=sorted((v for v in words if int((v['y']+v['h']/2)//120)==i
                          and int((v['x']+v['w']/2)//310)==j),key=lambda v:v['x'])
            token=''.join(v['t'] for v in group).strip('()[] .')
            codes.append(token if token.isascii() and token.isdigit() and 3<=len(token)<=4 else None)
        if all(codes) and codes[0]!=codes[1]:readings.append((pair,codes))
    return readings


def outside_arrow(image,pair,forward_left):
    from .board_sign import single_arrow
    with Image.open(BytesIO(base64.b64decode(image.partition(',')[2]))) as src:
        im=ImageOps.exif_transpose(src).convert('L')
    sides=set()
    for index,(l,t,r,b) in enumerate(pair):
        w,h=r-l,b-t
        area=(l-w*1.05,t-.16*h,l+.04*w,b+.16*h) if index==0 else (r-.04*w,t-.16*h,r+1.05*w,b+.16*h)
        region=im.crop(tuple(round(v) for v in area))
        region.thumbnail((120,150))
        region=region.filter(ImageFilter.GaussianBlur(max(.45,region.height/92)))
        for fraction in (.36,.48,.59,.68):
            lo,hi=region.getextrema()
            if hi-lo<65: continue
            mask=region.point(lambda v:255 if v<lo+(hi-lo)*fraction else 0)
            for box in components(mask):
                ah=box[3]-box[1]
                if not .18*region.height<ah<.83*region.height:continue
                direction=single_arrow(mask.crop(box))
                if direction==(-1 if index==0 else 1):
                    sides.add(index)
    if len(sides)==1:
        return (sides.pop()==0)==forward_left
    return None
