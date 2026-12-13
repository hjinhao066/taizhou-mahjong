// 轮到你提示：什么时候算「轮到自己」（纯函数，不碰 DOM）
import { describe, expect, it } from 'vitest';
import { cueOf } from '../src/client/turncue-core';

const view = (g: any, extra: any = {}) => ({ code: '12345', handNo: 1, stage: 'playing', me: 0, seats: [{}, {}, {}, {}], game: { seq: 7, ...g }, ...extra });
const legalPlay = { discard: [1, 2, 3], hu: false, gangs: [] };

describe('cueOf', () => {
  it('自己出牌回合 → play', () => {
    expect(cueOf(view({ phase: 'play', turn: 0, legal: legalPlay }), false).kind).toBe('play');
  });
  it('别人回合 → 无', () => {
    expect(cueOf(view({ phase: 'play', turn: 2, legal: null }), false).kind).toBe('');
  });
  it('观战 → 无', () => {
    expect(cueOf(view({ phase: 'play', turn: 0, legal: legalPlay }), true).kind).toBe('');
  });
  it('托管中 → 无', () => {
    expect(cueOf(view({ phase: 'play', turn: 0, legal: legalPlay }, { seats: [{ auto: true }, {}, {}, {}] }), false).kind).toBe('');
  });
  it('结算、大厅 → 无', () => {
    expect(cueOf(view({ phase: 'over', turn: 0, legal: legalPlay }), false).kind).toBe('');
    expect(cueOf(view({ phase: 'play', turn: 0, legal: legalPlay }, { stage: 'result' }), false).kind).toBe('');
    expect(cueOf({ stage: 'lobby', me: 0, seats: [] }, false).kind).toBe('');
    expect(cueOf(null, false).kind).toBe('');
  });
  it('能吃碰杠胡且还没表态 → claim；表过态 → 无', () => {
    const claim = { chi: [[4, 8]], peng: false, gang: false, hu: false };
    expect(cueOf(view({ phase: 'claim', turn: 1, discard: { seat: 3, tile: 12 }, legal: { claim } }), false).kind).toBe('claim');
    expect(cueOf(view({ phase: 'robkong', turn: 1, rob: { seat: 3, tile: 12 }, legal: { claim } }), false).kind).toBe('claim');
    expect(cueOf(view({ phase: 'claim', turn: 1, discard: { seat: 3, tile: 12 }, legal: { claim, responded: true } }), false).kind).toBe('');
    expect(cueOf(view({ phase: 'claim', turn: 1, discard: { seat: 3, tile: 12 }, legal: {} }), false).kind).toBe('');
  });
  it('自己回合有胡或杠按钮 → play 且带按钮提示', () => {
    expect(cueOf(view({ phase: 'play', turn: 0, legal: { ...legalPlay, hu: true } }), false)).toMatchObject({ kind: 'play', btns: true });
    expect(cueOf(view({ phase: 'play', turn: 0, legal: { ...legalPlay, gangs: [5] } }), false)).toMatchObject({ kind: 'play', btns: true });
    expect(cueOf(view({ phase: 'play', turn: 0, legal: legalPlay }), false)).toMatchObject({ kind: 'play', btns: false });
  });
  it('同一回合多次刷新 key 不变；换局、换一张可吃的牌 key 变', () => {
    const a = cueOf(view({ phase: 'play', turn: 0, legal: legalPlay }), false).key;
    expect(cueOf(view({ phase: 'play', turn: 0, legal: legalPlay }), false).key).toBe(a);
    expect(cueOf(view({ phase: 'play', turn: 0, legal: legalPlay }, { handNo: 2 }), false).key).not.toBe(a);
    const claim = { chi: [[4, 8]], peng: false, gang: false, hu: false };
    const c1 = cueOf(view({ phase: 'claim', turn: 1, discard: { seat: 3, tile: 12 }, legal: { claim } }), false).key;
    const c2 = cueOf(view({ phase: 'claim', turn: 2, discard: { seat: 1, tile: 40 }, legal: { claim } }), false).key;
    expect(c1).not.toBe(c2);
  });
  it('牌河和被各家拿走的弃牌合计区分出牌回合，杠后补牌不另算', () => {
    const play = (discards: number[], other: {type: string; from: number}[][]) => cueOf(view({
      phase: 'play', turn: 0, legal: legalPlay,
      players: [{ discards, melds: [{ type: 'agang', from: -1 }] }, ...other.map(melds => ({ melds }))],
    }), false).key;
    const start = play([], [[], [], []]);
    const one = play([46], [[], [], []]);
    expect(one).not.toBe(start);
    for (const type of ['chi', 'peng', 'mgang', 'bgang']) {
      expect(play([], [[{ type, from: 0 }], [], []])).toBe(one);
    }
    const two = play([], [[{ type: 'chi', from: 0 }], [], [{ type: 'peng', from: 0 }]]);
    expect(two).toBe(play([46, 7], [[], [], []]));
    expect(two).not.toBe(one);
    expect(play([], [[{ type: 'chi', from: 0 }], [{ type: 'peng', from: 1 }], [{ type: 'bgang', from: 0 }]])).toBe(two);
  });
});
