import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES as R } from '../src/engine/config';
import { canHuCounts } from '../src/engine/hu';
import { scoreWinner, type WinInput } from '../src/engine/score';
import { countsOf, parseKinds, EAST, SOUTH, WHITE } from '../src/engine/tiles';

const k = (s: string) => parseKinds(s);
const K = (s: string) => k(s)[0];
const can = (s: string, w = 0) => canHuCounts(countsOf(k(s)), w);
const base = (o: Partial<WinInput>): WinInput => ({
  seatWind: EAST, deKind: K('9z'.replace('9z', '9m')), flowerKind: WHITE, melds: [], flowers: 0,
  handKinds: [], wilds: 0, winTile: null, selfDraw: true, robKong: false, kongBloom: false, lastTile: false, ...o,
});

describe('胡牌判定（16 张起手，胡时 17 张 = 5 组 + 将）', () => {
  it('普通 17 张', () => {
    expect(can('123m 456m 789m 123s 456s 55p')).toBe(true);
    expect(can('123m 456m 789m 123s 456s 56p')).toBe(false);
  });
  it('得顶任意牌', () => {
    expect(can('123m 456m 789m 123s 456s 5p', 1)).toBe(true); // 得做将
    expect(can('13m 456m 789m 123s 456s 55p', 1)).toBe(true); // 嵌
    expect(can('1m 456m 789m 123s 456s 55p', 2)).toBe(true); // 两张得
    expect(can('456m 789m 123s 456s 55p', 3)).toBe(true); // 三张得自成一组
    expect(can('19m 19s 19p 1234z 567z', 3)).toBe(false);
  });
  it('张数不对不能胡', () => {
    expect(can('123m 456m 789m 123s 555p')).toBe(false);
  });
});

