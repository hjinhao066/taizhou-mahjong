import { describe, expect, it } from 'vitest';
import { act, legal, newGame, waitingOn, type Game } from '../src/engine/game';
import { decide } from '../src/engine/ai';
import { DEFAULT_RULES as R, rulesFor } from '../src/engine/config';
import { kindOf, mulberry32, parseKinds, RED, WHITE } from '../src/engine/tiles';
import { buildGame } from './helpers';

const K = (s: string) => parseKinds(s)[0];

/** 直接摆牌：给每家指定手牌（kind 记法），id 自动分配 */
function table(hands: string[], opts: { de?: string; turn?: number; wallLeft?: number } = {}): Game {
  const g = newGame(0, mulberry32(1));
  const used = new Set<number>();
  const id = (k: number) => { for (let i = 0; i < 4; i++) if (!used.has(k * 4 + i)) { used.add(k * 4 + i); return k * 4 + i; } throw new Error('too many ' + k); };
  g.deKind = K(opts.de ?? '9p');
  g.flowerKind = WHITE;
  for (let s = 0; s < 4; s++) {
    g.p[s] = { hand: parseKinds(hands[s]).map(id), melds: [], flowers: [], discards: [], noHu: false, noPeng: [], chiBan: -1 };
  }
  const rest: number[] = [];
  for (let t = 0; t < 136; t++) if (!used.has(t) && kindOf(t) !== WHITE && kindOf(t) !== g.deKind) rest.push(t);
  g.wall = rest.slice(0, (opts.wallLeft ?? 60));
  g.turn = opts.turn ?? 0; g.phase = 'play'; g.drawn = -1; g.firstTurn = false;
  return g;
}
const tileOf = (g: Game, s: number, k: string) => g.p[s].hand.find((t) => kindOf(t) === K(k))!;

describe('吃', () => {
  it('只能吃上家；吃进的那种牌这一手不能打', () => {
    const g = table(['3m 19s 19p 1234z 56z 147s 25p', '12m 3m 689m 77m 2356s 346p', '24m 55m 88s 99s 11p 3z 4z 456s', '66m 4s 7s 8p 22z 11z 66z 55z 9m 5s'], { turn: 0 });
    expect(act(g, 0, { type: 'discard', tile: tileOf(g, 0, '3m') })).toBeNull();
    expect(g.claims[2]).toBeNull(); // 对家有 24m 也不能吃
    expect(g.claims[1]!.chi.length).toBe(1);
    expect(act(g, 1, { type: 'chi', tiles: g.claims[1]!.chi[0] })).toBeNull();
    expect(g.turn).toBe(1);
    const own3m = tileOf(g, 1, '3m');
    expect(legal(g, 1).discard).not.toContain(own3m);
    expect(act(g, 1, { type: 'discard', tile: own3m })).toBe('chiBan');
    expect(act(g, 1, { type: 'discard', tile: tileOf(g, 1, '9m') })).toBeNull();
  });
});

describe('抢牌优先级', () => {
  it('胡 > 碰 > 吃，先回应的低优先级要等高优先级的人', () => {
    // 0 打 5m：1 能吃（46m），2 能碰（55m），3 能胡（单吊 5m）
    const g = table([
      '5m 19s 19p 1234z 56z 147s 25p',
      '46m 689m 77m 2356s 346p 1z',
      '55m 88s 99s 11p 3z 4z 456s 2m 7m',
      '123s 456s 789s 123p 456p 5m',
    ], { turn: 0 });
    act(g, 0, { type: 'discard', tile: tileOf(g, 0, '5m') });
    expect(g.claims[1]!.chi.length).toBeGreaterThan(0);
    expect(g.claims[2]!.peng).toBe(true);
    expect(g.claims[3]!.hu).toBe(true);
    act(g, 1, { type: 'chi', tiles: g.claims[1]!.chi[0] });
    expect(g.phase).toBe('claim');
    act(g, 2, { type: 'peng' });
    expect(g.phase).toBe('claim');
    act(g, 3, { type: 'hu' });
    expect(g.phase).toBe('over');
    expect(g.result!.winner).toBe(3);
    expect(g.result!.how).toBe('discard');
    expect(g.result!.from).toBe(0);
  });
  it('几家同时能胡，按下家、对家、上家顺序', () => {
    const g = table([
      '123s 456s 789s 123p 456p 5m',
      '5m 19s 19p 1234z 56z 147s 25p',
      '123m 456m 789m 789p 222z 5m',
      '1z 8p 3z 4z 5z 6z 11m 99m 23p 77p',
    ], { turn: 1 });
    act(g, 1, { type: 'discard', tile: tileOf(g, 1, '5m') });
    expect(g.claims[2]!.hu && g.claims[0]!.hu).toBe(true);
    act(g, 0, { type: 'hu' });
    expect(g.phase).toBe('claim'); // 2 是下家，优先
    act(g, 2, { type: 'hu' });
    expect(g.result!.winner).toBe(2);
  });
});

