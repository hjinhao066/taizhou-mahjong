// 第一轮挖虫（2026-12-12，基线 f75cbc1）确认的引擎问题：每条修前失败、修后通过，留作回归
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES as R } from '../src/engine/config';
import { scoreWinner, type WinInput } from '../src/engine/score';
import { parseKinds, EAST } from '../src/engine/tiles';

const k = (s: string) => parseKinds(s);
const K = (s: string) => k(s)[0];
const base = (o: Partial<WinInput>): WinInput => ({
  seatWind: EAST, deKind: K('9p'), flowerKind: K('7z'), melds: [], flowers: 0,
  handKinds: [], wilds: 0, winTile: null, selfDraw: false, robKong: false, kongBloom: false, lastTile: false, ...o,
});

describe('dir1 P0-01 自摸第二张得', () => {
  it('同一顺子两张得：新摸的得可以落在任一个得位，取平胡最高分（原始 192 → 200 点，不是 120）', () => {
    const s = scoreWinner(base({
      deKind: K('4m'),
      melds: ['1s', '4s', '1p', '4p'].map((x) => ({ type: 'chi' as const, kind: K(x) })),
      handKinds: k('2m 77p'), wilds: 2, winTile: 'wild', selfDraw: true,
    }), R);
    expect(s.items.map((i) => i.k)).toContain('ping');
    // 12 胡 × 2⁴ = 192，进位 200，没到 400 封顶（落错得位只有 120 以下）
    expect(s.raw).toBe(192);
    expect(s.points).toBe(200);
  });
});

import { act, legal, newGame, waitingOn, type Game } from '../src/engine/game';
import { buildGame } from './helpers';

describe('dir1 P0-02 庄家起手补花后胡', () => {
  it('按最后补到的那张算胡法：补到四筒凑成二三四筒，平胡 128 → 130 点（不是 70）', () => {
    const g = buildGame({
      hands: ['123m 456m 789s 23p 567p 88p 7z', ...Array(3).fill('147m 147s 147p 123456z 8s')],
      de: '9p', tail: '4p',
    });
    expect(g.p[0].flowers.length).toBe(1);
    expect(legal(g, 0).hu).toBe(true);
    expect(act(g, 0, { type: 'hu' })).toBeNull();
    expect(g.result!.players![0].score.items.map((i) => i.k)).toContain('ping');
    // 16 胡 × 2³ = 128 → 130，没到 400 封顶；三家各付 130 ÷ 10 = 13
    expect(g.result!.players![0].score.raw).toBe(128);
    expect(g.result!.players![0].score.points).toBe(130);
    expect(g.result!.money).toEqual([39, -13, -13, -13]);
  });
});

import { decide } from '../src/engine/ai';
import { kindOf, mulberry32 } from '../src/engine/tiles';

describe('dir1 P0-03 牌墙到流局线', () => {
  it('摸了最后一张不能自摸就打出：直接流局，别人不能再点炮、吃碰（四家 0）', () => {
    let claimable = 0, checked = 0;
    for (let seed = 1; seed <= 2000 && checked < 40; seed++) {
      const g = newGame(seed % 4, mulberry32(seed));
      for (let i = 0; i < 3000 && g.phase !== 'over'; i++) {
        const s = waitingOn(g)[0];
        if (g.phase === 'play' && g.turn === s && g.wall.length === g.rules.reserveTiles && !legal(g, s).hu) break;
        // 只要摸到流局线：用「不胡、不要牌、打第一张」的笨打法，几乎每局都能走到（电脑太会胡就凑不够局数）
        const L = legal(g, s);
        act(g, s, g.phase === 'play' ? { type: 'discard', tile: L.discard[0] } : { type: 'pass' });
      }
      if (g.phase !== 'play' || g.wall.length !== g.rules.reserveTiles) continue;
      checked++;
      const s = g.turn;
      for (const t of legal(g, s).discard) {
        // 不看引擎，自己数：有没有别家能碰这张
        if (g.p.some((p, j) => j !== s && p.hand.filter((x) => kindOf(x) === kindOf(t)).length >= 2)) claimable++;
        const c: Game = structuredClone(g);
        expect(act(c, s, { type: 'discard', tile: t })).toBeNull();
        expect(c.phase).toBe('over');
        expect(c.result!.type).toBe('draw');
        expect(c.result!.money).toEqual([0, 0, 0, 0]);
      }
    }
    expect(checked).toBeGreaterThan(10);
    expect(claimable).toBeGreaterThan(0);
  });
});

describe('dir1 P1-05 叫吃不打没有例外', () => {
  it('吃完手里只剩被禁打的那种牌：这种吃法不提供；还有别的牌可打就照常提供', () => {
    const mk = (extra: string) => {
      const g = buildGame({
        hands: ['5m 147s 147p 1234z 258s 369p', '4556m 123z 89m 36s 58p 8s 9s 2p', '147m 258p 369s 1234z 237m', '258m 147p 36s 1234z 66z 9p 9s'],
        de: '6s',
      });
      const pl = g.p[1];
      const keep = ['4m', '5m', '5m', '6m', ...(extra ? [extra] : [])].map(K);
      pl.hand = keep.map((kk) => { const i = pl.hand.findIndex((t) => kindOf(t) === kk); const t = pl.hand[i]; pl.hand.splice(i, 1); return t; });
      pl.melds = [9, 12, 18, 21].map((kind) => ({ type: 'chi' as const, kind, tiles: [kind, kind + 1, kind + 2].map((x) => x * 4 + 3), from: 0, claimed: kind * 4 + 3 }));
      expect(act(g, 0, { type: 'discard', tile: g.p[0].hand.find((t) => kindOf(t) === K('5m'))! })).toBeNull();
      return g;
    };
    expect(mk('').claims[1]?.chi ?? []).toEqual([]);
    expect(mk('8s').claims[1]!.chi.length).toBeGreaterThan(0);
  });
});
describe('dir1 P1-06 补杠要摸到第四张', () => {
  it('手里本来三张红中，碰了第四张、没摸牌：不能马上补杠', () => {
    const g = buildGame({
      hands: ['5z 258m 258s 258p 1234z 369m', '555z 147m 147s 147p 1234z', '369s 369p 1234z 66z 9m 9p 8m 8s', '1234z 6z 9s 2m 5m 2s 5s 2p 5p 3m 3s 3p 7m'],
      de: '6s',
    });
    const RED = K('5z');
    expect(act(g, 0, { type: 'discard', tile: g.p[0].hand.find((t) => kindOf(t) === RED)! })).toBeNull();
    for (const s of [2, 3]) if (g.claims[s]) act(g, s, { type: 'pass' });
    expect(act(g, 1, { type: 'peng' })).toBeNull();
    expect(g.turn).toBe(1);
    expect(legal(g, 1).gangs).not.toContain(RED);
    expect(act(g, 1, { type: 'gang', kind: RED })).toBe('cantGang');
  });
});
