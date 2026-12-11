"""Write the question on an uncertain photo result. The local verifier owns the verdict."""
import asyncio
import json
import logging
import os
import re
from time import monotonic

import httpx

from .openai import DEFAULT_BASE_URL, DEFAULT_MODEL

log = logging.getLogger(__name__)
SLOT = re.compile(r'\[[^\[\]]+\]')
INSTRUCTIONS = (
    '서울 대중교통을 이용하는 외국인이 주변 사람에게 보여줄 짧고 정중한 한국어 질문 한 문장을 써 주세요. '
    '방향이 확인되지 않은 상황입니다. 탑승 전이면 어느 쪽에서 타는지, 탑승 중이면 이 차량으로 '
    '원하는 곳까지 갈 수 있는지 물어보세요. 표지에서 읽힌 단서가 있으면 표지의 표시로만 언급하세요. '
    '제공된 대괄호 표시는 각각 정확히 한 번 그대로 넣으세요. [하차지]는 이번 구간에서 내릴 곳이고, '
    '다른 표시는 사진에서 읽힌 단서입니다. 역 이름이나 번호를 새로 쓰거나 경로를 정답처럼 안내하지 마세요. '
    '괄호 뒤에는 실제 이름의 받침에 관계없이 자연스러운 표현을 쓰세요. 설명이나 머리말 없이 물음표로 끝내세요.'
)


def question_slots(context, result):
    # Keep names, route data and photo pixels on the Seoulution server.
    slots = {'[하차지]': context.leg.alight}
    if result['reason'] not in ('conflict', 'readerUnavailable'):
        fields = [('next', '[다음역]'), ('current', '[현재역]'), ('toward', '[표지방면]')] if context.leg.mode == 'subway' else [('stop', '[정류장번호]')]
        for field, label in fields:
            if result['evidence'].get(field):
                slots[label] = result['evidence'][field]
                break
    situation = {'수단': '지하철' if context.leg.mode == 'subway' else '버스',
                 '탑승': '탑승 중' if context.state == 'aboard' else '탑승 전', '표시': list(slots)}
    return slots, situation


async def generate_question(situation, key):
    body = {'model': os.getenv('OPENAI_CARD_MODEL') or DEFAULT_MODEL, 'store': False,
            'max_output_tokens': 180, 'instructions': INSTRUCTIONS, 'input': json.dumps(situation, ensure_ascii=False)}
    try:
        async with asyncio.timeout(7), httpx.AsyncClient(timeout=6) as client:
            response = await client.post(DEFAULT_BASE_URL + '/responses', json=body,
                                         headers={'Authorization': 'Bearer ' + key})
            response.raise_for_status()
            data = response.json()
        if data.get('status') != 'completed':
            return
        parts = [part for item in data['output'] if item.get('type') == 'message'
                 for part in item['content']]
        if len(parts) != 1 or parts[0].get('type') != 'output_text':
            return
        question = parts[0]['text'].strip()
        if (not 8 <= len(question) <= 140 or sorted(SLOT.findall(question)) != sorted(situation['표시']) or
                not re.fullmatch(r'[가-힣 ,·‘’“”\[\]]+\?', question)):
            return
        return question
    except httpx.HTTPStatusError as exc:
        log.warning('Card writer returned HTTP %s; using the local question', exc.response.status_code)
    except (httpx.HTTPError, TimeoutError, ValueError, TypeError, KeyError, AttributeError):
        log.warning('Card writer unavailable or invalid response; using the local question')


# Cache only validated sentences with role placeholders. Each request supplies its own names.
_cache = {}
_pending = set()
_jobs = set()


async def populate(cache_key, situation, key):
    try:
        question = await generate_question(situation, key)
        _cache[cache_key] = (question, monotonic() + (3600 if question else 300))
    finally:
        _pending.discard(cache_key)


def immediate_card(context, result):
    card = result['card']
    if not card['visible']:
        return
    card['source'] = 'template'
    key = os.getenv('PHOTO_CARD_OPENAI_KEY')
    if not key or result.get('reason') in ('boardTarget','routeAtSign'):
        return
    slots, situation = question_slots(context, result)
    cache_key = (context.leg.mode, context.state, tuple(slots))
    question, expires = _cache.get(cache_key, (None, 0))
    if expires > monotonic():
        if question:
            card.update(ko=SLOT.sub(lambda m: slots[m.group()], question), source='openai')
        return
    if cache_key not in _pending:
        _pending.add(cache_key)
        job = asyncio.create_task(populate(cache_key, situation, key))
        _jobs.add(job)
        job.add_done_callback(_jobs.discard)