describe('过胡不胡、过碰不碰', () => {
  it('放过胡，到自己下次摸牌前不能胡；摸牌后恢复', () => {
    const g = table([
      '5m 19s 19p 1234z 56z 147s 25p',
      '5m 689m 77m 2356s 346p 1z 7p',
      '123s 456s 789s 123p 456p 5m',
      '1z 2z 3z 4z 5z 6z 11m 99m 23p 77p',
    ], { turn: 0 });
    act(g, 0, { type: 'discard', tile: tileOf(g, 0, '5m') });
    act(g, 2, { type: 'pass' });
    for (const s of waitingOn(g)) act(g, s, { type: 'pass' });
    expect(g.p[2].noHu).toBe(true);
    // 1 摸牌后打 5m，2 不能胡
    expect(g.turn).toBe(1);
    act(g, 1, { type: 'discard', tile: tileOf(g, 1, '5m') });
    expect(g.claims[2]?.hu ?? false).toBe(false);
  });
  it('放过碰，下次摸牌前同一张不能碰', () => {
    const g = table([
      '7p 19s 19p 1234z 56z 147s 25m',
      '7p 689m 77m 2356s 346p 1z 1p',
      '77p 123s 456s 789s 1m 3m 5m 5z 6z',
      '1z 2z 3z 4z 5z 6z 11m 99m 23p 88p',
    ], { turn: 0 });
    act(g, 0, { type: 'discard', tile: tileOf(g, 0, '7p') });
    expect(g.claims[2]!.peng).toBe(true);
    act(g, 2, { type: 'pass' });
    for (const s of waitingOn(g)) act(g, s, { type: 'pass' });
    expect(g.turn).toBe(1);
    act(g, 1, { type: 'discard', tile: tileOf(g, 1, '7p') });
    expect(g.claims[2]?.peng ?? false).toBe(false);
  });
});

describe('得', () => {
  it('打出的得别人不能吃碰杠胡', () => {
    const g = table([
      '9p 19s 1p 1234z 56z 147s 25m',
      '78p 689m 77m 2356s 346p 1z',
      '9p 123s 456s 789s 1m 3m 5m 5z 6z'.replace(' 9p', '').replace('9p ', '99m '),
      '1z 2z 3z 4z 5z 6z 11m 23p 88p 9s',
    ], { turn: 0, de: '9p' });
    g.rules = { ...g.rules, canDiscardWild: true }; // 得默认不能打（RULES 1，12-12）；这里测的是打出去的得别人不能要
    act(g, 0, { type: 'discard', tile: tileOf(g, 0, '9p') });
    expect(g.phase).toBe('play');
    expect(g.turn).toBe(1);
  });
  it('翻出白板：白板当得，红中当花', () => {
    // 翻得是牌尾最后一张
    const g = buildGame({
      hands: ['123m 456m 789m 123s 456s 11p', '234m 567m 22s 33s 44s 55p 66p', '1z 2z 3z 4z 1z 2z 3z 4z 77p 88p 99p'.replace(/ /g, ' '), '678s 678s 234p 345p 99s'],
      de: '7z',
    });
    expect(g.deKind).toBe(WHITE);
    expect(g.flowerKind).toBe(RED);
  });
});

