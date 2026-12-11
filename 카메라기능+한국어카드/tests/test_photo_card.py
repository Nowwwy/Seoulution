import json
import os
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient
from seoulution_photo.api import app

client = TestClient(app)
photos = Path(__file__).resolve().parents[1] / 'examples'


def context(alight='동대문역사문화공원', state='platform', stops=None, lang='ko'):
    return {'leg': {'mode': 'subway', 'line': '4호선', 'board': '충무로', 'alight': alight,
                    'stops': ['충무로', alight] if stops is None else stops}, 'state': state, 'lang': lang}


def upload(ctx, filename='chungmuro-line4-photo.jpg'):
    with (photos / filename).open('rb') as image:
        response = client.post('/api/photo-card/check', files={'photo': (filename, image, 'image/jpeg')},
                               data={'context': json.dumps(ctx)})
    assert response.status_code == 200, response.text
    return response.json()


def check(ctx, evidence):
    with patch('seoulution_photo.api.reader') as provider:
        provider.return_value.read = AsyncMock(return_value=evidence)
        return upload(ctx)


class ContractTest(unittest.TestCase):
    def test_bilingual_labels_use_the_selected_station_order(self):
        ctx = {'leg': {'mode':'subway','line':'4호선','board':'명동','alight':'동대문역사문화공원',
                       'stops':['명동','충무로','동대문역사문화공원']}, 'state':'aboard','lang':'ko'}
        for next_stop, verdict in [('충무로', 'match'), ('회현', 'reverse')]:
            result = check(ctx, {'clear':True,'current':'명동Myeong-dong','next':next_stop,'line':'4호선'})
            self.assertEqual(result['status'], verdict)
            self.assertFalse(result['card']['visible'])
        mixed = check(ctx, {'clear':True,'current':'명동Hoehyeon','next':'충무로','line':'4호선'})
        self.assertEqual(mixed['status'], 'unknown')

    def test_display_next_changes_with_route(self):
        photo = {'clear': True, 'current': '충무로', 'next': '동대문역사문화공원', 'line': '4호선'}
        good = check(context(state='aboard'), photo)
        bad = check(context('명동', 'aboard'), photo)
        self.assertEqual((good['status'], good['card']['visible']), ('match', False))
        self.assertEqual((bad['status'], bad['action'], bad['card']['visible']), ('reverse', 'alight', False))

    def test_opposite_wall_arrow_is_platform_evidence(self):
        evidence = {'clear': True, 'current': '충무로', 'toward': '명동', 'line': '4호선'}
        result = check(context(state='aboard'), evidence)
        self.assertEqual((result['status'], result['action']), ('reverse', 'findPlatform'))
        self.assertIn('전광판', result['message'])

    def test_missing_order_uses_observed_next_in_help_card(self):
        result = check(context(state='aboard', stops=[]), {'clear': True, 'next': '명동'})
        self.assertTrue(result['card']['visible'])
        self.assertIn('명동', result['card']['ko'])
        self.assertEqual(result['status'], 'unknown')

    def test_conflict_and_blur_show_help(self):
        for reading in ({'_conflict': True}, {'clear': False}, {'line': '2호선', 'clear': True, 'next': '명동'}):
            with self.subTest(reading=reading):
                result = check(context(), reading)
                self.assertEqual(result['status'], 'unknown')
                self.assertTrue(result['card']['visible'])

    def test_station_only_uses_the_next_stop_after_the_photographed_station(self):
        ctx=context('삼각지',stops=['충무로','이촌','신용산','삼각지'])
        result=check(ctx,{'clear':False,'current':'이촌'})
        self.assertEqual(result['status'],'unknown')
        self.assertIn('신용산',result['card']['ko'])
        self.assertIsNone(result['evidence']['next'])

    def test_non_directional_entrance(self):
        result = check(context(), {'_placeSign': 'entrance', 'current': '충무로'})
        self.assertEqual(result['status'], 'placeMatch')
        self.assertNotIn('그대로 타', result['message'])

    def test_manual_card_preserves_korean_for_foreign_ui(self):
        result = client.post('/api/photo-card/card', json=context(lang='en')).json()
        self.assertIn('동대문역사문화공원', result['ko'])
        self.assertIn('Show', result['prompt'])

    def test_bus_stop_only(self):
        ctx = {'leg': {'mode':'bus','line':'507','board':'승차지','alight':'하차지','stopCode':'02149'},'state':'platform'}
        good = check(ctx, {'clear': True, 'stop':'02149', 'line':'507'})
        self.assertEqual(good['status'], 'stopMatch')
        self.assertIn('정류장', good['message'])
        ctx['state'] = 'aboard'
        self.assertTrue(check(ctx, {'clear': True, 'stop':'02149'})['card']['visible'])

    def test_invalid_image(self):
        result = client.post('/api/photo-card/check', data={'context': json.dumps(context())},
                             files={'photo': ('bad.jpg', b'invalid', 'image/jpeg')})
        self.assertEqual(result.status_code, 422)


@unittest.skipUnless(os.getenv('SEOULUTION_TEST_REAL_OCR') == '1', 'Enable to run full local OCR')
class RealPhotoTest(unittest.TestCase):
    def test_same_public_photo_both_directions(self):
        for alight, status in [('동대문역사문화공원', 'match'), ('명동', 'reverse')]:
            with self.subTest(alight=alight):
                result = upload(context(alight))
                self.assertEqual(result['status'], status, result)
                self.assertFalse(result['card']['visible'])
                self.assertEqual(result['evidence']['toward'], '동대문역사문화공원')

    def test_train_led_next_station(self):
        ctx = {'leg': {'mode':'subway', 'line':'2호선', 'board':'신당', 'alight':'왕십리',
                       'stops':['신당','상왕십리','왕십리']}, 'lang':'ko', 'state':'aboard'}
        result = upload(ctx, 'synthetic-line2-train-led.jpg')
        self.assertEqual(result['status'], 'match', result)
        self.assertEqual(result['evidence']['next'], '상왕십리')
        self.assertFalse(result['card']['visible'])

    def test_blurry_fixture_shows_card(self):
        result = upload(context(), 'synthetic-line4-blurry.jpg')
        self.assertEqual(result['status'], 'unknown', result)
        self.assertTrue(result['card']['visible'])
