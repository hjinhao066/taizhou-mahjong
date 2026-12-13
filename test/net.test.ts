// 老大 12-13：连得快、断了重连也快。断了先立刻重连；看着连着但 pong 不回（手机切网、后台回来）就重建；
// index.html 提前开的连接被 Conn 接手，已经收到的消息不丢
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class FakeWS {
  static all: FakeWS[] = [];
  readyState = 0; sent: string[] = []; url: string;
  onopen: any; onmessage: any; onclose: any;
  constructor(u: string) { this.url = u; FakeWS.all.push(this); }
  send(m: string) { this.sent.push(m); }
  close(code = 1000) { this.readyState = 3; this.onclose?.({ code }); }
  open() { this.readyState = 1; this.onopen?.(); }
  msg(d: string) { this.onmessage?.({ data: d }); }
}
beforeEach(() => {
  vi.useFakeTimers();
  FakeWS.all = [];
  (globalThis as any).window = globalThis;
  (globalThis as any).location = { protocol: 'https:', host: 'x.test' };
  (globalThis as any).WebSocket = FakeWS;
});
afterEach(() => { vi.useRealTimers(); delete (globalThis as any).__ews; });

const mk = async () => {
  const { Conn } = await import('../src/client/net');
  const msgs: any[] = []; const st: string[] = [];
  const c = new Conn('12345', () => ({ pid: 'p1', name: 'A' }), (m) => msgs.push(m), (s) => st.push(s));
  return { c, msgs, st };
};

