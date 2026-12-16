import { confirmWin } from './helpers';
// 服务器端 bug 猎杀：每个用例在当前代码上应当失败（证明 bug 存在）
import { describe, expect, it, vi } from 'vitest';
import { Room, type RoomData, type RoomIO } from '../src/server/room';
import { mulberry32 } from '../src/engine/tiles';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class { ctx: any; env: any; constructor(ctx: any, env: any) { this.ctx = ctx; this.env = env; } },
}));
(globalThis as any).WebSocketRequestResponsePair = class { constructor(public a: string, public b: string) {} };
import { Shard } from '../src/server/worker';

function fakeIO(seed = 1) {
  let now = 0;
  let timers: { at: number; cb: () => void; id: number }[] = [];
  let id = 0;
  const sent: Record<string, any[]> = {};
  let saved: RoomData | null = null;
  const watchers = { n: 0 };
  const io: RoomIO = {
    send: (pid, msg) => { (sent[pid] ??= []).push(JSON.parse(msg)); },
    sendWatchers: (msg) => { (sent['@watch'] ??= []).push(JSON.parse(msg)); },
    watchers: () => watchers.n,
    setTimer: (ms, cb) => { const t = { at: now + ms, cb, id: ++id }; timers.push(t); return t.id; },
    clearTimer: (h) => { timers = timers.filter((t) => t.id !== h); },
    persist: (d) => { saved = JSON.parse(JSON.stringify(d)); },
    now: () => now,
    rnd: mulberry32(seed),
  };
  const run = (ms: number) => {
    const end = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const t = timers[0];
      if (!t || t.at > end) break;
      timers.shift();
      now = t.at;
      t.cb();
    }
    now = end;
  };
  return { io, run, sent, watchers, saved: () => saved! };
}

class FakeWS {
  tags: string[] = []; att: any = null; sent: string[] = []; closed = false;
  serializeAttachment(a: any) { this.att = structuredClone(a); }
  deserializeAttachment() { return this.att; }
  send(m: string) { this.sent.push(m); }
  close() { this.closed = true; }
}
function fakeCtx() {
  const store = new Map<string, any>();
  const sockets: FakeWS[] = [];
  return {
    store, sockets,
    storage: {
      get: async (k: string) => (store.has(k) ? structuredClone(store.get(k)) : undefined),
      put: async (k: string, v: any) => { store.set(k, structuredClone(v)); },
    },
    getWebSockets: (tag?: string) => sockets.filter((w) => !w.closed && (tag === undefined || w.tags.includes(tag))),
    acceptWebSocket: (ws: FakeWS, tags: string[]) => { ws.tags = tags; sockets.push(ws); },
    setWebSocketAutoResponse: () => {},
  };
}

/** 一个真人 + 3 电脑，开局后轮到真人（庄家 0）——一手打到一半 */
function midHand(code: string) {
  const f = fakeIO(4);
  const r = Room.create(code, f.io);
  r.connect('p1aaaaaaaaaaaaaaaa', '老大');
  r.handle('p1aaaaaaaaaaaaaaaa', { t: 'start' });
  f.run(60_000); // 打几手
  return { f, r };
}

it('客户端请求关闭时服务端回应关闭帧，浏览器才能触发重连', async () => {
  const shard = new Shard(fakeCtx() as any, {} as any);
  const socket = new FakeWS();
  await shard.webSocketClose(socket as any);
  expect(socket.closed).toBe(true);
});

