// 第一轮挖虫：花钱相关（预算闸、计费）。大模型调用全部 mock，不花真钱
import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class { ctx: any; env: any; constructor(ctx: any, env: any) { this.ctx = ctx; this.env = env; } },
}));
(globalThis as any).WebSocketRequestResponsePair = class { constructor(public a: string, public b: string) {} };
const calls = { n: 0, mode: 'ok' as 'ok' | 'timeout' | 'refusal' | 'http' | 'overload' };
vi.mock('../src/server/ai/providers', () => ({
  hasKey: () => true,
  callModel: async () => {
    calls.n++;
    await new Promise((r) => setTimeout(r, 5));
    if (calls.mode === 'timeout') throw new Error('Request timed out.');
    if (calls.mode === 'http') throw new Error('http 500');
    if (calls.mode === 'overload') throw Object.assign(new Error('529 {"type":"error","error":{"type":"overloaded_error"}}'), { status: 529 });
    if (calls.mode === 'refusal') throw Object.assign(new Error('refusal'), { cost: 0.013 });
    return { text: '{"a":0,"why":"x","why_en":"x","say":-1}', inTok: 3000, outTok: 300, cost: 0.02, ms: 5 };
  },
}));
import { Budget, Shard } from '../src/server/worker';

function setup(start: number) {
  const store = new Map<string, any>();
  const ctx: any = {
    storage: { get: async (k: string) => store.get(k), put: async (k: string, v: any) => { store.set(k, v); } },
    setWebSocketAutoResponse() {}, getWebSockets: () => [],
  };
  const budget = new Budget(ctx, { DAILY_USD_CAP: '2' } as any);
  const env: any = { BUDGET: { idFromName: () => 'g', get: () => budget }, ANTHROPIC_API_KEY: 'k', DAILY_USD_CAP: '2' };
  const shard: any = new Shard({ setWebSocketAutoResponse() {}, getWebSockets: () => [], storage: {} } as any, env);
  const req = { model: 'opus', persona: '稳健老手', user: '局面'.repeat(400), n: 2 };
  return { budget, shard, req, init: () => budget.add(start) };
}

describe('dir2b F5 预算闸并发', () => {
  it('额度只剩 1 分钱时，并发 50 个 Opus 调用不能把当天花费推过 $2 上限', async () => {
    calls.n = 0; calls.mode = 'ok';
    const { budget, shard, req, init } = setup(1.99);
    await init();
    await Promise.all(Array.from({ length: 50 }, () => shard.think(req)));
    expect((await budget.status()).usd).toBeLessThanOrEqual(2);
  });
  it('额度充足时照常放行，按实际花费记账', async () => {
    calls.n = 0; calls.mode = 'ok';
    const { budget, shard, req, init } = setup(0.5);
    await init();
    const res = await shard.think(req);
    expect(res.reply).not.toBeNull();
    expect((await budget.status()).usd).toBeCloseTo(0.52, 4);
  });
});

describe('dir2b F6 失败调用的花费', () => {
  it('超时：按预留的最坏花费记账（供应商可能已经在计费）', async () => {
    calls.mode = 'timeout';
    const { budget, shard, req, init } = setup(0.5);
    await init();
    const res = await shard.think(req);
    expect(res.error).toBe('aiTimeout');
    expect((await budget.status()).usd).toBeGreaterThan(0.5);
    expect(res.usage.cost).toBeGreaterThan(0);
  });
  it('拒答：响应里带了用量，按实际花费记账', async () => {
    calls.mode = 'refusal';
    const { budget, shard, req, init } = setup(0.5);
    await init();
    const res = await shard.think(req);
    expect((await budget.status()).usd).toBeCloseTo(0.513, 4);
    expect(res.usage.cost).toBeCloseTo(0.013, 4);
  });
});

describe('dir2 S04 分片的预算缓存', () => {
  it('当天累计到上限以后，下一次调用就降级（不能再用 15 秒前的「没超」缓存）', async () => {
    calls.mode = 'ok';
    const { budget, shard, req, init } = setup(1.5);
    await init();
    expect((await shard.think(req)).error).toBeUndefined();
    await budget.add(0.5);
    calls.n = 0;
    const res = await shard.think(req);
    expect(res.error).toBe('aiBudget');
    expect(calls.n).toBe(0);
  });
});

describe('复核发现：Anthropic 接口直接回错误码', () => {
  it('SDK 报 529 过载（错误带 status）：没开始生成，记 0，不按最坏花费记', async () => {
    calls.mode = 'overload';
    const { budget, shard, req, init } = setup(0.5);
    await init();
    const res = await shard.think(req);
    expect(res.error).toBe('aiError');
    expect((await budget.status()).usd).toBeCloseTo(0.5, 6);
  });
});

import { resolveModel, worstCost } from '../src/server/ai/catalog';
describe('复核发现：or: 任意模型的预留', () => {
  it('占位单价不能让预留比目录里最贵的模型还低', () => {
    expect(worstCost(resolveModel('or:vendor/huge-model')!, 8000)).toBeGreaterThan(worstCost(resolveModel('opus')!, 8000));
  });
});
