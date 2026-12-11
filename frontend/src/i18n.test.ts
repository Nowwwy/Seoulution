import assert from 'node:assert/strict';
import test from 'node:test';
import { isLanguage, LANGUAGES, MESSAGES } from './i18n.ts';
import type { Messages } from './i18n.ts';

test('네 언어와 표시 이름', () => {
  assert.deepEqual(LANGUAGES.map((l) => l.code), ['ko', 'en', 'ja', 'zh-CN']);
  assert.deepEqual(LANGUAGES.map((l) => l.label), ['한국어', 'English', '日本語', '简体中文']);
  assert.equal(isLanguage('zh-CN'), true);
  assert.equal(isLanguage('zh'), false);
});

function shape(value: unknown): unknown {
  if (typeof value === 'function') return 'fn';
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, shape((value as Record<string, unknown>)[key])]));
  }
  return typeof value;
}

test('모든 언어의 번역표 구조가 같고 빈 문구가 없다', () => {
  const reference = shape(MESSAGES.ko);
  for (const { code } of LANGUAGES) {
    assert.deepEqual(shape(MESSAGES[code]), reference, code);
    const walk = (value: unknown, path: string) => {
      if (typeof value === 'string') assert.ok(value.trim().length > 0, `${code}.${path}`);
      else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, path + '.' + k);
    };
    walk(MESSAGES[code], '');
  }
});

test('언어별 핵심 문구가 실제로 다르다 (복사 누락 방지)', () => {
  const keys: (keyof Messages)[] = ['continueButton', 'originLabel', 'destinationLabel', 'phaseSuspect', 'phaseOffRoute', 'rerouteButton', 'noResultsGoogle'];
  // 일본어·중국어는 같은 한자 표기(예: 目的地)가 정상일 수 있으므로 한국어 원문과만 비교한다.
  for (const key of keys) {
    for (const code of ['en', 'ja', 'zh-CN'] as const) {
      assert.notEqual(MESSAGES[code][key], MESSAGES.ko[key], `${code}.${String(key)}`);
    }
  }
});