describe('worker：暂停点在观战路径上丢失', () => {
  it('全员掉线暂停的局，被观战者看一眼再走，DO 重启后整手作废重发', async () => {
    const code = '43210';
    const { r } = midHand(code);
    r.disconnect('p1aaaaaaaaaaaaaaaa');
    const d: RoomData = JSON.parse(JSON.stringify(r.d));
    d.pauseSeq = d.game!.seq; // 和 onGone 存的一样
    const seq = d.game!.seq, hand = JSON.stringify(d.game!.p[0].hand);
    expect(d.game!.phase).not.toBe('over');

    const ctx = fakeCtx();
    ctx.store.set('r:' + code, d);
    const shard: any = new Shard(ctx as any, {} as any);
    // 观战连进来（同 fetch 的 watch 分支）
    const room = await shard.getRoom(code);
    const w = new FakeWS();
    ctx.acceptWebSocket(w, ['w:' + code]);
    w.serializeAttachment({ room: code, pid: '', watch: true });
    room.watchersChanged();
    // 观战走了
    w.closed = true;
    await shard.webSocketClose(w);
    // DO 被回收后重新载入：应当还是同一手
    const shard2: any = new Shard(ctx as any, {} as any);
    const r2 = await shard2.getRoom(code);
    expect(r2.d.game.seq).toBe(seq);
    expect(JSON.stringify(r2.d.game.p[0].hand)).toBe(hand);
  });

  it('最后一个玩家先走、观战后走：没存暂停点，重启后整手作废', async () => {
    const code = '43211';
    const { r } = midHand(code);
    const d: RoomData = JSON.parse(JSON.stringify(r.d));
    const ctx = fakeCtx();
    // idleFrom 是假时钟的时刻，Shard 用真时钟，留着会被当成「干等了几十年」直接作废（老大 12-12 的单人局作废规则）
    ctx.store.set('r:' + code, { ...d, pauseSeq: d.game!.seq, idleFrom: undefined });
    const shard: any = new Shard(ctx as any, {} as any);
    const room = await shard.getRoom(code);
    const p = new FakeWS();
    ctx.acceptWebSocket(p, [code]);
    p.serializeAttachment({ room: code, pid: 'p1aaaaaaaaaaaaaaaa' });
    room.connect('p1aaaaaaaaaaaaaaaa', '');
    const w = new FakeWS();
    ctx.acceptWebSocket(w, ['w:' + code]);
    w.serializeAttachment({ room: code, pid: '', watch: true });
    // 用真实计时器的 schedule 会挂 setTimeout；玩家马上走
    p.closed = true;
    await shard.webSocketClose(p);
    const seq = room.d.game.seq, hand = JSON.stringify(room.d.game.p[0].hand);
    w.closed = true;
    await shard.webSocketClose(w);
    const shard2: any = new Shard(ctx as any, {} as any);
    const r2 = await shard2.getRoom(code);
    expect(r2.d.game.seq).toBe(seq);
    expect(JSON.stringify(r2.d.game.p[0].hand)).toBe(hand);
  });
});

describe('room：掉线不落盘，休眠重载后当成还在线', () => {
  it('结算页一人关掉页面，DO 休眠后另一人点下一局永远开不了', () => {
    const f = fakeIO(8);
    const r = Room.create('51234', f.io);
    r.connect('A', 'A'); r.connect('B', 'B');
    r.handle('A', { t: 'start' });
    f.run(4 * 3600 * 1000);
    expect(r.d.stage).toBe('result');
    r.disconnect('B'); // B 关页面
    // 结算页没有定时器，DO 休眠；A 点「下一局」把它叫醒，从存档重建
    const f2 = fakeIO(9);
    const r2 = new Room(f2.io, f.saved());
    expect(r2.handle('A', { t: 'next' })).toBeNull();
    expect(r2.d.stage).toBe('playing');
  });
});

describe('room：改速度把所有倒计时重置', () => {
  it('大模型正在想时房主改速度，立刻被判超时兜底', async () => {
    const f = fakeIO(31);
    const r = Room.create('61234', f.io);
    r.connect('p1', '老大');
    f.io.checkPasscode = () => true;
    f.io.models = () => [{ id: 'rule', label: '规则', paid: false, ready: true }, { id: 'm', label: 'M', paid: true, ready: true }];
    let calls = 0;
    f.io.think = () => { calls++; return new Promise(() => {}); };
    r.handle('p1', { t: 'unlock', code: 'x' });
    r.handle('p1', { t: 'start' });
    r.handle('p1', { t: 'auto' }); // 单人局不再自动托管：挂着打要自己点托管（老大 12-12）
    for (const s of [1, 2, 3]) r.d.seats[s]!.ai = { model: 'm', persona: '冷面高手' };
    for (let i = 0; i < 2000 && calls === 0; i++) f.run(100);
    expect(calls).toBe(1);
    const fb = () => r.d.usage!.reduce((a, u) => a + (u?.fallbacks ?? 0), 0);
    const before = fb();
    r.handle('p1', { t: 'pace', v: 'fast' });
    f.run(1000); // 远小于 aiHardMs（9 秒）
    expect(fb()).toBe(before);
  });

  it('房主每 30 秒切一次速度，自己的出牌倒计时永远不到（拖死全桌）', () => {
    const f = fakeIO(4);
    const r = Room.create('61235', f.io);
    // 老大 12-12 起单人局不自动托管，这条改成两个真人（拖死的是另一个真人）
    r.connect('host', 'H'); r.connect('g', 'G');
    r.handle('host', { t: 'start' });
    expect(r.d.game!.turn).toBe(0);
    expect(r.d.game!.phase).toBe('play');
    f.run(30_000);
    r.handle('host', { t: 'pace', v: 'fast' });
    f.run(30_000);
    r.handle('host', { t: 'pace', v: 'slow' });
    f.run(30_000);
    // 90 秒没出牌，35 秒限时早该托管
    expect(r.d.seats[0]!.auto).toBe(true);
  });
});

