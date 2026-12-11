import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeQuery, samePlace, searchSyntheticPlaces as searchPlaces } from './places.ts';

const names = (query: string) => searchPlaces(query).map((place) => place.name);

test('공백·대소문자·(가상) 표기와 무관하게 검색한다', () => {
  assert.deepEqual(names('명동'), ['명동역 (가상)']);
  assert.deepEqual(names('명동 역'), ['명동역 (가상)']);
  assert.deepEqual(names('  명동역 (가상) '), ['명동역 (가상)']);
  assert.deepEqual(names('동대문 디자인'), ['동대문디자인플라자 (가상)']);
  assert.equal(normalizeQuery('Seong Su'), 'seongsu');
});

test('영문 표기와 별칭으로 검색한다', () => {
  assert.deepEqual(names('Myeongdong'), ['명동역 (가상)']);
  assert.deepEqual(names('SEONGSU'), ['성수역 (가상)']);
  assert.deepEqual(names('DDP'), ['동대문디자인플라자 (가상)']);
  assert.deepEqual(names('hongdae'), ['홍대입구역 (가상)']);
});

test('빈 검색어와 없는 장소는 빈 결과', () => {
  assert.deepEqual(names(''), []);
  assert.deepEqual(names('   '), []);
  assert.deepEqual(names('(가상)'), []);
  assert.deepEqual(names('부산'), []);
});

test('검색할 때마다 새 객체가 와도 같은 장소로 판단한다', () => {
  const [a] = searchPlaces('명동');
  const [b] = searchPlaces('myeongdong');
  const [c] = searchPlaces('성수');
  assert.notEqual(a, b);
  assert.equal(samePlace(a, b), true);
  assert.equal(samePlace(a, c), false);
  assert.equal(samePlace(a, null), false);
});
