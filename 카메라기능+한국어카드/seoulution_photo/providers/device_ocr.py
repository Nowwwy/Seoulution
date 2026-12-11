"""Local Windows OCR. Only labelled next stops or ARS codes count as directional evidence."""

import asyncio
import base64
import json
import re
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

from ..guard import IMAGE_PATTERN, code
from .platform_sign import platform_arrow
from .train_display import display_columns

_SCRIPT = Path(__file__).with_name("windows_ocr.ps1")
_slots = asyncio.Semaphore(2)


NEXT_LABEL = r"(?:다\s*음\s*(?:정\s*차\s*)?(?:역|정류장|정류소)(?:은|는|이|가)?|next\s+(?:station|stop)(?:\s+is)?|次の駅(?:は)?|下一站(?:是)?)"
CURRENT_LABEL = r"(?:(?:이\s*번|현\s*재)\s*(?:역|정류장|정류소)(?:은|는|이|가)?|(?:current|this)\s+(?:station|stop)(?:\s+is)?|現在の駅(?:は)?|当前站(?:是)?)"


def station_phrase(value):
    value = value.strip(" .,!?。？！:：")
    return re.sub(r"(?:이라고\s*(?:떠요|나와요)|라고\s*(?:떠요|나와요)|입니다|이에요|예요|이야|です|(?:\s+맞나요))$", "", value).strip()


def reported_station(text, label=NEXT_LABEL):
    match = re.fullmatch(label + r"\s*[:：]?\s*(.+)", text.strip(), re.I)
    return station_phrase(match.group(1)) if match else ""


def literal_evidence(text, kind):
    out = dict.fromkeys(("line", "current", "next", "toward", "stop"))
    if kind == "bus":
        matches = re.findall(
            r"(?:정\s*류\s*(?:소|장)\s*(?:번\s*호|ID)|ARS(?:\s*ID)?)\s*[:：#]?\s*(\d{2}\s*-?\s*\d{3})(?![\d-])",
            text, re.I)
        matches += re.findall(r"(?m)^[ \t]*(\d{2}[ \t]*-[ \t]*\d{3})[ \t]*\r?$", text)
        values = {re.sub(r"\D", "", value) for value in matches}
        if len(values) == 1:
            out["stop"] = values.pop()
        if values:
            return {**out, "clear": False, "unreadable": ["stop"]}

    labels = {
        "next": NEXT_LABEL,
        "current": CURRENT_LABEL,
        "toward": r"towards?\b|bound\s+for\b",
    }
    # Keep the roles separate even when OCR puts successive labels on one line.
    marker = re.compile("|".join(f"(?P<{role}>{expr})" for role, expr in labels.items()), re.I)
    values = {key: set() for key in ("line", *labels)}
    text = text.replace("\r", "")
    for number in re.findall(r"(\d{1,2})\s*호\s*선|\bline\s+(\d{1,2})\b", text, re.I):
        values["line"].add((number[0] or number[1]) + "호선")
    if kind == "bus":
        for number in re.findall(r"(?:버스|노선|route|bus)\s*(\d{2,4})\b|(\d{2,4})\s*번\s*버스", text, re.I):
            values["line"].add(number[0] or number[1])
    for station in re.findall(r"([가-힣]+)\s*방\s*면", text):
        values["toward"].add(station)
    matches = list(marker.finditer(text))
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        fragment = text[match.end():end].lstrip(" \t\n:：")
        if fragment:
            value = station_phrase(fragment.split("\n", 1)[0].strip(" .-"))
            if re.fullmatch(r"[\w ·.-]{1,40}", value):
                values[match.lastgroup].add(value)
    for role, hits in values.items():
        if len(hits) == 1:
            out[role] = next(iter(hits))
    compound = any(re.search(r"(?:[/·↔]|←.*→|→.*←|및|또는).*방\s*면", line) for line in text.splitlines())
    ambiguous = [role for role, hits in values.items() if len(hits) > 1]
    if compound:
        ambiguous.append("toward")
    clear = not ambiguous and bool(out["next"] or out["toward"] or out["stop"])
    return {**out, "clear": clear, "unreadable": ambiguous or ([] if clear else ["next"])}


def enhanced_photo(image):
    """One bounded contrast/scale retry for signs photographed at a distance or in shadow."""
    try:
        with Image.open(BytesIO(base64.b64decode(image.split(",", 1)[1]))) as src:
            if max(src.size) > 4096 or min(src.size) < 8:
                return None
            grey = ImageOps.autocontrast(ImageOps.exif_transpose(src).convert("L"), cutoff=1)
            scale = min(2, 2400 / max(grey.size))
            grey = grey.resize(tuple(max(1, round(n*scale)) for n in grey.size), Image.Resampling.LANCZOS)
            out = BytesIO()
            grey.save(out, format="JPEG", quality=93)
        return "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode("ascii")
    except (ValueError, OSError, UnidentifiedImageError):
        return None


async def read_words(image):
    if not isinstance(image, str) or not IMAGE_PATTERN.fullmatch(image):
        raise code(400, "input")
    async with _slots:
        proc = await asyncio.create_subprocess_exec(
            "powershell.exe",
            "-NoProfile",
            "-NonInteractive",
            "-File",
            str(_SCRIPT),
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
        )
        try:
            out, _ = await asyncio.wait_for(
                proc.communicate(image.split(",", 1)[1].encode("ascii")), 25
            )
        except (TimeoutError, asyncio.CancelledError):
            proc.kill()
            await proc.wait()
            raise
        if proc.returncode:
            raise code(502, "photo")
        return json.loads(out.decode("utf-8"))


async def read_device_photo(image, kind):
    record = await read_words(image)
    evidence = literal_evidence(record["text"], kind)
    if kind == "subway":
        roles = display_columns(record.get('words') or [], CURRENT_LABEL, NEXT_LABEL, station_phrase)
        if roles:
            # Replace the linear OCR's interpretation of adjacent columns.
            evidence.update(next=roles.get('next'), current=roles.get('current'))
            evidence['clear'] = bool(evidence['next'])
            evidence['unreadable'] = [] if evidence['clear'] else ['next']
    if kind == "subway" and not evidence["clear"] and not any(
            evidence.get(field) for field in ("next", "toward")) and evidence["unreadable"] == ["next"]:
        data = base64.b64decode(image.split(",", 1)[1])
        arrow = await asyncio.to_thread(platform_arrow, data, record["words"])
        evidence.update(arrow)
    if kind == "subway" and not evidence["clear"] and evidence["unreadable"] == ["next"]:
        # The service keeps only exact station names from these lines, never the full OCR transcript.
        evidence["unlabelledLines"] = record["text"].splitlines()[:40]
    if kind == "subway" and not evidence.get("next"):
        evidence["unlabelledLines"] = record["text"].splitlines()[:40]
        evidence["_boardWords"] = (record.get("words") or [])[:200]
    return evidence

def small_board_views(image):
    # Scaling in colour helps Windows read small station codes and bilingual station names.
    try:
        source=Image.open(BytesIO(base64.b64decode(image.split(",",1)[1])))
    except (ValueError, OSError, IndexError):
        return []
    with source as original:
        im=ImageOps.exif_transpose(original)
        if max(im.size)>480:
            return []
        images=[]
        for scale in (3,5):
            up=im.resize((im.width*scale,im.height*scale),Image.Resampling.LANCZOS)
            out=BytesIO()
            up.save(out,format="PNG")
            images.append("data:image/png;base64,"+base64.b64encode(out.getvalue()).decode("ascii"))
        return images
