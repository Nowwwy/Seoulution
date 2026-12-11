"""Read an isolated horizontal arrow between station names on a bilingual platform sign."""
from io import BytesIO
import re

from PIL import Image


def arrow_direction(mask):
    """Compare both wings and the shaft; letters, circles and single chevrons are insufficient."""
    width, height = mask.size
    if not (9 <= height and 0.85 <= width / height <= 2.3):
        return None
    sample = mask.resize((31, 25), Image.Resampling.NEAREST)
    ink = {(x, y) for y in range(25) for x in range(31) if sample.getpixel((x, y))}
    for direction in (1, -1):
        covered = [0, 0, 0]
        close = 0
        for x, y in ink:
            x = x if direction == 1 else 30 - x
            shaft = abs(y - 12) <= 2
            wing = x >= 13 and abs(abs(y - 12) - (30 - x) * .78) <= 2.8
            if shaft or wing:
                close += 1
            if shaft and x < 14:
                covered[0] += 1
            if wing and y < 9:
                covered[1] += 1
            if wing and y > 15:
                covered[2] += 1
        if ink and close / len(ink) >= .84 and min(covered) >= 12:
            return direction
    return None


def components(mask):
    width, height = mask.size
    pixels = bytearray(mask.tobytes())
    for i in range(len(pixels)):
        if not pixels[i]:
            continue
        pixels[i] = 0
        stack = [i]
        left, top, right, bottom = width, height, 0, 0
        while stack:
            j = stack.pop()
            y, x = divmod(j, width)
            left, top, right, bottom = min(left, x), min(top, y), max(right, x), max(bottom, y)
            for ny in range(max(0, y - 1), min(height, y + 2)):
                for nx in range(max(0, x - 1), min(width, x + 2)):
                    index = ny * width + nx
                    if pixels[index]:
                        pixels[index] = 0
                        stack.append(index)
        if left > 0 and top > 0 and right < width - 1 and bottom < height - 1 and bottom-top >= 8:
            yield (left, top, right + 1, bottom + 1)


def platform_arrow(data, words):
    names = sorted((w for w in words if re.fullmatch(r'[가-힣]{2,16}', w['t']) and w['h'] >= 12),
                   key=lambda w: w['x'])
    if not 2 <= len(names) <= 12:
        return {}
    clues = []
    with Image.open(BytesIO(data)) as photo:
        if max(photo.size) > 4096:
            return {}
        grey = photo.convert('L')
        for left, right in zip(names, names[1:]):
            height = max(left['h'], right['h'])
            y = (left['y'] + left['h']/2 + right['y'] + right['h']/2) / 2
            gap = right['x'] - left['x'] - left['w']
            if not height * .4 < gap < height * 12 or abs(left['y']-right['y']) > height * .6:
                continue
            crop = grey.crop((int(left['x']+left['w']), max(0, int(y-height)), int(right['x']), min(photo.height, int(y+height))))
            crop.thumbnail((600, 110))
            # Select arrow polarity from the background around the crop.
            lo, hi = crop.getextrema()
            if hi-lo < 90:
                continue
            corners = sorted(crop.getpixel(point) for point in (
                (0, 0), (0, crop.height-1), (crop.width-1, 0), (crop.width-1, crop.height-1)))
            threshold = lo + (hi - lo) / 2
            if corners[1] <= threshold < corners[2]:
                continue
            dark_background = corners[2] <= threshold
            binary = crop.point(lambda v: 255 if (v > threshold) == dark_background else 0)
            for box in components(binary):
                direction = arrow_direction(binary.crop(box))
                if direction:
                    origin, target = (left, right) if direction == 1 else (right, left)
                    # A station-name board prints the current station larger than its neighbour.
                    if origin['h'] < 1.25 * target['h']:
                        return {}
                    clues.append((origin['t'], target['t']))
    if len(clues) == 1:
        current, toward = clues[0]
        return {'current':current, 'toward':toward, 'clear':True, 'unreadable':[]}
    return {}
