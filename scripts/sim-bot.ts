// 新规则电脑 ×2 对老电脑 ×2 的模拟对打。只用引擎，不起服务器。
// 跑法（esbuild 打包后用 node 跑，worker 线程并行）：
//   npx esbuild scripts/sim-bot.ts --bundle --platform=node --format=esm --outfile=/tmp/sim-bot.mjs && node /tmp/sim-bot.mjs --hands 20000 --mode self
// --mode self：每把自己选求胡/做大（线上就是这样）；fast / big：强行固定打法，做对照
// --rules 16 | 13 | 16n（无得）；--threads 并行数；--json 输出文件；--set alphaFast=0.8,mu=0.3 调参
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { act, newGame, waitingOn, type Action } from '../src/engine/game';
import { AI_PARAMS, buildView, think, styleOf, PERSONA_STYLE, type StylePref } from '../src/engine/ai';
import { decide as legacyDecide } from './legacy-ai';
import { DEFAULT_RULES, rulesFor } from '../src/engine/config';
import { mulberry32 } from '../src/engine/tiles';

const PERSONAS = Object.keys(PERSONA_STYLE);
const COMBOS = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];

interface Bucket { n: number; wins: number; net: number; winPts: number; dealIn: number; zimo: number; fan: number; hu: number; diffNet: number; bigHands: number }
const bucket = (): Bucket => ({ n: 0, wins: 0, net: 0, winPts: 0, dealIn: 0, zimo: 0, fan: 0, hu: 0, diffNet: 0, bigHands: 0 });
interface Stats {
  hands: number; draws: number;
  old: Bucket; neu: Bucket;
  byStyle: Record<'fast' | 'big', Bucket>;
  byPersona: Record<string, Bucket>;
  decisions: number; bigDecisions: number;
  handsEverBig: number;
  thinkMs: number; thinkN: number; thinkMax: number;
  /** 胡牌时各番种出现几次：old / neu */
  items: Record<'old' | 'neu', Record<string, number>>;
}
const empty = (): Stats => ({
  hands: 0, draws: 0, old: bucket(), neu: bucket(), byStyle: { fast: bucket(), big: bucket() },
  byPersona: Object.fromEntries(PERSONAS.map((p) => [p, bucket()])),
  decisions: 0, bigDecisions: 0, handsEverBig: 0, thinkMs: 0, thinkN: 0, thinkMax: 0,
  items: { old: {}, neu: {} },
});

function run(from: number, to: number, mode: string, rulesKey: string, set: string): Stats {
  for (const kv of set.split(',').filter(Boolean)) { const [k, v] = kv.split('='); if (!(k in AI_PARAMS)) throw new Error('no param ' + k); (AI_PARAMS as Record<string, number>)[k] = Number(v); }
  const rules = rulesKey === '13' ? rulesFor(13) : rulesKey === '16n' ? rulesFor(16, DEFAULT_RULES, false) : DEFAULT_RULES;
  const st = empty();
  for (let i = from; i < to; i++) {
    const g = newGame(i % 4, mulberry32(1_000_003 + i * 7919), rules);
    const combo = COMBOS[Math.floor(i / 4) % 6];
    const persona = [0, 1, 2, 3].map((s) => PERSONAS[(i + s) % 4]);
    const pref = (s: number): StylePref => mode === 'fast' ? { bias: -100, gamble: 0 } : mode === 'big' ? { bias: 100, gamble: 0 } : styleOf(persona[s]);
    const dec = [0, 0, 0, 0], big = [0, 0, 0, 0];
    for (let step = 0; step < 5000 && g.phase !== 'over'; step++) {
      const s = waitingOn(g)[0];
      let a: Action | null;
      if (combo.includes(s)) {
        const t0 = performance.now();
        const t = think(buildView(g, s), pref(s));
        const d = performance.now() - t0;
        st.thinkMs += d; st.thinkN++; if (d > st.thinkMax) st.thinkMax = d;
        a = t.action;
        if (g.phase === 'play' && a && a.type !== 'hu') { dec[s]++; if (t.big) big[s]++; }
      } else a = legacyDecide(g, s);
      if (!a || act(g, s, a)) throw new Error(`bad action hand ${i} seat ${s} ${JSON.stringify(a)}`);
    }
    const r = g.result!;
    st.hands++;
    if (r.type === 'draw') st.draws++;
    for (let s = 0; s < 4; s++) {
      const isNew = combo.includes(s);
      const bs: Bucket[] = [isNew ? st.neu : st.old];
      if (isNew) {
        st.decisions += dec[s]; st.bigDecisions += big[s];
        if (big[s] > 0) st.handsEverBig++;
        const isBig = dec[s] > 0 && big[s] * 2 >= dec[s];
        bs.push(st.byStyle[isBig ? 'big' : 'fast']);
        if (mode === 'self') { bs.push(st.byPersona[persona[s]]); if (isBig) st.byPersona[persona[s]].bigHands++; }
      }
      if (r.type === 'win' && r.winner === s) {
        const m = st.items[isNew ? 'neu' : 'old'];
        for (const it of r.players![s].score.items) if (it.fan) { const key = it.k ?? it.why ?? it.label; m[key] = (m[key] ?? 0) + 1; }
      }
      for (const b of bs) {
        b.n++;
        b.net += r.money[s];
        for (const tr of r.transfers) if (tr.kind === 'diff') { if (tr.to === s) b.diffNet += tr.money; if (tr.from === s) b.diffNet -= tr.money; }
        if (r.type === 'win' && r.winner === s) { const sc = r.players![s].score; b.wins++; b.winPts += sc.points; b.fan += sc.fan; b.hu += sc.hu; if (r.how === 'zimo') b.zimo++; }
        if (r.type === 'win' && r.from === s && r.winner !== s) b.dealIn++;
      }
    }
  }
  return st;
}

