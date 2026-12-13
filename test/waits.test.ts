// 老大 12-12：听牌时告诉玩家等哪几张、每张还剩几张；打哪张能听。纯函数 src/engine/waits.ts
import { describe, expect, it } from 'vitest';
import { discardWaits, leftOf, seenTiles, waitKinds, waitsWithLeft } from '../src/engine/waits';
import { kindOf, mulberry32, parseKinds } from '../src/engine/tiles';
import { isTenpai, type Game } from '../src/engine/game';

// 按种类造牌 id：同一种取第 0、1、2、3 张
function ids(s: string): number[] {
  const used = new Map<number, number>();
  return parseKinds(s).map((k) => { const i = used.get(k) ?? 0; used.set(k, i + 1); return k * 4 + i; });
}
const GREEN = 32, WHITE = 33, RED = 31;
const P = (n: number) => 18 + n - 1; // 筒
const S = (n: number) => 9 + n - 1; // 条

describe('waitKinds 等哪几张', () => {
  it('两面听：123m 456s 789p 东东 56p → 等 4p、7p（得是发，白板是花）', () => {
    expect(waitKinds(ids('123m 456s 789p 11z 56p'), GREEN, WHITE)).toEqual([P(4), P(7)]);
  });
  it('手里一张得：123m 456s 789p 东东 5p + 发 → 3p 4p 5p 6p 7p 东', () => {
    expect(waitKinds(ids('123m 456s 789p 11z 5p 6z'), GREEN, WHITE)).toEqual([P(3), P(4), P(5), P(6), P(7), 27]);
  });
  it('得不单列（摸到总能胡），花牌那种也不列', () => {
    const w = waitKinds(ids('123m 456s 789p 11z 5p 6z'), GREEN, WHITE);
    expect(w).not.toContain(GREEN);
    expect(w).not.toContain(WHITE);
  });
  it('白板是得时花是红中：红中不列', () => {
    // 单钓中：中是花不列（实际手里不会留中，花会补掉）；摸到得（白板）当中用照样胡，所以只列得
    expect(waitKinds(ids('123m 456s 789p 111z 5z'), WHITE, RED)).toEqual([WHITE]);
  });
  it('无赖子版（deKind -1）照常算', () => {
    expect(waitKinds(ids('123m 456s 789p 11z 56p'), -1, WHITE)).toEqual([P(4), P(7)]);
  });
  it('没听牌返回空；张数不是 3n+1 返回空', () => {
    expect(waitKinds(ids('123m 456s 789p 1z 3z 59p'), GREEN, WHITE)).toEqual([]);
    expect(waitKinds(ids('123m 456s 789p 11z 56p 9s'), GREEN, WHITE)).toEqual([]);
  });
  it('16 张（椒江）：4 组 + 2345s，等 2s、5s', () => {
    expect(waitKinds(ids('123m 456m 789s 234p 2345s'), GREEN, WHITE)).toEqual([S(2), S(5)]);
  });
  it('只差得自己的时候才列得：手里只剩一张得 → 等任何牌，至少有普通牌，得不列', () => {
    const w = waitKinds(ids('6z'), GREEN, WHITE);
    expect(w.length).toBeGreaterThan(20);
    expect(w).not.toContain(GREEN);
  });
});

describe('leftOf 还剩几张', () => {
  it('手里两张 4p、牌河一张 4p → 剩 1；看不到的暗杠（-1）不算；同一张牌出现两次只算一次', () => {
    const hand = ids('44p');
    const seen = [...hand, 21 * 4 + 2, -1, -1, -1, -1, hand[0]];
    expect(leftOf(P(4), seen)).toBe(1);
  });
  it('四张都看见了 → 0，不会是负数', () => {
    expect(leftOf(P(7), [96, 97, 98, 99, 99])).toBe(0);
  });
});

