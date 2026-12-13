// 第二轮 dir1 S-01：Budget.reserve 用 await 之前拿到的余额快照，同一实例并发时会互相覆盖。
// 真 DO 里输入闸挡住了这种交错（见 ROUND2.md），本地直接实例能复现；顺手修掉，测试留着防回退
import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class { ctx: any; env: any; constructor(ctx: any, env: any) { this.ctx = ctx; this.env = env; } },
}));
import { Budget } from '../src/server/worker';

function setup(start: number) {
  const store = new Map<string, any>();
  const ctx: any = { storage: { get: async (k: string) => store.get(k), put: async (k: string, v: any) => { store.set(k, v); } } };
  const budget = new Budget(ctx, { DAILY_USD_CAP: '2' } as any);
  return { budget, init: () => budget.add(start) };
}

describe('dir1 S-01 预算并发', () => {
  it('只够一次预留时，两个并发预留只放行一个', async () => {
    const { budget, init } = setup(1.9);
    await init();
    const r = await Promise.all([budget.reserve(0.08), budget.reserve(0.08)]);
    expect(r.filter(Boolean)).toHaveLength(1);
    expect((await budget.status()).usd).toBeCloseTo(1.98, 6);
  });
  it('结算退钱和新预留并发：两笔都记上', async () => {
    const { budget, init } = setup(0.5);
    await init();
    await Promise.all([budget.settle(0.08, 0.01), budget.reserve(0.05)]);
    expect((await budget.status()).usd).toBeCloseTo(0.48, 6);
  });
  it('冷启动（内存里没有账）时并发预留也只放行一个', async () => {
    const { budget, init } = setup(1.9);
    await init();
    (budget as any).mem = { day: '', usd: -1 };
    const r = await Promise.all([budget.reserve(0.08), budget.reserve(0.08), budget.reserve(0.08)]);
    expect(r.filter(Boolean)).toHaveLength(1);
  });
});
