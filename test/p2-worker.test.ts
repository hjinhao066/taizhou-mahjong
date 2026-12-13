// 第一轮挖虫留下的 P2：分片统计
import { describe, expect, it, vi } from 'vitest';
vi.mock('cloudflare:workers', () => ({
  DurableObject: class { ctx: any; env: any; constructor(ctx: any, env: any) { this.ctx = ctx; this.env = env; } },
}));
(globalThis as any).WebSocketRequestResponsePair = class { constructor(public a: string, public b: string) {} };
import { Shard } from '../src/server/worker';

class FakeWS { tags: string[] = []; closed = false; att: any = null; serializeAttachment(a: any) { this.att = a; } deserializeAttachment() { return this.att; } send() {} close() { this.closed = true; } }

describe('dir2 S09 DO 醒来后的房间统计', () => {
  it('还有连接、但房间还没载入内存：也算在线房间', async () => {
    const sockets: FakeWS[] = [];
    const ctx: any = {
      storage: { get: async () => undefined, put: async () => {} },
      getWebSockets: (tag?: string) => sockets.filter((w) => !w.closed && (tag === undefined || w.tags.includes(tag))),
      setWebSocketAutoResponse: () => {},
    };
    const a = new FakeWS(); a.tags = ['61234']; a.att = { room: '61234', pid: 'p1aaaaaaaaaaaaaaaa' }; sockets.push(a);
    const w = new FakeWS(); w.tags = ['w:55555']; w.att = { room: '55555', pid: '', watch: true }; sockets.push(w);
    const st = await new Shard(ctx, {} as any).stats();
    expect(st.sockets).toBe(2);
    expect(st.watchers).toBe(1);
    expect(st.rooms).toBe(2);
  });
});

describe('dir4 P2-11 一次广播', () => {
  it('四个玩家 + 一个观众：玩家连接只取一次（观众连接数人数、发送各一次），每个连接只反序列化一次', async () => {
    const { Room } = await import('../src/server/room');
    const sockets: FakeWS[] = [];
    let gets = 0, des = 0, sent = 0;
    const ctx: any = {
      storage: { get: async () => undefined, put: async () => {} },
      getWebSockets: (tag?: string) => { gets++; return sockets.filter((w) => !w.closed && (tag === undefined || w.tags.includes(tag))); },
      setWebSocketAutoResponse: () => {},
    };
    for (let i = 0; i < 4; i++) {
      const s = new FakeWS(); s.tags = ['61234']; s.att = { room: '61234', pid: 'p' + i };
      s.deserializeAttachment = () => { des++; return s.att; }; s.send = () => { sent++; };
      sockets.push(s);
    }
    const w = new FakeWS(); w.tags = ['w:61234']; w.att = { room: '61234', pid: '', watch: true }; w.send = () => { sent++; }; sockets.push(w);
    const shard = new Shard(ctx, {} as any);
    const r = Room.create('61234', (shard as any).io('61234'));
    for (let i = 0; i < 4; i++) r.connect('p' + i, 'P' + i);
    r.handle('p0', { t: 'start' });
    gets = 0; des = 0; sent = 0;
    r.broadcast();
    console.log(`P2-11 一次广播：getWebSockets ${gets}，反序列化 ${des}，发出 ${sent}`);
    expect(sent).toBe(5);
    expect(des).toBeLessThanOrEqual(4); // 修前 16
    expect(gets).toBeLessThanOrEqual(3); // 修前 11
  });
});

describe('第一轮复审小问题：预算跨 UTC 零点结算', () => {
  it('前一天预留、第二天结算：差额退回前一天，不记到第二天', async () => {
    const { Budget } = await import('../src/server/worker');
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-12T23:59:58Z'));
      const store = new Map<string, number>();
      const ctx: any = { storage: { get: async (k: string) => store.get(k), put: async (k: string, v: number) => { store.set(k, v); } } };
      const b = new Budget(ctx, { DAILY_USD_CAP: '2' } as any);
      const tk = await b.reserve(0.5);
      expect(tk).toBeTruthy();
      vi.setSystemTime(new Date('2026-12-13T00:00:03Z'));
      await b.settle(0.5, 0.1, tk as any);
      expect(store.get('d:2026-12-12')).toBeCloseTo(0.1);
      expect(store.get('d:2026-12-13') ?? 0).toBe(0);
    } finally { vi.useRealTimers(); }
  });
});
