import { expect, it } from 'vitest';
import { mergeFavorites, nextLook, readFavorites, type Look } from '../src/client/looks';

const a: Look = ['rail', 'bamboo', 'match'];
const b: Look = ['rail', 'bamboo', 'bamboo'];
const c: Look = ['grove', 'amber', 'pearl'];

it('收藏按完整组合去重，保留首次收藏顺序与跟随牌材的语义', () => {
  const saved = readFavorites(JSON.stringify({ sets: [a, b, a, c, c], only: true }));
  expect(saved).toEqual({ sets: [a, b, c], only: true });
  expect(nextLook(a, saved)).toEqual(b);
  expect(nextLook(b, saved)).toEqual(c);
  expect(nextLook(c, saved)).toEqual(a);
  expect(nextLook(c, { sets: [b], only: true })).toEqual(b);
  expect(nextLook(b, { sets: [b], only: true })).toEqual(b);
  expect(nextLook(b, { ...saved, only: false })).toEqual(['whale', 'pearl', 'match']);
});

it('旧设置、损坏的 JSON 和伪造的桌景不会破坏原来的八套', () => {
  for (const raw of ['', '{', 'null', '{"sets":"not an array"}', '{"only":true,"sets":[]}']) {
    const saved = readFavorites(raw);
    expect(saved).toEqual({ sets: [], only: false });
    expect(nextLook(c, saved)).toEqual(['moon', 'ivory', 'match']);
  }
  const sets = [null, 1, [], ['moon','ivory'], ['<img>', 'pearl', 'match'], ['rail', 'constructor', 'pearl'],
    ['crane','amber','__proto__'], [[],[],[]], ...Array(100).fill(a), b, c];
  expect(readFavorites(JSON.stringify({ only: 'false', sets }))).toEqual({ sets: [a, b, c], only: false });
});

it('同源多个页面分别收藏、取消、改开关时不覆盖其他页面的选择', () => {
  const base = { sets: [a], only: false };
  const latest = { sets: [a, b], only: true };
  const merged = mergeFavorites(base, { sets: [c], only: false }, latest);
  expect(merged).toEqual({ sets: [b, c], only: true });
  expect(mergeFavorites(base, { sets: [a, b], only: false }, latest)).toEqual(latest);
  expect(mergeFavorites(base, { ...base, only: true }, { sets: [], only: false })).toEqual({sets: [], only: false});
});
