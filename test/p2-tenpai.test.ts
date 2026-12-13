// dir4 P2-06：听牌缓存按全局 seq 失效，别人出牌、自己手牌没变也重算；改成按座位、按手牌缓存
import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
const calls = { n: 0 };
vi.mock('../src/engine/hu', async (orig) => {
  const m: any = await orig();
  return { ...m, canHuCounts: (...a: any[]) => { calls.n++; return m.canHuCounts(...a); } };
});
const { playHumans } = await import('./helpers');
const { DEFAULT_RULES } = await import('../src/engine/config');

it('dir4 P2-06 21 局固定回放：判胡次数降到原来的 1/5 以下，每一步的听牌结果和修前一模一样', () => {
  calls.n = 0;
  const h = createHash('sha256');
  // 回放是按「得可以打」录的；RULES 1（12-12）改成得默认不能打，这里打开旧规则保证每一步和录的时候一样
  (DEFAULT_RULES as any).canDiscardWild = true;
  let acts = 0;
  try { acts = playHumans(21, 1, undefined, (r) => { h.update(JSON.stringify((r.view(0) as any).game?.tenpai ?? null)); }).acts; } finally { (DEFAULT_RULES as any).canDiscardWild = false; }
  const digest = h.digest('hex').slice(0, 16);
  console.log(`P2-06 21 局：动作 ${acts}，判胡 ${calls.n}，听牌摘要 ${digest}`);
  expect(digest).toBe(TENPAI_DIGEST);
  expect(calls.n).toBeLessThan(162695 / 5); // 修前 162695（含每步 view 一次）
});
const TENPAI_DIGEST = 'af7723e5a432f225'; // 修前代码跑出来的
