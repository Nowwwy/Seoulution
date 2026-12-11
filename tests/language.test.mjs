import test from 'node:test';
import assert from 'node:assert/strict';
import { readLanguage, rememberLanguage } from '../src/features/mobile/preferences.js';
import { createStore } from '../src/shared/store.js';
import { demoRoute } from '../server/providers/demo.mjs';
import { renderWelcome } from '../src/features/mobile/welcome.js';
import { renderApp } from '../src/features/mobile/views.js';

test('first visit selects a language, next visit restores it, menu changes keep the journey', () => {
  const data = new Map();
  const storage = { getItem: key => data.get(key), setItem: (key,value) => data.set(key,value) };
  assert.equal(readLanguage(storage), null);
  assert.equal(rememberLanguage(storage, 'ja'), true);
  assert.equal(readLanguage(storage), 'ja');
  const store = createStore(readLanguage(storage));
  store.setRoute(demoRoute({})); store.update({ boarded: true });
  store.update({ language: 'zh' }); rememberLanguage(storage, 'zh');
  assert.equal(store.get().boarded, true);
  assert.equal(store.get().route.steps[0].from.name.ko, '명동');
  assert.equal(readLanguage(storage), 'zh');
  assert.equal(rememberLanguage(storage, 'invalid'), false);
  assert.equal(readLanguage(storage), 'zh');
  const blocked = { getItem() { throw new Error(); }, setItem() { throw new Error(); } };
  assert.equal(readLanguage(blocked), null);
  assert.equal(rememberLanguage(blocked, 'ko'), false);
});
test('welcome contains four distinct language buttons and source links, menu marks current language', () => {
  const welcome = renderWelcome();
  for (const code of ['ko','ja','en','zh']) assert.ok(welcome.includes(`data-welcome-language="${code}"`));
  assert.equal((welcome.match(/data-welcome-language=/g) || []).length, 4);
  assert.ok(welcome.includes('https://archive.visitseoul.net/ko/page/copyright'));
  const state = createStore('en').get();
  const main = renderApp(state, { mode: 'service' }, { origin: '', destination: '' }, null);
  assert.ok(main.includes('data-language="en" lang="en" aria-pressed="true"'));
  assert.ok(main.includes('id="main-menu"'));
});
