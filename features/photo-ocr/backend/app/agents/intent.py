"""Question intent: "Is this the right way?" means a different check before and after boarding.

The model (when configured) only picks a label; a keyword fallback keeps the feature working without a key.
"""
from __future__ import annotations

import unicodedata

KEYWORDS = {
    'facility': {
        'hospital': ['병원', '약국', 'hospital', 'clinic', 'pharmacy', '病院', '薬局', '医院', '药店'],
        'police': ['경찰', '파출소', 'police', '警察', '交番', '派出所'],
        'tourism': ['관광안내', '안내소', 'tourist information', 'information center', '観光案内', '旅游咨询', '咨询中心', 'help desk'],
    },
    'alight': ['내려', '하차', '내리', 'get off', 'alight', 'where do i stop', '降り', '下车', '下車'],
    'boarding': ['어디서 타', '어디에서 타', '승강장', '플랫폼', '정류장', 'which platform', 'where do i board', 'where to board', 'board',
                 '乗り場', 'ホーム', '站台', '在哪里上车', '在哪上车'],
    'direction': ['방향', '맞나요', '맞아요', '맞는', '이 열차', '이 버스', 'right way', 'right train', 'right bus', 'correct', 'direction',
                  'this train', 'this bus', '方向', '合って', '正しい', '对吗', '对不对', '方向对'],
}


def keyword_intent(question: str) -> dict:
    lowered = unicodedata.normalize('NFKC', str(question or '')).lower()

    def has(words):
        return any(word in lowered for word in words)
    for category, words in KEYWORDS['facility'].items():
        if has(words):
            return {'intent': 'facility', 'facility_category': category}
    for intent in ('alight', 'boarding', 'direction'):
        if has(KEYWORDS[intent]):
            return {'intent': intent, 'facility_category': None}
    return {'intent': 'other', 'facility_category': None}


async def intent_of(question: str, context: dict, classify) -> dict:
    found = await classify(question, context) if classify else None
    return found or keyword_intent(question)
