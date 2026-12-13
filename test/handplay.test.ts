// 吃碰提示、点牌选吃法、预打的判断（纯函数）
import { describe, expect, it } from 'vitest';
import { chiTap, claimHL, newSet, queueBan, queueDecide } from '../src/client/handplay-core';

const id = (k: number, i = 0) => k * 4 + i;
// 条子：一条 = 9 … 九条 = 17（引擎：万 0–8、条 9–17、筒 18–26）
const S = (n: number) => 8 + n;
// 上家打七条，手里 五六八九条：三种吃法 56、68、89
const chi = [[id(S(5)), id(S(6))], [id(S(6), 1), id(S(8))], [id(S(8), 1), id(S(9))]];

describe('claimHL', () => {
  it('能吃的牌按种类全亮', () => {
    expect(claimHL([], id(S(7)), { chi }).chiKinds).toEqual([S(5), S(6), S(8), S(9)]);
  });
  it('能碰：手里那两张亮；能杠：三张', () => {
    const hand = [id(3), id(3, 1), id(5)];
    expect(claimHL(hand, id(3, 2), { chi: [], peng: true }).pengIds).toEqual([id(3), id(3, 1)]);
    expect(claimHL([...hand, id(3, 3)], id(3, 2), { chi: [], peng: true, gang: true }).pengIds).toHaveLength(3);
  });
  it('没吃碰 → 什么都不亮', () => {
    expect(claimHL([id(1)], id(2), null)).toEqual({ chiKinds: [], pengIds: [] });
  });
});

describe('chiTap', () => {
  it('点九条：只有 789 一种 → 直接吃', () => {
    expect(chiTap(chi, S(9), -1)).toEqual({ do: 'chi', pair: chi[2], i: 2 });
  });
  it('点五条：只有 567 → 直接吃', () => {
    expect(chiTap(chi, S(5), -1)).toMatchObject({ do: 'chi', i: 0 });
  });
  it('点八条：678、789 二选一，亮出六条和九条；再点九条吃 789、点六条吃 678', () => {
    expect(chiTap(chi, S(8), -1)).toEqual({ do: 'pick', first: S(8), partners: [S(6), S(9)] });
    expect(chiTap(chi, S(9), S(8))).toMatchObject({ do: 'chi', i: 2 });
    expect(chiTap(chi, S(6), S(8))).toMatchObject({ do: 'chi', i: 1 });
  });
  it('二选一时再点八条 → 取消；点不能吃的牌 → 取消', () => {
    expect(chiTap(chi, S(8), S(8))).toEqual({ do: 'cancel' });
    expect(chiTap(chi, id(1) >> 2, S(8))).toEqual({ do: 'cancel' });
  });
  it('二选一时点五条（不和八条成组）→ 当成重新点五条，直接吃 567', () => {
    expect(chiTap(chi, S(5), S(8))).toMatchObject({ do: 'chi', i: 0 });
  });
  it('同一组合给了两次（手里两张八条）不算两种', () => {
    const dup = [[id(S(8)), id(S(9))], [id(S(8), 1), id(S(9))]];
    expect(chiTap(dup, S(8), -1)).toMatchObject({ do: 'chi' });
  });
  it('点不能吃的牌、没二选一 → none', () => {
    expect(chiTap(chi, 0, -1)).toEqual({ do: 'none' });
  });
});