describe('room：结算页踢电脑', () => {
  it('结算页房主踢掉一个电脑：下一局永远开不了，那家的分也没了', () => {
    const f = fakeIO(11);
    const r = Room.create('71234', f.io);
    r.connect('p1', 'x');
    r.handle('p1', { t: 'start' });
    r.handle('p1', { t: 'auto' }); // 单人局不再自动托管：挂着打要自己点托管（老大 12-12）
    for (let i = 0; i < 4 * 3600 && r.d.stage === 'playing'; i++) { f.run(1000); confirmWin(r, 'p1'); }
    expect(r.d.stage).toBe('result');
    r.handle('p1', { t: 'removeBot', seat: 1 });
    r.handle('p1', { t: 'next' });
    expect(r.d.stage).toBe('playing');
  });
});

describe('room：房主掉线', () => {
  it('大厅里房主关掉页面（没点离开），其他在线的人永远开不了局', () => {
    const f = fakeIO(2);
    const r = Room.create('81234', f.io);
    r.connect('A', 'A'); r.connect('B', 'B');
    r.disconnect('A');
    expect(r.handle('B', { t: 'start' })).toBeNull();
  });
  it('大厅里客人先走、房主再走，客人回来能开局（复审 #2）', () => {
    const f = fakeIO(2);
    const r = Room.create('81235', f.io);
    r.connect('A', 'A'); r.connect('B', 'B');
    r.disconnect('B'); r.disconnect('A');
    r.connect('B', '');
    expect(r.handle('B', { t: 'start' })).toBeNull();
  });
});

describe('room：复审补漏', () => {
  it('局中最后一个真人掉线（观战还连着）：马上存暂停点，DO 睡醒接着打（复审 #3）', () => {
    const f = fakeIO(6);
    const r = Room.create('81236', f.io);
    r.connect('A', 'A');
    r.handle('A', { t: 'start' });
    f.run(3000);
    r.disconnect('A');
    const seq = r.d.game!.seq;
    const r2 = new Room(fakeIO(7).io, f.saved());
    expect(r2.d.game?.seq).toBe(seq);
  });
  it('托管中重连（比如开新标签页）不会偷偷取消托管', () => {
    const f = fakeIO(4);
    const r = Room.create('81237', f.io);
    r.connect('A', 'A'); r.connect('B', 'B');
    r.handle('A', { t: 'start' });
    f.run(36_000);
    expect(r.d.seats[0]!.auto).toBe(true);
    r.connect('A', '');
    expect(r.d.seats[0]!.auto).toBe(true);
  });
});

describe('room：重连给满时间可被刷', () => {
  it('轮到自己时每 30 秒开个新标签页（同 pid 重连），倒计时永远到不了', () => {
    const f = fakeIO(4);
    const r = Room.create('91234', f.io);
    r.connect('A', 'A'); r.connect('B', 'B');
    r.handle('A', { t: 'start' });
    expect(r.d.game!.turn).toBe(0);
    expect(r.d.game!.phase).toBe('play');
    for (let i = 0; i < 3; i++) { f.run(30_000); r.connect('A', ''); }
    // 90 秒没出牌，没掉过线，35 秒限时早该托管
    expect(r.d.seats[0]!.auto).toBe(true);
  });
});
