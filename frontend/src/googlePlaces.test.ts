import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlaceSession, googleStatus, suggestGooglePlaces, toPlace } from './googlePlaces.ts';
import { samePlace } from './places.ts';

// 실제 Google 응답이 아닌 직접 만든 가짜 객체만 사용한다.
const loc = (lat: number, lng: number) => ({ lat: () => lat, lng: () => lng });

test('필수 필드가 모두 있으면 Place로 변환한다', () => {
  assert.deepEqual(toPlace({ id: 'fake-1', displayName: ' 테스트 장소 ', location: loc(37.5, 127) }), {
    name: '테스트 장소', coordinate: { lat: 37.5, lng: 127 }, placeId: 'fake-1', source: 'GOOGLE',
  });
});

test('id·이름·좌표가 없거나 잘못되면 버린다', () => {
  assert.equal(toPlace({ id: null, displayName: 'a', location: loc(37.5, 127) }), null);
  assert.equal(toPlace({ id: 'x', displayName: '  ', location: loc(37.5, 127) }), null);
  assert.equal(toPlace({ id: 'x', displayName: 'a', location: null }), null);
  assert.equal(toPlace({ id: 'x', displayName: 'a', location: loc(Number.NaN, 127) }), null);
  assert.equal(toPlace({ id: 'x', displayName: 'a', location: loc(91, 127) }), null);
});

test('이름은 백엔드 제한(100자)에 맞춰 자른다', () => {
  assert.equal(toPlace({ id: 'x', displayName: '가'.repeat(150), location: loc(37.5, 127) })?.name.length, 100);
});

test('placeId가 있으면 placeId로 같은 장소를 판단한다', () => {
  const a = { name: 'A', coordinate: { lat: 1, lng: 1 }, placeId: 'p1', source: 'GOOGLE' as const };
  assert.equal(samePlace(a, { ...a, name: 'A 다른 표기' }), true);
  assert.equal(samePlace(a, { ...a, placeId: 'p2' }), false);
});

test('키가 없으면 네트워크 호출 없이 NO_KEY로 실패한다', async () => {
  assert.equal(googleStatus(), 'NO_KEY');
  await assert.rejects(suggestGooglePlaces('명동', 'ko', createPlaceSession()), { code: 'NO_KEY' });
});

const fakePrediction = (placeId: string, main: string, secondary: string | null, fields?: unknown) => ({
  placeId,
  text: { text: main + (secondary ? ', ' + secondary : '') },
  mainText: { text: main },
  secondaryText: secondary === null ? null : { text: secondary },
  toPlace: () => ({ ...(fields as object), fetchFields: async () => ({}) }) as never,
});

type Call = { language?: string; token?: unknown; station?: boolean };
function fakeLibrary(calls: Call[], predictions: unknown[], stationPredictions: unknown[] | Error = []) {
  class Token {}
  return {
    AutocompleteSessionToken: Token as never,
    AutocompleteSuggestion: {
      fetchAutocompleteSuggestions: async (request: { language?: string; sessionToken?: unknown; includedPrimaryTypes?: string[] }) => {
        const station = Boolean(request.includedPrimaryTypes);
        calls.push({ language: request.language, token: request.sessionToken, station });
        const list = station ? stationPredictions : predictions;
        if (list instanceof Error) throw list;
        return { suggestions: list.map((placePrediction) => ({ placePrediction })) } as never;
      },
    },
  };
}

test('선택 언어를 로더와 자동완성 요청에 그대로 전달한다', async () => {
  const loaded: string[] = [];
  const calls: Call[] = [];
  const load = async (language: string) => {
    loaded.push(language);
    return fakeLibrary(calls, []);
  };
  for (const language of ['ko', 'en', 'ja', 'zh-CN']) {
    await suggestGooglePlaces('명동', language, createPlaceSession(), load);
  }
  assert.deepEqual(loaded, ['ko', 'en', 'ja', 'zh-CN']);
  // 일반 후보와 역 후보 요청 모두 같은 언어를 쓴다
  assert.deepEqual(calls.map((call) => call.language), ['ko', 'ko', 'en', 'en', 'ja', 'ja', 'zh-CN', 'zh-CN']);
});

test('한 세션 안에서는 같은 토큰을 쓰고, 새 세션은 새 토큰을 쓴다', async () => {
  const calls: Call[] = [];
  const library = fakeLibrary(calls, []);
  const load = async () => library;
  const session = createPlaceSession();
  await suggestGooglePlaces('명', 'ko', session, load);
  await suggestGooglePlaces('명동', 'ko', session, load);
  await suggestGooglePlaces('명동', 'ko', createPlaceSession(), load);
  assert.ok(calls[0].token);
  assert.equal(new Set(calls.slice(0, 4).map((call) => call.token)).size, 1);
  assert.notEqual(calls[3].token, calls[4].token);
});

test('자동완성 후보는 공급자 문구 그대로, 좌표는 선택 시에만 조회한다', async () => {
  const calls: unknown[] = [];
  const predictions = [
    fakePrediction('p-area', '명동', '서울특별시 중구'),
    fakePrediction('p-station', '명동역', '서울특별시 중구', { id: 'p-station', displayName: '명동역', location: loc(37.56, 126.98) }),
    { placeId: '', mainText: { text: '버림' }, toPlace: () => ({}) },
  ];
  const suggestions = await suggestGooglePlaces('명동', 'ko', createPlaceSession(), async () => fakeLibrary(calls as never, predictions));
  assert.deepEqual(suggestions.map((s) => [s.placeId, s.mainText, s.secondaryText]), [
    ['p-area', '명동', '서울특별시 중구'],
    ['p-station', '명동역', '서울특별시 중구'],
  ]);
  assert.deepEqual(await suggestions[1].resolve(), {
    name: '명동역', coordinate: { lat: 37.56, lng: 126.98 }, placeId: 'p-station', source: 'GOOGLE',
  });
  await assert.rejects(suggestions[0].resolve(), { code: 'SEARCH_FAILED' }); // 좌표 없는 응답은 쓰지 않는다
});

test('지하철역 후보를 먼저 보여주고 같은 장소는 한 번만 보여준다', async () => {
  const calls: Call[] = [];
  const station = fakePrediction('p-station', '명동', '서울특별시');
  const general = [fakePrediction('p-area', '중구 명동', '서울특별시'), fakePrediction('p-station', '명동', '서울특별시')];
  const result = await suggestGooglePlaces('명동', 'ko', createPlaceSession(), async () => fakeLibrary(calls, general, [station]));
  assert.deepEqual(result.map((s) => [s.placeId, s.station]), [['p-station', true], ['p-area', false]]);
  assert.deepEqual(calls.map((call) => call.station).sort(), [false, true]);
});

test('역 후보 요청만 실패하면 일반 후보는 그대로 보여준다', async () => {
  const general = [fakePrediction('p-area', '중구 명동', '서울특별시')];
  const result = await suggestGooglePlaces('명동', 'ko', createPlaceSession(), async () => fakeLibrary([], general, new Error('fail')));
  assert.deepEqual(result.map((s) => s.placeId), ['p-area']);
});

test('두 요청이 모두 실패하면 SEARCH_FAILED', async () => {
  const load = async () => fakeLibrary([], [], new Error('fail'));
  const broken = { ...(await load()), AutocompleteSuggestion: { fetchAutocompleteSuggestions: async () => { throw new Error('fail'); } } };
  await assert.rejects(suggestGooglePlaces('명동', 'ko', createPlaceSession(), async () => broken as never), { code: 'SEARCH_FAILED' });
});

