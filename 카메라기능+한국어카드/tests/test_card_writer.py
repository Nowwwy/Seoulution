import asyncio
import json
import os
import unittest
from unittest.mock import patch

import httpx

from seoulution_photo.context import Context
from seoulution_photo.providers import card_writer


class CardWriterTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.context = Context.model_validate({
            'leg': {'mode': 'subway', 'line': '4호선', 'board': '명동', 'alight': '충무로'},
            'state': 'aboard'})
        self.result = {'status': 'unknown', 'reason': 'noData', 'evidence': {'next': '회현'},
                       'card': {'visible': True, 'ko': '기존 한국어 질문'}}
        self.key = patch.dict(os.environ, {'PHOTO_CARD_OPENAI_KEY': 'unit-test-key'})
        self.key.start()
        self.addCleanup(self.key.stop)

    async def call_with(self, upstream):
        client = httpx.AsyncClient(transport=httpx.MockTransport(upstream))
        with patch('seoulution_photo.providers.card_writer.httpx.AsyncClient', return_value=client):
            card_writer._cache.clear()
            card_writer.immediate_card(self.context, self.result)
            self.assertEqual(self.result['card']['ko'], '기존 한국어 질문')
            await asyncio.gather(*card_writer._jobs)
            card_writer.immediate_card(self.context, self.result)

    async def test_only_role_placeholders_sent_and_verdict_preserved(self):
        def upstream(request):
            body = json.loads(request.content)
            self.assertEqual(request.url.path, '/v1/responses')
            self.assertFalse(body['store'])
            self.assertEqual(json.loads(body['input'])['표시'], ['[하차지]', '[다음역]'])
            for private in ('명동', '충무로', '회현', '4호선', 'input_image'):
                self.assertNotIn(private, json.dumps(body, ensure_ascii=False))
            return httpx.Response(200, json={'status': 'completed', 'output': [
                {'type': 'message', 'content': [{'type': 'output_text', 'text': '다음 역이 [다음역]으로 보이는데 이 열차로 [하차지]까지 갈 수 있나요?'}]}]})
        await self.call_with(upstream)
        self.assertEqual(self.result['card'], {'visible': True, 'ko': '다음 역이 회현으로 보이는데 이 열차로 충무로까지 갈 수 있나요?', 'source': 'openai'})
        self.assertEqual(self.result['status'], 'unknown')

    async def test_hidden_card_and_missing_key_skip_network(self):
        with patch('seoulution_photo.providers.card_writer.httpx.AsyncClient') as client:
            self.result['card']['visible'] = False
            card_writer.immediate_card(self.context, self.result)
            self.assertNotIn('source', self.result['card'])
            self.result['card']['visible'] = True
            with patch.dict(os.environ, {'PHOTO_CARD_OPENAI_KEY': ''}):
                card_writer.immediate_card(self.context, self.result)
            client.assert_not_called()
        self.assertEqual(self.result['card']['ko'], '기존 한국어 질문')

    async def test_failure_timeout_and_invalid_text_keep_the_exact_template(self):
        def timeout(_):
            raise httpx.ReadTimeout('unit test')
        cases = [timeout, lambda _: httpx.Response(429), lambda _: httpx.Response(503),
                 lambda _: httpx.Response(200, text='invalid json'),
                 lambda _: httpx.Response(200, json={'status': 'incomplete'}),
                 lambda _: httpx.Response(200, json={'status': 'completed', 'output': [
                     {'type': 'message', 'content': [{'type': 'output_text', 'text': '이 방향이 맞나요?'}]}]})]
        for handler in cases:
            with self.subTest(handler=handler):
                await self.call_with(handler)
                self.assertEqual(self.result['card'], {'visible': True, 'ko': '기존 한국어 질문', 'source': 'template'})

    async def test_conflicting_station_is_excluded(self):
        self.result['reason'] = 'conflict'
        def upstream(request):
            self.assertEqual(json.loads(request.read().decode())['input'].count('[다음역]'), 0)
            return httpx.Response(200, json={'status': 'completed', 'output': [
                {'type': 'message', 'content': [{'type': 'output_text', 'text': '이 열차로 [하차지]까지 갈 수 있나요?'}]}]})
        await self.call_with(upstream)
        self.assertEqual(self.result['card']['ko'], '이 열차로 충무로까지 갈 수 있나요?')
