// 老电脑（12-12 升级前的 src/engine/ai.ts 原样），只给 scripts/sim-bot.ts 当对照
import { legal, type Action, type Game } from '../src/engine/game';
import { KINDS, isDragon, isSuit, kindOf, seatWind } from '../src/engine/tiles';

function tileValue(c: number[], k: number, sw: number): number {
  const n = c[k];
  let v = 0;
  if (n >= 3) v += 9;
  else if (n === 2) v += 5;
  if (isSuit(k)) {
    const r = k % 9;
    if (r > 0 && c[k - 1]) v += 2;
    if (r < 8 && c[k + 1]) v += 2;
    if (r > 1 && c[k - 2]) v += 1;
    if (r < 7 && c[k + 2]) v += 1;
    if (r === 0 || r === 8) v -= 0.4;
    else if (r >= 2 && r <= 6) v += 0.3;
  } else if (k === sw || isDragon(k)) {
    v += 0.6;
  }
  return v;
}

export function chooseDiscard(g: Game, seat: number): number {
  const L = legal(g, seat);
  const hand = g.p[seat].hand;
  const c = new Array(KINDS).fill(0);
  for (const t of hand) if (kindOf(t) !== g.deKind) c[kindOf(t)]++;
  const sw = seatWind(seat, g.dealer);
  let best = -1, bestV = Infinity;
  for (const t of L.discard) {
    const k = kindOf(t);
    const v = k === g.deKind ? 1000 : tileValue(c, k, sw);
    if (v < bestV) { bestV = v; best = t; }
  }
  return best >= 0 ? best : L.discard[0];
}

export function decide(g: Game, seat: number): Action | null {
  const L = legal(g, seat);
  if (g.phase === 'play' && g.turn === seat) {
    if (L.hu) return { type: 'hu' };
    if (L.gangs.length) return { type: 'gang', kind: L.gangs[0] };
    return { type: 'discard', tile: chooseDiscard(g, seat) };
  }
  if (L.claim && !L.responded) {
    const o = L.claim;
    if (o.hu) return { type: 'hu' };
    if (o.gang) return { type: 'gang', kind: kindOf(g.discard!.tile) };
    if (o.peng) return { type: 'peng' };
    if (o.chi.length) {
      // 用来吃的两张都不是对子才吃
      const c = new Array(KINDS).fill(0);
      for (const t of g.p[seat].hand) c[kindOf(t)]++;
      const ok = o.chi.find((pair) => pair.every((t) => c[kindOf(t)] === 1));
      if (ok) return { type: 'chi', tiles: ok };
    }
    return { type: 'pass' };
  }
  return null;
}