describe('waitsWithLeft + seenTiles', () => {
  it('四家牌河、亮出的组、翻出的得都扣掉', () => {
    const hand = ids('123m 456s 789p 11z 56p');
    const game = {
      deTile: P(4) * 4 + 3, // 翻出来的指示牌正好是 4p
      players: [
        { hand, discards: [P(7) * 4], melds: [] },
        { hand: null, discards: [P(4) * 4], melds: [{ tiles: [P(7) * 4 + 1, P(7) * 4 + 2, P(7) * 4 + 3] }] },
        { hand: null, discards: [], melds: [{ tiles: [-1, -1, -1, -1] }] },
        { hand: null, discards: [], melds: [] },
      ],
    };
    const seen = seenTiles(game, 0);
    expect(waitsWithLeft(hand, GREEN, WHITE, seen)).toEqual([{ kind: P(4), left: 2 }, { kind: P(7), left: 0 }]);
  });
});

describe('discardWaits 打哪张能听', () => {
  it('14 张 123m 456s 789p 东东 56p 9s：打 9s 听 4p 7p；打东不听', () => {
    const hand = ids('123m 456s 789p 11z 56p 9s');
    const m = discardWaits(hand, hand, GREEN, WHITE);
    expect(m.get(S(9))).toEqual([P(4), P(7)]);
    expect(m.has(27)).toBe(false);
    expect(m.has(P(5))).toBe(false); // 剩 6p 9s 两张单的，不听
  });
  it('不能打的（得）不算；张数不对返回空', () => {
    const hand = ids('123m 456s 789p 11z 5p 6z 9s');
    const legal = hand.filter((t) => kindOf(t) !== GREEN);
    const m = discardWaits(hand, legal, GREEN, WHITE);
    expect(m.has(GREEN)).toBe(false);
    expect(m.get(S(9))).toEqual([P(3), P(4), P(5), P(6), P(7), 27]);
    expect(discardWaits(hand.slice(1), hand, GREEN, WHITE).size).toBe(0);
  });
});

it('和服务器的「听牌」标签一致：6000 副随机近听牌手（13/16 张、0–3 张得、有无赖子），有等牌 ⇔ isTenpai', () => {
  const rnd = mulberry32(12);
  const ri = (n: number) => Math.floor(rnd() * n);
  let tenpai = 0, n = 0;
  for (let it = 0; it < 6000; it++) {
    const wilds = rnd() < 0.8;
    const deKind = wilds ? ri(34) : -1;
    const flowerKind = deKind === WHITE ? RED : WHITE;
    const size = rnd() < 0.5 ? 13 : 16;
    // 先凑整组再随机换掉几张，听牌的比例才够高
    const kinds: number[] = [];
    while (kinds.length < size + 1) {
      const t = ri(3);
      if (t === 0) { const s = ri(3) * 9 + ri(7); kinds.push(s, s + 1, s + 2); }
      else if (t === 1) { const k = ri(34); kinds.push(k, k, k); }
      else { const k = ri(34); kinds.push(k, k); }
    }
    kinds.length = size;
    for (let j = ri(3); j > 0; j--) kinds[ri(size)] = ri(34);
    const cnt = new Map<number, number>();
    const hand: number[] = [];
    for (const k0 of kinds) {
      const k = k0 === flowerKind ? (k0 + 1) % 34 : k0;
      const c = cnt.get(k) ?? 0;
      if (c >= 4) continue;
      cnt.set(k, c + 1); hand.push(k * 4 + c);
    }
    if (hand.length % 3 !== 1) continue;
    const g = { p: [{ hand }], deKind, flowerKind } as unknown as Game;
    const has = waitKinds(hand, deKind, flowerKind).length > 0;
    expect(has, JSON.stringify({ kinds: hand.map(kindOf), deKind, flowerKind })).toBe(isTenpai(g, 0));
    n++; if (has) tenpai++;
  }
  expect(n).toBeGreaterThan(2000);
  expect(tenpai).toBeGreaterThan(400);
});
