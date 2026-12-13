// 量模型一步的耗时和 token：随机打到一个出牌点，同一段提示词调 N 次。密钥从环境变量读（ANTHROPIC_API_KEY、OPENROUTER_API_KEY），不落盘、不打印。
// ANTHROPIC_API_KEY=… OPENROUTER_API_KEY=… npx tsx scripts/ai-probe.ts haiku opus or-ds-flash --n 4
import { decide } from '../src/engine/ai';
import { act, newGame, type Game } from '../src/engine/game';
import { cryptoRandom } from '../src/engine/tiles';
import { resolveModel } from '../src/server/ai/catalog';
import { choicesFor, describe, parseReply } from '../src/server/ai/prompt';
import { PERSONA_PROMPTS, SYSTEM_PROMPT } from '../src/server/ai/prompts.gen';
import { callModel } from '../src/server/ai/providers';

const argv = process.argv.slice(2);
const n = Number(argv[argv.indexOf('--n') + 1] || 4);
const models = argv.filter((x, i) => !x.startsWith('--') && argv[i - 1] !== '--n');

function midGame(): { g: Game; seat: number } {
  for (;;) {
    const g = newGame(0, cryptoRandom);
    for (let step = 0; step < 40 && g.phase !== 'over'; step++) {
      const s = g.phase === 'play' ? g.turn : g.claims.findIndex((c, i) => c && !g.responses[i]);
      if (s < 0) break;
      const a = decide(g, s); if (!a) break; act(g, s, a);
    }
    if (g.phase === 'play') return { g, seat: g.turn };
  }
}

const { g, seat } = midGame();
const choices = choicesFor(g, seat);
const user = describe(g, seat, choices);
const system = SYSTEM_PROMPT + '\n\n## 你的性格\n' + PERSONA_PROMPTS['稳健老手'];
const keys = { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY, OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY };
for (const id of models) {
  const m = resolveModel(id)!;
  const rows: { ms: number; inTok: number; outTok: number; cost: number; ok: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    try {
      const r = await callModel(m, keys, system, user, 60_000);
      rows.push({ ms: r.ms, inTok: r.inTok, outTok: r.outTok, cost: r.cost, ok: !!parseReply(r.text, choices.length) });
    } catch (e) {
      console.log(id, 'error', String((e as Error).message).slice(0, 80));
    }
  }
  const avg = (k: 'ms' | 'inTok' | 'outTok' | 'cost') => rows.reduce((a, r) => a + r[k], 0) / Math.max(1, rows.length);
  console.log(JSON.stringify({ model: id, calls: rows.length, valid: rows.filter((r) => r.ok).length, avgMs: Math.round(avg('ms')), maxMs: Math.max(...rows.map((r) => r.ms)), avgIn: Math.round(avg('inTok')), avgOut: Math.round(avg('outTok')), avgCost: +avg('cost').toFixed(6), choices: choices.length }));
}