describe('补花、满贯、流局、抢杠', () => {
  it('起手白板亮出并补牌，手牌张数不变', () => {
    const g = buildGame({
      hands: ['7z 7z 123m 456m 789m 123s 456s', '234m 567m 22s 33s 44s 55p 66p', '1z 2z 3z 4z 1z 2z 3z 4z 77p 88p 99p 9s 9s', '678s 678s 234p 345p 11m 99m'],
      de: '5z',
    });
    expect(g.p[0].flowers.length).toBeGreaterThanOrEqual(2);
    expect(g.p[0].hand.length).toBe(17);
    expect(g.p[0].hand.some((t) => kindOf(t) === WHITE)).toBe(false);
  });
  it('摸到第 4 张花直接满贯，按封顶', () => {
    const g = table(['19s 19p 1234z 56z 147s 25m 3m', '689m 77m 2356s 346p 1z 1p', '123s 456s 789s 1m 3m 5m 5z 6z 7p', '1z 2z 3z 4z 5z 6z 11m 99m 23p 88p'], { turn: 0 });
    g.p[1].flowers = [WHITE * 4, WHITE * 4 + 1, WHITE * 4 + 2];
    g.wall.unshift(WHITE * 4 + 3);
    act(g, 0, { type: 'discard', tile: tileOf(g, 0, '1s') });
    if (g.phase === 'claim') for (const s of waitingOn(g)) act(g, s, { type: 'pass' });
    expect(g.result?.how).toBe('manguan');
    expect(g.result!.players![1].score.points).toBe(R.capPoints);
    expect(g.result!.money[1]).toBe(120); // 封顶 400 → 三家各付劣子 400 ÷ 10 = 40
  });
  it('牌墙剩 16 张流局，庄家下庄', () => {
    const g = table(['19s 19p 1234z 56z 147s 25m 3m', '689m 77m 2356s 346p 1z 1p', '123s 456s 789s 1m 3m 5m 5z 6z 7p', '1z 2z 3z 4z 5z 6z 11m 99m 23p 88p'], { turn: 0, wallLeft: 16 });
    act(g, 0, { type: 'discard', tile: tileOf(g, 0, '1s') });
    if (g.phase === 'claim') for (const s of waitingOn(g)) act(g, s, { type: 'pass' });
    expect(g.result?.type).toBe('draw');
    expect(g.result!.nextDealer).toBe(1);
  });
  it('补杠可以被抢杠胡，杠作废', () => {
    const g = table(['5m 19s 19p 1234z 56z 147s', '689m 77m 2356s 346p 1z 1p', '123s 456s 789s 123p 456p 5m', '1z 2z 3z 4z 5z 6z 11m 99m 23p 88p'], { turn: 0 });
    g.p[0].melds.push({ type: 'peng', kind: K('5m'), tiles: [K('5m') * 4 + 1, K('5m') * 4 + 2, K('5m') * 4 + 3], from: 1, claimed: -1 });
    g.drawn = g.p[0].hand[0];
    expect(legal(g, 0).gangs).toContain(K('5m'));
    act(g, 0, { type: 'gang', kind: K('5m') });
    expect(g.phase).toBe('robkong');
    act(g, 2, { type: 'hu' });
    expect(g.result!.winner).toBe(2);
    expect(g.result!.how).toBe('rob');
    expect(g.result!.players![2].score.items.map((i) => i.label)).toContain('抢杠胡');
    expect(g.p[0].melds[0].type).toBe('peng');
  });
});

// 四种玩法：16/13 张 × 有/无得（RULES.md 6、7）
const WILD_KEYS = ['wilds', 'natural', 'selfDrawWild'];
describe.each([[16, true, 3000], [16, false, 1500], [13, true, 1500], [13, false, 1500]] as const)('电脑玩家随机对局（压力，%i 张版，有得 %s）', (V, W, N) => {
  it(`${N} 局：都能打完、不抛错、牌不丢、每局钱合计为 0`, () => {
    let wins = 0, draws = 0, mg = 0;
    for (let seed = 1; seed <= N; seed++) {
      const g = newGame(seed % 4, mulberry32(seed), rulesFor(V, undefined, W));
      // 无赖子局永远不翻得，白板当花（RULES v2：13 张无赖子版白板是普通字牌，没有花）
      if (!W) { expect(g.deKind).toBe(-1); expect(g.deTile).toBe(-1); expect(g.flowerKind).toBe(V === 16 ? WHITE : -1); }
      if (seed < 50 && g.phase !== 'over') expect(g.p.map((p) => p.hand.length)).toEqual([0, 1, 2, 3].map((s) => (s === seed % 4 ? V + 1 : V)));
      let steps = 0;
      while (g.phase !== 'over') {
        const ws = waitingOn(g);
        expect(ws.length).toBeGreaterThan(0);
        // 回应顺序打乱，测试「先回应的要等高优先级」
        const s = ws[(seed + steps) % ws.length];
        const a = decide(g, s)!;
        const err = act(g, s, a);
        if (err) throw new Error(`seed ${seed} seat ${s} ${JSON.stringify(a)}: ${err}`);
        if ((g.phase as string) !== 'over') {
          let n = g.wall.length + (g.deTile >= 0 ? 1 : 0) + (g.rob ? 1 : 0);
          for (const p of g.p) n += p.hand.length + p.flowers.length + p.discards.length + p.melds.reduce((a, m) => a + m.tiles.length, 0);
          if (n !== 136) throw new Error(`seed ${seed}: ${n} tiles`);
          const fullHands = g.p.every((p, s) => p.hand.length + p.melds.length * 3 === (s === g.turn && g.phase === 'play' ? V + 1 : V) || (g.phase === 'robkong'));
          if (!fullHands) throw new Error(`seed ${seed}: hand size`);
        }
        if (++steps > 2000) throw new Error('stuck ' + seed);
      }
      const r = g.result!;
      expect(r.money.reduce((a, b) => a + b, 0)).toBe(0);
      if (r.type === 'win') { wins++; if (r.how === 'manguan') mg++; } else draws++;
      // 无赖子局：结算里一项跟得有关的都没有（胡家、未胡家都算）
      if (!W) for (const pl of r.players ?? []) for (const it of pl.score.items) expect(WILD_KEYS).not.toContain(it.k);
    }
    expect(wins).toBeGreaterThan(N / 10);
    console.log(`wins ${wins} draws ${draws} manguan ${mg}`);
  }, 60000);
});