describe('queueDecide', () => {
  const nan = id(28); // 南风
  const base = (g: any, extra: any = {}) => ({ code: '1', handNo: 2, stage: 'playing', me: 0, seats: [{}, {}, {}, {}], game: { phase: 'play', turn: 0, drawn: id(5), players: [{ hand: [nan, id(5), id(6)] }], legal: { discard: [nan, id(5), id(6)], hu: false, gangs: [] }, ...g }, ...extra });
  const q = { id: nan, key: '1:2' };
  it('没轮到 → 等', () => expect(queueDecide(base({ turn: 2, legal: null }), q, false)).toEqual({ do: 'wait' }));
  it('摸到别的牌 → 打预选那张', () => expect(queueDecide(base({}), q, false)).toEqual({ do: 'play', id: nan }));
  it('摸到同一种（又一张南风）→ 取消', () => {
    expect(queueDecide(base({ drawn: id(28, 1), players: [{ hand: [nan, id(28, 1), id(6)] }] }), q, false)).toEqual({ do: 'clear', why: 'same' });
  });
  it('能自摸 → 不打，标记留着', () => expect(queueDecide(base({ legal: { discard: [nan], hu: true, gangs: [] } }), q, false)).toEqual({ do: 'wait' }));
  it('能杠 → 不打，标记留着', () => expect(queueDecide(base({ legal: { discard: [nan], hu: false, gangs: [5] } }), q, false)).toEqual({ do: 'wait' }));
  it('吃碰时用掉了 → 取消', () => expect(queueDecide(base({ players: [{ hand: [id(5), id(6)] }] }), q, false)).toEqual({ do: 'clear', why: 'used' }));
  it('吃碰后要打牌、预选没用掉 → 打', () => expect(queueDecide(base({ drawn: -1 }), q, false)).toEqual({ do: 'play', id: nan }));
  it('托管中 → 不插手', () => expect(queueDecide(base({}, { seats: [{ auto: true }, {}, {}, {}] }), q, false)).toEqual({ do: 'wait' }));
  it('换局、结算 → 清空', () => {
    expect(queueDecide(base({}, { handNo: 3 }), q, false)).toMatchObject({ do: 'clear' });
    expect(queueDecide(base({}, { stage: 'result' }), q, false)).toMatchObject({ do: 'clear' });
  });
  it('这张现在不许打（吃完不能打同一张）→ 取消', () => expect(queueDecide(base({ legal: { discard: [id(5)], hu: false, gangs: [] } }), q, false)).toEqual({ do: 'clear', why: 'ban' }));
  it('得不能预选', () => {
    expect(queueBan({ game: { deKind: 28 } }, nan)).toBe('de');
    expect(queueBan({ game: { deKind: 3 } }, nan)).toBe(null);
  });
});

