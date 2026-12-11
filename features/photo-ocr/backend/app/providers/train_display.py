"""Prepare illuminated text and handle parallel current/next fields on train displays."""
import base64
from io import BytesIO
import re
from PIL import Image, ImageChops, ImageFilter, ImageOps


def photo_url(img):
    data = BytesIO()
    img.save(data, "PNG")
    return 'data:image/png;base64,' + base64.b64encode(data.getvalue()).decode('ascii')


def ocr_view(image):
    with Image.open(BytesIO(base64.b64decode(image.partition(',')[2]))) as source:
        im = ImageOps.exif_transpose(source).convert('RGB')
    rgb = im.split()
    value = ImageChops.lighter(ImageChops.lighter(rgb[0], rgb[1]), rgb[2])
    # Black panels with saturated dots: light from any LED channel contributes to a glyph.
    if sum(value.histogram()[:85]) > im.width * im.height * .57:
        ink = value.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(.7))
        im = ImageOps.invert(ImageOps.autocontrast(ink, cutoff=(1,.4)))
    else:
        # Low-pass before resampling removes moiré from photos of screens and printed boards.
        im = im.convert('L').filter(ImageFilter.GaussianBlur(max(.7,min(2.5,max(im.size)/720))))
    im.thumbnail((1012,1012),Image.Resampling.LANCZOS)
    return photo_url(im)


def display_columns(words, current_label, next_label, phrase):
    """Only associate two side-by-side headings with values in their own columns."""
    boxes = sorted(words, key=lambda v:(v['y'],v['x']))
    for i, a in enumerate(boxes):
        row = sorted((v for v in boxes if abs(v['y']-a['y']) < .55*a['h']),key=lambda v:v['x'])
        heads = []
        for j, first in enumerate(row):
            for group in (row[j:j+1],row[j:j+2],row[j:j+3]):
                if any(b['x']-(a['x']+a['w']) > max(a['h'],b['h'])*1.2 for a,b in zip(group,group[1:])):
                    continue
                token=' '.join(v['t'] for v in group)
                role=next((k for k,pat in [('current',current_label),('next',next_label)] if re.fullmatch(pat,token,re.I)),None)
                if role and all(v[0]!=role for v in heads):
                    heads.append((role,(first['x']+group[-1]['x']+group[-1]['w'])/2))
        if len(heads)!=2:continue
        heads.sort(key=lambda v:v[1])
        gap=heads[1][1]-heads[0][1]
        if gap<3*a['h']:continue
        vals={}
        for role,center in heads:
            below=[v for v in boxes if .72*a['h'] <= v['y']-a['y'] <= 4*a['h']
                   and abs(v['x']+v['w']/2-center)<gap*.47]
            if not below:continue
            y=min(w['y'] for w in below)
            first_line=sorted((w for w in below if w['y']-y<.65*w['h']),key=lambda w:w['x'])
            vals[role]=phrase(' '.join(w['t'] for w in first_line))
        return vals
    return {}
