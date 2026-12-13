// 13 张版（RULES.md 第 6 节）：发牌张数、4 组 + 1 对胡牌、算分和 16 张版一样
import { describe, expect, it } from 'vitest';
import { act, legal, newGame, waitingOn, type Game } from '../src/engine/game';
import { decide } from '../src/engine/ai';
import { rulesFor } from '../src/engine/config';
import { kindOf, mulberry32, parseKinds } from '../src/engine/tiles';
import { buildGame, fakeIO } from './helpers';
import { Room } from '../src/server/room';
import { systemPrompt } from '../src/server/ai/prompt';
import { SYSTEM_PROMPT } from '../src/server/ai/prompts.gen';

const R13 = rulesFor(13);
const tileOf = (g: Game, s: number, k: string) => g.p[s].hand.find((t) => kindOf(t) === parseKinds(k)[0])!;

describe('13 张版', () => {
  it('起手：庄家 14 张，其他 13 张；比 16 张版少抓 12 张', () => {
    const a = newGame(2, mulberry32(9), R13), b = newGame(2, mulberry32(9));
    const n = (g: Game) => g.p.map((p) => p.hand.length);
    expect(n(a)).toEqual([13, 13, 14, 13]);
    expect(n(b)).toEqual([16, 16, 17, 16]);
    expect(a.headTaken).toBe(b.headTaken - 12);
  });

  it('4 组 + 1 对点炮胡，算分照 16 张版（平胡、无得）', () => {
    const g = buildGame({
      rules: R13,
      hands: ['123m 456m 789m 3s 99p 1z 2z', '234p 567p 789s 11z 45s', '2z 3z 4z 2z 3z 4z 77p 88p 13p 5z', '678s 678s 234m 11p 6z 6z'],
      de: '9m',
    });
    expect(g.p.map((p) => p.hand.length)).toEqual([14, 13, 13, 13]);
    expect(legal(g, 0).hu).toBeFalsy();
    act(g, 0, { type: 'discard', tile: tileOf(g, 0, '3s') });
    expect(g.claims[1]!.hu).toBe(true);
    expect(g.claims[2]?.hu ?? false).toBe(false);
    for (const s of waitingOn(g)) act(g, s, s === 1 ? { type: 'hu' } : { type: 'pass' });
    expect(g.phase).toBe('over');
    const r = g.result!;
    expect(r.winner).toBe(1);
    expect(r.how).toBe('discard');
    const sc = r.players![1].score;
    const whys = sc.items.map((i: any) => i.k);
    expect(whys).toContain('ping');
    expect(whys).toContain('wilds');
    // (10 底胡 + 0) × 2^(平胡 1 + 无得 1) = 40
    expect(sc.points).toBe(40);
    expect(r.money.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('13 张手里差一张（3 组 + 2 搭子）不能胡', () => {
    const g = buildGame({
      rules: R13,
      hands: ['123m 456m 789m 3s 99p 1z 2z', '234p 567p 789s 1z 4z 45s', '2z 3z 4z 2z 3z 77p 88p 13p 5z 5z', '678s 678s 234m 11p 6z 6z'],
      de: '9m',
    });
    act(g, 0, { type: 'discard', tile: tileOf(g, 0, '3s') });
    expect(g.claims[1]?.hu ?? false).toBe(false);
  });

  it('规则电脑能把 13 张版整局打完', { timeout: 60000 }, () => { // 新电脑每步要算牌，机器忙时 200 局会超过默认 5 秒
    for (let seed = 1; seed <= 200; seed++) {
      const g = newGame(seed % 4, mulberry32(seed), R13);
      for (let i = 0; g.phase !== 'over'; i++) {
        const s = waitingOn(g)[0];
        expect(act(g, s, decide(g, s)!)).toBeNull();
        if (i > 2000) throw new Error('stuck');
      }
      expect(g.result!.money.reduce((a, b) => a + b, 0)).toBe(0);
    }
  });

  it('房主在大厅选 13 张：开局按 13 张发；一局中间不能换；别人不能改；下一局前能换回 16 张', () => {
    const f = fakeIO(5);
    const r = Room.create('61234', f.io);
    r.connect('A', 'A'); r.connect('B', 'B');
    expect(r.handle('B', { t: 'tiles', v: 13 })).toBe('hostOnly');
    expect(r.handle('A', { t: 'tiles', v: 12 as any })).toBe('unknown');
    expect(r.handle('A', { t: 'tiles', v: 13 })).toBeNull();
    expect(r.view(0).tiles).toBe(13);
    r.handle('A', { t: 'start' });
    expect(r.d.game!.rules.handSize).toBe(13);
    expect(r.d.game!.p[r.d.dealer].hand.length).toBe(14);
    expect(r.handle('A', { t: 'tiles', v: 16 })).toBe('notDuringHand');
    r.d.seats[0]!.auto = true; r.d.seats[1]!.auto = true;
    for (let i = 0; i < 4000 && r.d.stage === 'playing'; i++) f.run(1000);
    expect(r.d.stage).toBe('result');
    expect(r.handle('A', { t: 'tiles', v: 16 })).toBeNull();
    r.handle('A', { t: 'next' }); r.handle('B', { t: 'next' });
    expect(r.d.game!.rules.handSize).toBe(16);
  });

  it('大模型的系统提示词按版本说 4 组 / 13 张', () => {
    expect(systemPrompt(16)).toBe(SYSTEM_PROMPT);
    const p = systemPrompt(13);
    expect(p).toContain('起手 13 张，庄家 14 张');
    expect(p).toContain('4 组（顺子、刻子、杠）加 1 对将');
    expect(p).not.toContain('5 组');
    expect(p).not.toContain('庄家 17 张');
  });
});
