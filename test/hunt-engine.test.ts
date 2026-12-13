// Engine bug hunt (2026-12-12): every test here FAILS on the current code and documents a RULES.md mismatch.
import { describe, expect, it } from 'vitest';
import { act, newGame, type Game } from '../src/engine/game';
import { kindOf, mulberry32, parseKinds, WHITE } from '../src/engine/tiles';

const K = (s: string) => parseKinds(s)[0];

/** Same shape as test/game.test.ts table(): fixed hands by kind, wall = given kinds (head first). */
function table(hands: string[], opts: { de?: string; turn?: number; wall?: string } = {}): Game {
  const g = newGame(0, mulberry32(1));
  const used = new Set<number>();
  const id = (k: number) => { for (let i = 0; i < 4; i++) if (!used.has(k * 4 + i)) { used.add(k * 4 + i); return k * 4 + i; } throw new Error('too many ' + k); };
  g.deKind = K(opts.de ?? '9p');
  g.flowerKind = WHITE;
  for (let s = 0; s < 4; s++) {
    g.p[s] = { hand: parseKinds(hands[s]).map(id), melds: [], flowers: [], discards: [], noHu: false, noPeng: [], chiBan: -1 };
  }
  const head = parseKinds(opts.wall ?? '').map(id);
  const rest: number[] = [];
  for (let t = 0; t < 136; t++) if (!used.has(t) && kindOf(t) !== WHITE && kindOf(t) !== g.deKind) rest.push(t);
  g.wall = [...head, ...rest.slice(0, 40)];
  g.turn = opts.turn ?? 0; g.phase = 'play'; g.drawn = -1; g.firstTurn = false;
  return g;
}
const tileOf = (g: Game, s: number, k: string) => g.p[s].hand.find((t) => kindOf(t) === K(k))!;

describe('RULES 3 过碰不碰', () => {
  it('choosing 吃 over an offered 碰 counts as passing the 碰: same tile cannot be 碰 again before own next draw', () => {
    const g = table([
      '5m 19s 19p 1234z 56z 147s 25p',
      '55m 46m 9m 2356s 346p 1z 8s 9s 7p',
      '88s 99s 11p 3z 4z 456s 2m 7m 6z 8m 3p',
      '5m 123s 789p 2z 3z 4z 5z 6z 1m 9m 4s 2p',
    ], { de: '3m', turn: 0, wall: '5p 5p' });
    expect(act(g, 0, { type: 'discard', tile: tileOf(g, 0, '5m') })).toBeNull();
    const opt = g.claims[1]!;
    expect(opt.peng).toBe(true);
    expect(opt.chi.length).toBeGreaterThan(0);
    const chi = opt.chi.find((p) => p.every((t) => kindOf(t) !== K('5m')))!; // 4m+6m, keeps 55m
    expect(act(g, 1, { type: 'chi', tiles: chi })).toBeNull();
    expect(act(g, 1, { type: 'discard', tile: tileOf(g, 1, '1z') })).toBeNull(); // nobody claims
    expect(g.turn).toBe(2);
    expect(act(g, 2, { type: 'discard', tile: g.drawn })).toBeNull(); // 5p, nobody claims
    expect(g.turn).toBe(3);
    // seat 1 has not drawn since passing the 碰 on 5m
    expect(act(g, 3, { type: 'discard', tile: tileOf(g, 3, '5m') })).toBeNull();
    expect(g.claims[1]?.peng ?? false).toBe(false);
  });
});