// 老大 12-13：预打以后摸进来的牌能和手里的牌凑出新的刻子或顺子 → 取消预打，不自动打出
describe('预打：摸到能成组的牌就取消', () => {
  const W = (n: number) => n - 1; // 万：一万 = 种类 0
  const T = (n: number) => 9 + n - 1; // 条
  const B = (n: number) => 18 + n - 1; // 筒
  const NAN = 28, ZHONG = 31;
  /** 手里（不含摸的）+ 摸到 drawn；预打 q；得 deKind */
  const v = (hand: number[], drawn: number, q: number, deKind = -1) => {
    const h = [...hand, drawn];
    return { code: '1', handNo: 2, stage: 'playing', me: 0, seats: [{}, {}, {}, {}], game: { phase: 'play', turn: 0, drawn, deKind, players: [{ hand: h }], legal: { discard: h.filter((x) => (x >> 2) !== deKind), hu: false, gangs: [] } } };
  };
  const dec = (hand: number[], drawn: number, q: number, deKind = -1) => queueDecide(v(hand, drawn, q, deKind), { id: q, key: '1:2' }, false);
  const SET = { do: 'clear', why: 'set' };
  it('边张：手里一万二万，摸到三万 → 取消', () => expect(dec([id(NAN), id(W(1)), id(W(2))], id(W(3)), id(NAN))).toEqual(SET));
  it('边张：手里八条九条，摸到七条 → 取消', () => expect(dec([id(NAN), id(T(8)), id(T(9))], id(T(7)), id(NAN))).toEqual(SET));
  it('嵌张：手里四筒六筒，摸到五筒 → 取消', () => expect(dec([id(NAN), id(B(4)), id(B(6))], id(B(5)), id(NAN))).toEqual(SET));
  it('两头：手里四万五万，摸到三万或六万 → 取消', () => {
    expect(dec([id(NAN), id(W(4)), id(W(5))], id(W(3)), id(NAN))).toEqual(SET);
    expect(dec([id(NAN), id(W(4)), id(W(5))], id(W(6)), id(NAN))).toEqual(SET);
  });
  it('成刻：手里一对红中，摸到第三张红中 → 取消', () => expect(dec([id(NAN), id(ZHONG), id(ZHONG, 1)], id(ZHONG, 2), id(NAN))).toEqual(SET));
  it('成刻：数牌一对七条 + 摸到七条 → 取消', () => expect(dec([id(NAN), id(T(7)), id(T(7), 1)], id(T(7), 2), id(NAN))).toEqual(SET));
  it('和预打那张连成顺子：预打三万，手里一万，摸到二万 → 取消（老大的例子）', () => expect(dec([id(W(3)), id(W(1)), id(NAN)], id(W(2)), id(W(3)))).toEqual(SET));
  it('和预打那张连成顺子：预打三万，手里二万，摸到一万 → 取消', () => expect(dec([id(W(3)), id(W(2)), id(NAN)], id(W(1)), id(W(3)))).toEqual(SET));
  it('不成组照打：预打南风，手里一万五万，摸到九条 → 打南风', () => expect(dec([id(NAN), id(W(1)), id(W(5))], id(T(9)), id(NAN))).toEqual({ do: 'play', id: id(NAN) }));
  it('不成组照打：只差一张（一万三万，摸到五万）→ 打', () => expect(dec([id(NAN), id(W(1)), id(W(3))], id(W(5)), id(NAN))).toEqual({ do: 'play', id: id(NAN) }));
  it('跨花色、字牌不成顺：手里八万九万，摸到一条；东南摸西 → 打', () => {
    expect(dec([id(NAN), id(W(8)), id(W(9))], id(T(1)), id(NAN))).toEqual({ do: 'play', id: id(NAN) });
    expect(dec([id(NAN), id(27), id(28, 1)], id(29), id(NAN))).toMatchObject({ do: 'play' });
  });
  it('摸牌前已经有的组不算新：手里一二三万，摸到二万（没多出一组）→ 打', () => expect(dec([id(NAN), id(W(1)), id(W(2)), id(W(3))], id(W(2), 1), id(NAN))).toEqual({ do: 'play', id: id(NAN) }));
  it('得不算凑：得是五筒，手里一张五筒（得）+ 四筒，摸到三筒 → 不算成组，打', () => {
    expect(dec([id(NAN), id(B(5)), id(B(4))], id(B(3)), id(NAN), B(5))).toEqual({ do: 'play', id: id(NAN) });
  });
  it('得不算凑：手里一张得 + 一张红中，摸到红中（得不顶第三张）→ 打', () => {
    expect(dec([id(NAN), id(B(5)), id(ZHONG)], id(ZHONG, 1), id(NAN), B(5))).toEqual({ do: 'play', id: id(NAN) });
  });
  it('摸到的是得：不按成组取消（得本来就不能打，照打预选那张）', () => {
    expect(dec([id(NAN), id(B(4)), id(B(6))], id(B(5)), id(NAN), B(5))).toEqual({ do: 'play', id: id(NAN) });
  });
  it('成组但同时能自摸：先取消预打（胡的按钮照样出来）', () => {
    const x = v([id(NAN), id(W(1)), id(W(2))], id(W(3)), id(NAN));
    x.game.legal.hu = true;
    expect(queueDecide(x, { id: id(NAN), key: '1:2' }, false)).toEqual(SET);
  });
  it('newSet 单独：摸牌前三张、再摸一张同样的不算新刻子（那是杠，交给能杠的规则）', () => {
    expect(newSet([id(5), id(5, 1), id(5, 2), id(5, 3)], id(5, 3))).toBe(false);
  });
});
