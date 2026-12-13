import { newGame, act, waitingOn } from '../src/engine/game';
import { decide } from '../src/engine/ai';
import { scoreWinner } from '../src/engine/score';
import { DEFAULT_RULES as R } from '../src/engine/config';
import { mulberry32, parseKinds, EAST, WHITE } from '../src/engine/tiles';
let max = 0, wins = 0, draws = 0, mg = 0, sumFan = 0, liezi = 0, maxSeed = 0;
const t0 = performance.now();
for (let seed = 1; seed <= 5000; seed++) {
  const g = newGame(seed % 4, mulberry32(seed));
  while (g.phase !== 'over') {
    const s = waitingOn(g)[0];
    const a = decide(g, s)!;
    const t = performance.now();
    act(g, s, a);
    const d = performance.now() - t;
    if (d > max) { max = d; maxSeed = seed; }
  }
  const r = g.result!;
  if (r.type === 'win') { wins++; if (r.how === 'manguan') mg++; const sc = r.players![r.winner!].score; sumFan += sc.fan; if (sc.liezi) liezi++; } else draws++;
}
console.log({ games: 5000, ms: Math.round(performance.now() - t0), maxActMs: max.toFixed(2), maxSeed, wins, draws, mg, avgFan: (sumFan / wins).toFixed(2), liezi });
// 最坏：3 张得的打分
const t = performance.now();
for (let i = 0; i < 100; i++) scoreWinner({ seatWind: EAST, deKind: 0, flowerKind: WHITE, melds: [], flowers: 0, handKinds: parseKinds('123s 234s 345s 456p 56p'), wilds: 3, winTile: 'wild', selfDraw: true, robKong: false, kongBloom: false, lastTile: false }, R);
console.log('score 3 wilds avg ms', ((performance.now() - t) / 100).toFixed(2));
// 热身后的单步最慢
let max2 = 0; const hist: number[] = [];
for (let seed = 1; seed <= 5000; seed++) {
  const g = newGame(seed % 4, mulberry32(seed));
  while (g.phase !== 'over') {
    const s = waitingOn(g)[0];
    const t = performance.now();
    const a = decide(g, s)!;
    act(g, s, a);
    const d = performance.now() - t; hist.push(d);
    if (d > max2) max2 = d;
  }
}
hist.sort((a, b) => a - b);
console.log('warm decide+act: p50', hist[hist.length >> 1].toFixed(3), 'p99', hist[Math.floor(hist.length * 0.99)].toFixed(3), 'p99.99', hist[Math.floor(hist.length * 0.9999)].toFixed(3), 'max', max2.toFixed(2));
