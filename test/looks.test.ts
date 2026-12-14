import { expect, it } from 'vitest';
import { BACKS, FINS, MATCH, backOf, mergeFavorites, nextLook, readFavorites, toBack, toFinish, type Look } from '../src/client/looks';

const a: Look = ['rail', 'glacier', 'match'];
const b: Look = ['rail', 'glacier', 'ink'];
const c: Look = ['grove', 'celadon', 'violet'];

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
    ['crane','agate','__proto__'], ['crane','agate','toString'], ['crane','hasOwnProperty','navy'], [[],[],[]], ...Array(100).fill(a), b, c];
  expect(readFavorites(JSON.stringify({ only: 'false', sets }))).toEqual({ sets: [a, b, c], only: false });
});

it('默认轮换的八套只用现有牌材和纯色牌背', () => {
  let look: Look = ['moon', 'ivory', 'match'];
  const seen = new Set<string>();
  for (let i = 0; i < 8; i++) {
    look = nextLook(look, { sets: [], only: false });
    seen.add(look[0]);
    expect(FINS).toContain(look[1]);
    expect(look[2] === 'match' || BACKS.includes(look[2])).toBe(true);
  }
  expect(seen.size).toBe(8);
});

it('下架的碳纤维、榫接竹换成默认牌材；旧图案牌背换成同色系纯色', () => {
  expect(toFinish('amber')).toBe('ivory');
  expect(toFinish('bamboo')).toBe('ivory');
  expect(toFinish('glacier')).toBe('glacier');
  expect(toFinish('bogus')).toBeNull();
  expect(toFinish('')).toBeNull();
  // 旧牌背以牌材命名：橘猫=ivory、远山=porcelain……；两款下架的回到随牌材
  expect(toBack('amber')).toBe('match');
  expect(toBack('bamboo')).toBe('match');
  expect(toBack('porcelain')).toBe('navy');
  expect(toBack('celadon')).toBe('pine');
  for (const f of FINS) expect(toBack(f)).toBe(MATCH[f]);
  for (const k of BACKS) expect(toBack(k)).toBe(k);
  expect(toBack('match')).toBe('match');
  expect(toBack('constructor')).toBeNull();
  expect(toBack('__proto__')).toBeNull();
  // 随牌材一定落到一个真实存在的纯色牌背
  for (const f of FINS) expect(BACKS).toContain(backOf(f, 'match'));
  expect(backOf('ivory', 'ink')).toBe('ink');
});

it('收藏和轮换里存着下架牌材、旧牌背的，读出来就是新值，换完重复的合并', () => {
  const raw = JSON.stringify({ only: true, sets: [
    ['rail', 'bamboo', 'match'], ['rail', 'ivory', 'match'], ['court', 'amber', 'glacier'],
    ['koi', 'celadon', 'bamboo'], ['koi', 'celadon', 'amber'], ['moon', 'pearl', 'pearl'],
  ]});
  const saved = readFavorites(raw);
  expect(saved).toEqual({ only: true, sets: [
    ['rail', 'ivory', 'match'], ['court', 'ivory', 'azure'], ['koi', 'celadon', 'match'], ['moon', 'pearl', 'match'],
  ]});
  // 轮换照常往下走，不会停在一套读不出来的组合上
  expect(nextLook(['rail', 'ivory', 'match'], saved)).toEqual(['court', 'ivory', 'azure']);
  expect(nextLook(['moon', 'pearl', 'match'], saved)).toEqual(['rail', 'ivory', 'match']);
  // 当前还停在旧组合（未迁移前保存）的，从头开始
  expect(nextLook(['court', 'amber' as never, 'match'], saved)).toEqual(['rail', 'ivory', 'match']);
});

it('旧收藏迁移后看起来一模一样的两套只留一条，轮换不会连着两局一样', () => {
  // 橘猫牌背（ivory）配奶油瓷 = 随牌材；碳纤维换成奶油瓷后也是随牌材
  const saved = readFavorites(JSON.stringify({ only: true, sets: [
    ['court', 'ivory', 'ivory'], ['court', 'amber', 'match'], ['koi', 'celadon', 'celadon'], ['koi', 'pearl', 'celadon'],
  ]}));
  expect(saved.sets).toEqual([['court', 'ivory', 'match'], ['koi', 'celadon', 'match'], ['koi', 'pearl', 'pine']]);
  // 新格式里明确选的牌背不动（收藏星标靠原样比对）
  expect(readFavorites(JSON.stringify({ only: false, sets: [['court', 'ivory', 'honey']] })).sets).toEqual([['court', 'ivory', 'honey']]);
});

it('同源多个页面分别收藏、取消、改开关时不覆盖其他页面的选择', () => {
  const base = { sets: [a], only: false };
  const latest = { sets: [a, b], only: true };
  const merged = mergeFavorites(base, { sets: [c], only: false }, latest);
  expect(merged).toEqual({ sets: [b, c], only: true });
  expect(mergeFavorites(base, { sets: [a, b], only: false }, latest)).toEqual(latest);
  expect(mergeFavorites(base, { ...base, only: true }, { sets: [], only: false })).toEqual({sets: [], only: false});
});