describe('番数和胡数', () => {
  it('清一色 4 番、碰碰胡 2 番', () => {
    const s = scoreWinner(base({ handKinds: k('111m 222m 333m 777m 999m 55m'), winTile: K('5m'), selfDraw: true, wilds: 0 }), R);
    const names = s.items.map((i) => i.label);
    expect(names).toContain('清一色');
    // 111 222 333 也可以拆成三个顺子，搜最高分应选碰碰胡
    expect(names).toContain('碰碰胡');
  });
  it('混一色 1 番', () => {
    const s = scoreWinner(base({ handKinds: k('123s 456s 789s 111z 55s 333z'.replace('333z', '22s 2s')), winTile: K('9s') }), R);
    expect(s.items.find((i) => i.label === '混一色')?.fan).toBe(1); // RULES v2：混一色 2 → 1 番
  });
  it('平胡：全顺子、两面听才算；嵌档不算', () => {
    const ping = scoreWinner(base({ handKinds: k('123m 456m 789s 234p 567p 88s'), winTile: K('4m'), selfDraw: false }), R);
    expect(ping.items.map((i) => i.label)).toContain('平胡');
    const qian = scoreWinner(base({ handKinds: k('123m 456m 789s 234p 567p 88s'), winTile: K('5m'), selfDraw: false }), R);
    expect(qian.items.map((i) => i.label)).not.toContain('平胡');
    expect(qian.items.map((i) => i.label)).toContain('嵌档');
  });
  it('靠柄：12 胡 3、89 胡 7', () => {
    const a = scoreWinner(base({ handKinds: k('123m 456m 789s 234p 567p 88s'), winTile: K('3m'), selfDraw: false }), R);
    expect(a.items.map((i) => i.label)).toContain('靠柄');
    const b = scoreWinner(base({ handKinds: k('123m 456m 789s 234p 567p 88p'), winTile: K('7s'), selfDraw: false }), R);
    expect(b.items.map((i) => i.label)).toContain('靠柄');
  });
  it('无得 1 番；1 张得 0 番；2 张 1 番；3 张 2 番', () => {
    const f = (w: number, hand: string) => scoreWinner(base({ handKinds: k(hand), wilds: w, winTile: K('1m') }), R).items.find((i) => i.label.includes('得') && !i.label.includes('还原'))?.fan ?? 0;
    expect(f(0, '123m 456m 789s 234p 567p 88s')).toBe(1);
    expect(f(1, '123m 456m 789s 234p 567p 8s')).toBe(0);
    expect(f(2, '123m 456m 789s 234p 567p')).toBe(1);
    expect(f(3, '123m 456m 789s 234p 56p')).toBe(2);
  });
  it('得还原：得当它本来那张用，每张 1 番', () => {
    // 得是 5p；手里 4p 6p + 得 → 得当 5p 用
    const s = scoreWinner(base({ deKind: K('5p'), handKinds: k('123m 456m 789s 46p 77s'), wilds: 1, winTile: K('1m') }), R);
    expect(s.items.find((i) => i.label.startsWith('得还原'))?.fan).toBe(1);
  });
  it('自摸得 1 番', () => {
    const s = scoreWinner(base({ handKinds: k('123m 456m 789s 234p 567p 8s'), wilds: 1, winTile: 'wild', selfDraw: true }), R);
    expect(s.items.map((i) => i.label)).toContain('自摸得');
  });
  it('四风会齐直接劣子；四张单风不能胡', () => {
    const s = scoreWinner(base({ handKinds: k('111z 222z 333z 44z 123m 456m'), winTile: K('4z'), selfDraw: true }), R);
    expect(s.items.map((i) => i.label)).toContain('四风会齐');
    expect(s.points).toBe(400); // 封顶 400（RULES v2 定回 400）
    expect(s.liezi).toBe(true);
    expect(can('1234z 123m 456m 789m 11p')).toBe(false);
  });
  it('四风会齐可以用得顶', () => {
    const s = scoreWinner(base({ handKinds: k('111z 222z 33z 44z 123m 456m'), wilds: 1, winTile: K('4z'), selfDraw: true }), R);
    expect(s.items.map((i) => i.label)).toContain('四风会齐');
  });
  it('大吊车：只剩一张单钓', () => {
    const s = scoreWinner(base({
      melds: [{ type: 'peng', kind: K('1m') }, { type: 'peng', kind: K('2m') }, { type: 'chi', kind: K('3s') }, { type: 'peng', kind: K('5p') }, { type: 'chi', kind: K('6p') }],
      handKinds: k('88s'), winTile: K('8s'), selfDraw: false,
    }), R);
    expect(s.items.map((i) => i.label)).toEqual(expect.arrayContaining(['大吊车', '单吊']));
  });
  it('点炮胡的那张凑成的刻子算明刻', () => {
    const s = scoreWinner(base({ handKinds: k('555m 123s 456s 789p 234p 99m'), winTile: K('5m'), selfDraw: false, seatWind: SOUTH }), R);
    expect(s.items.map((i) => i.label)).toContain('明刻 五万');
  });
  it('杠上开花、海底捞月、抢杠胡', () => {
    const h = k('123m 456m 789s 234p 567p 88s');
    const a = scoreWinner(base({ handKinds: h, winTile: K('1m'), kongBloom: true, lastTile: true }), R).items.map((i) => i.label);
    expect(a).toEqual(expect.arrayContaining(['杠上开花', '海底捞月']));
    const b = scoreWinner(base({ handKinds: h, winTile: K('1m'), selfDraw: false, robKong: true }), R).items.map((i) => i.label);
    expect(b).toContain('抢杠胡');
  });
  it('得的顶替方式取最高分', () => {
    // 两张得：可以做 345m 顺子+将，也可以做中刻（中发 1 番、暗刻 8 胡）
    const s = scoreWinner(base({ handKinds: k('123m 456s 789s 234p 55p 5z'), wilds: 2, winTile: K('1m') }), R);
    expect(s.items.map((i) => i.label)).toContain('暗刻 中');
  });
});