describe('Conn 重连', () => {
  it('一直停在前台，握手卡住 8 秒自动重试，旧连接晚到无效', async () => {
    const { c, msgs } = await mk();
    const old = FakeWS.all[0];
    const late = old.onmessage;
    vi.advanceTimersByTime(7999);
    expect(FakeWS.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeWS.all).toHaveLength(2);
    expect(old.readyState).toBe(3);
    const next = FakeWS.all[1];
    expect(next.url).toBe(old.url);
    next.open();
    late({ data: '{"t":"state","code":"99999"}' });
    next.msg('{"t":"state","code":"12345"}');
    vi.advanceTimersByTime(8000);
    expect(msgs).toEqual([{ t: 'state', code: '12345' }]);
    expect(FakeWS.all).toHaveLength(2);
    c.close();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('握手卡住时主动退房，不再开连接', async () => {
    const { c } = await mk();
    vi.advanceTimersByTime(6000);
    c.close();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(16000);
    expect(FakeWS.all).toHaveLength(1);
  });
  it('断了立刻重连一次，再退避', async () => {
    const { st } = await mk();
    FakeWS.all[0].open();
    FakeWS.all[0].close(1006);
    expect(FakeWS.all.length).toBe(1);
    vi.advanceTimersByTime(0);
    expect(FakeWS.all.length).toBe(2); // 0ms 就重连
    FakeWS.all[1].close(1006);
    vi.advanceTimersByTime(499);
    expect(FakeWS.all.length).toBe(2);
    vi.advanceTimersByTime(1);
    expect(FakeWS.all.length).toBe(3); // 第二次 0.5s
    expect(st.at(-1)).toBe('connecting');
  });
  it('pong 8 秒不回就另开一条；新的连上才关旧的（复审 23-1）；回了就不动', async () => {
    await mk();
    const w = FakeWS.all[0]; w.open();
    vi.advanceTimersByTime(25_000);
    expect(w.sent).toContain('ping');
    w.msg('pong');
    vi.advanceTimersByTime(9_000);
    expect(FakeWS.all.length).toBe(1);
    vi.advanceTimersByTime(16_000); // 下一次 ping
    vi.advanceTimersByTime(8_000); // 不回
    expect(FakeWS.all.length).toBe(2);
    expect(w.readyState).toBe(1); // 旧的还开着：慢网误判时服务器不会以为人走了
    FakeWS.all[1].open();
    expect(w.readyState).toBe(3); // 新的连上了才关
  });
  it('旧连接晚到的关闭不影响新连接的心跳（复审 23-2）', async () => {
    const { c } = await mk();
    const old = FakeWS.all[0]; old.open();
    old.readyState = 2; // 服务器在关，还没关完
    (c as any).ws = null; c.kick();
    const nw = FakeWS.all[1]; nw.open();
    old.onclose?.({ code: 1006 }); // 旧的现在才关完（kick 前已解绑也行）
    vi.advanceTimersByTime(25_000);
    expect(nw.sent).toContain('ping');
  });
  it('连上马上又断（服务器重启、过载）：不会 0ms 一直狂连（复审 23-3）', async () => {
    await mk();
    for (let i = 0; i < 3; i++) { const w = FakeWS.all.at(-1)!; w.open(); w.close(1006); vi.advanceTimersByTime(8000); }
    const n = FakeWS.all.length;
    const w = FakeWS.all.at(-1)!; w.open(); w.close(1006); // 第 4 次连上即断
    vi.advanceTimersByTime(100);
    expect(FakeWS.all.length).toBe(n); // 已经在退避，不是 0ms 重连
    vi.advanceTimersByTime(8000);
    expect(FakeWS.all.length).toBe(n + 1);
  });
  it('切回前台 kick：看着连着就问一声，4 秒不回另开一条；卡在连接中 8 秒以上也重来', async () => {
    const { c } = await mk();
    FakeWS.all[0].open();
    c.kick();
    expect(FakeWS.all[0].sent).toEqual(['ping']);
    vi.advanceTimersByTime(4_000);
    expect(FakeWS.all.length).toBe(2);
    c.kick(); // 新的还在连：不动
    expect(FakeWS.all.length).toBe(2);
    vi.advanceTimersByTime(8_001);
    c.kick();
    expect(FakeWS.all.length).toBe(3);
  });
  it('接手邀请页还在握手的连接，8 秒从首次握手算起', async () => {
    const pre = new FakeWS('wss://x.test/ws?room=12345&pid=p1&name=A');
    (globalThis as any).__ews = { url: pre.url, ws: pre, q: [], t: Date.now() };
    vi.advanceTimersByTime(7000);
    const { c } = await mk();
    vi.advanceTimersByTime(999);
    expect(FakeWS.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeWS.all).toHaveLength(2);
    expect(pre.readyState).toBe(3);
    c.close();
  });
  it('接手 index.html 提前开的连接，补发它已经收到的消息', async () => {
    const pre = new FakeWS('wss://x.test/ws?room=12345&pid=p1&name=A');
    pre.readyState = 1;
    (globalThis as any).__ews = { url: pre.url, ws: pre, q: [{ data: JSON.stringify({ t: 'state', code: '12345', me: 0 }) }], t: Date.now() };
    const { Conn } = await import('../src/client/net');
    const msgs: any[] = []; const st: string[] = []; const assigned: boolean[] = [];
    let conn: unknown; // 跟 main.ts 一样：S.conn = new Conn(...)，补发的消息处理时 S.conn 必须已经赋好
    conn = new Conn('12345', () => ({ pid: 'p1', name: 'A' }), (m) => { msgs.push(m); assigned.push(conn !== undefined); }, (x) => st.push(x));
    await Promise.resolve();
    expect(assigned).toEqual([true]);
    expect(FakeWS.all.length).toBe(1); // 没再开新的
    expect(msgs[0]).toMatchObject({ t: 'state', me: 0 });
    expect(st.at(-1)).toBe('open');
    expect((globalThis as any).__ews).toBeUndefined();
  });
  it('提前开的连接地址不一样就不用，关掉另开', async () => {
    const pre = new FakeWS('wss://x.test/ws?room=99999&pid=p1&name=A'); pre.readyState = 1;
    (globalThis as any).__ews = { url: pre.url, ws: pre, q: [], t: Date.now() };
    await mk();
    expect(FakeWS.all.length).toBe(2);
    expect(pre.readyState).toBe(3);
  });
});
