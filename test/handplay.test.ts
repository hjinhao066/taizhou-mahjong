// 吃碰提示、点牌选吃法、预打的判断（纯函数）
import { describe, expect, it } from 'vitest';
import { chiTap, claimHL, queueBan, queueDecide } from '../src/client/handplay-core';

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