function add(a: Stats, b: Stats) {
  const addB = (x: Bucket, y: Bucket) => { for (const k of Object.keys(x) as (keyof Bucket)[]) x[k] += y[k]; };
  a.hands += b.hands; a.draws += b.draws;
  addB(a.old, b.old); addB(a.neu, b.neu);
  addB(a.byStyle.fast, b.byStyle.fast); addB(a.byStyle.big, b.byStyle.big);
  for (const p of PERSONAS) addB(a.byPersona[p], b.byPersona[p]);
  a.decisions += b.decisions; a.bigDecisions += b.bigDecisions; a.handsEverBig += b.handsEverBig;
  for (const t of ['old', 'neu'] as const) for (const [k, v] of Object.entries(b.items[t])) a.items[t][k] = (a.items[t][k] ?? 0) + v;
  a.thinkMs += b.thinkMs; a.thinkN += b.thinkN; a.thinkMax = Math.max(a.thinkMax, b.thinkMax);
}

const fmt = (b: Bucket) => ({
  n: b.n,
  winRate: +(b.wins / b.n * 100).toFixed(2),
  netPerHand: +(b.net / b.n).toFixed(3),
  avgWinPts: b.wins ? +(b.winPts / b.wins).toFixed(1) : 0,
  dealInRate: +(b.dealIn / b.n * 100).toFixed(2),
  zimoShare: b.wins ? +(b.zimo / b.wins * 100).toFixed(1) : 0,
  avgFan: b.wins ? +(b.fan / b.wins).toFixed(2) : 0,
  avgHu: b.wins ? +(b.hu / b.wins).toFixed(1) : 0,
  /** 净输赢里来自未胡家之间互算的部分 */
  diffNetPerHand: +(b.diffNet / b.n).toFixed(3),
  /** 这一类里按「做大」打的手数占比（只对人设统计有意义） */
  bigShare: +(b.bigHands / b.n * 100).toFixed(1),
});

if (isMainThread) {
  const arg = (k: string, d: string) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
  const hands = Number(arg('hands', '20000'));
  const mode = arg('mode', 'self');
  const rulesKey = arg('rules', '16');
  const threads = Number(arg('threads', '6'));
  const out = arg('json', '');
  const set = arg('set', '');
  const t0 = Date.now();
  const per = Math.ceil(hands / threads);
  const jobs: Promise<Stats>[] = [];
  for (let w = 0; w < threads; w++) {
    const from = w * per, to = Math.min(hands, from + per);
    if (from >= to) continue;
    jobs.push(new Promise((res, rej) => {
      const wk = new Worker(new URL(import.meta.url), { workerData: { from, to, mode, rulesKey, set } });
      wk.once('message', res); wk.once('error', rej);
    }));
  }
  Promise.all(jobs).then((parts) => {
    const tot = empty();
    for (const p of parts) add(tot, p);
    const report = {
      mode, rules: rulesKey, set, hands: tot.hands, drawRate: +(tot.draws / tot.hands * 100).toFixed(2), seconds: Math.round((Date.now() - t0) / 1000),
      old: fmt(tot.old), neu: fmt(tot.neu),
      bigDecisionShare: +(tot.bigDecisions / tot.decisions * 100).toFixed(1),
      handsEverBigShare: +(tot.handsEverBig / tot.neu.n * 100).toFixed(1),
      byStyle: { fast: fmt(tot.byStyle.fast), big: fmt(tot.byStyle.big) },
      styleShare: { fast: +(tot.byStyle.fast.n / tot.neu.n * 100).toFixed(1), big: +(tot.byStyle.big.n / tot.neu.n * 100).toFixed(1) },
      byPersona: mode === 'self' ? Object.fromEntries(PERSONAS.map((p) => [p, fmt(tot.byPersona[p])])) : undefined,
      fanItemsPerWin: Object.fromEntries((['old', 'neu'] as const).map((t) => [t, Object.fromEntries(Object.entries(tot.items[t]).sort((x, y) => y[1] - x[1]).map(([k, v]) => [k, +(v / tot[t].wins).toFixed(3)]))])),
      thinkAvgMs: +(tot.thinkMs / tot.thinkN).toFixed(3), thinkMaxMs: +tot.thinkMax.toFixed(2),
    };
    console.log(JSON.stringify(report, null, 1));
    if (out) writeFileSync(out, JSON.stringify(report, null, 1));
  });
} else {
  const { from, to, mode, rulesKey, set } = workerData as { from: number; to: number; mode: string; rulesKey: string; set: string };
  parentPort!.postMessage(run(from, to, mode, rulesKey, set));
}
