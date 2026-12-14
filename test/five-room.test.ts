// 好友五局小赛：真实 Room + fakeIO，确定性随机数
import { describe, expect, it, vi } from 'vitest';
import { Room } from '../src/server/room';
import { DEFAULT_TIMING } from '../src/engine/config';
import { fakeIO } from './helpers';
import { sanitize } from '../src/server/worker';

vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));

const VOID = DEFAULT_TIMING.voidMs;
const pid = (n: string) => 'pid-' + n;
const NAMES = ['A', 'B', 'C', 'D'];

function table(names = NAMES, seed = 1, five = true) {
  const f = fakeIO(seed);
  let saved = '';
  f.io.persist = (d) => { saved = JSON.stringify(d); };
  const r = Room.create('61234', f.io);
  names.forEach((n) => r.connect(pid(n), n));
  if (five) expect(r.handle(pid(names[0]), { t: 'five', v: true })).toBeNull();
  return { f, r, saved: () => saved, hands: {} as Record<string, (number | null)[]>, gids: [] as string[], n: 0 };
}
type T = ReturnType<typeof table>;

/** 在座的在线真人能胡就胡、别人打的一律过、摸什么打什么，打到本局结算 */
function playHand(t: T, f = t.f, r = t.r) {
  for (let step = 0; step < 30000 && r.d.stage === 'playing'; step++) {
    let moved = false;
    r.d.seats.forEach((x, s) => {
      if (!x || x.bot || !x.online || r.d.stage !== 'playing') return;
      const L = (r.view(s) as any).game?.legal;
      if (!L) return;
      let a: any = null;
      if (L.hu) a = { type: 'hu' };
      else if (L.claim && !L.responded) a = L.claim.hu ? { type: 'hu' } : { type: 'pass' };
      else if (L.discard.length) a = { type: 'discard', tile: L.discard.at(-1) };
      if (a && r.handle(x.pid, { t: 'act', a }) === null) moved = true;
    });
    f.run(moved ? 1 : 200);
  }
  expect(r.d.stage).toBe('result');
  // 记下这局每个人实际拿到的钱（按名字，换座以后也认人）
  const money = r.d.game!.result!.money;
  t.n++;
  r.d.seats.forEach((x, s) => {
    const a = (t.hands[x!.name] ??= []);
    while (a.length < t.n - 1) a.push(null);
    a.push(money[s]);
  });
  for (const a of Object.values(t.hands)) while (a.length < t.n) a.push(null); // 这局没坐着的人是 null
  t.gids.push(r.d.gid!);
  return money;
}
/** 在线真人都点下一局：不传参数 = 带当前 gid；明确传 undefined = 旧版不带 gid 的消息；传字符串 = 指定 gid */
const nextAll = (r: Room, ...a: [] | [string | undefined]) => {
  const gid = a.length ? a[0] : r.d.gid;
  for (const x of r.d.seats) if (x && !x.bot && x.online) r.handle(x.pid, { t: 'next', gid });
};
/** 确认牌局真的在干等真人（电脑先走完几步才轮到），返回开始干等的时刻 */
function waitIdle(f: ReturnType<typeof fakeIO>, r: Room) {
  for (let i = 0; i < 400 && r.d.idleFrom === undefined; i++) f.run(200);
  expect(r.d.stage).toBe('playing');
  expect(r.d.idleFrom).toBeDefined();
  return r.d.idleFrom!;
}
const five = (r: Room, me = 0): any => (r.view(me) as any).five;
const pad = (a: (number | null)[], n: number) => Array.from({ length: n }, (_, i) => a[i] ?? null);
const sum = (a: (number | null)[]) => a.reduce<number>((s, x) => s + (x ?? 0), 0);

describe('五局赛主流程', () => {
  it('五局：逐局累计，第五局 done，rows 降序、并列同名次、无身份字段', () => {
    const t = table();
    const { r } = t;
    expect(five(r, 1)).toEqual({ count: 0, done: false, rows: [] }); // 非房主大厅也看得见
    r.handle(pid('A'), { t: 'start' });
    for (let i = 1; i <= 5; i++) {
      playHand(t);
      const v = five(r, 0);
      expect(v.count).toBe(i);
      expect(v.done).toBe(i === 5);
      expect(v.rows).toHaveLength(4);
      for (const row of v.rows) {
        expect(Object.keys(row).sort()).toEqual(['best', 'bot', 'comeback', 'mine', 'name', 'net', 'rank', 'scores', 'streak', 'wins']);
        expect(row.scores).toEqual(pad(t.hands[row.name], i));
        expect(row.net).toBe(sum(t.hands[row.name]));
        const played = t.hands[row.name].filter((x): x is number => x !== null);
        expect(played).toHaveLength(i); // 4 人从头打满，每局都参赛，不应有 null
        expect(row.best).toBe(Math.max(...played));
        expect(row.mine).toBe(row.name === 'A');
      }
      const nets = v.rows.map((x: any) => x.net);
      expect(nets).toEqual([...nets].sort((a: number, b: number) => b - a));
      v.rows.forEach((x: any, k: number) => expect(x.rank).toBe(k > 0 && x.net === nets[k - 1] ? v.rows[k - 1].rank : k + 1));
      expect(JSON.stringify(v)).not.toContain('pid-');
      expect(JSON.stringify(r.view(0))).not.toMatch(/"fs"|"cur"/);
      expect(five(r, -1).rows.every((x: any) => !x.mine)).toBe(true); // 观战没有「我」
      if (i < 5) {
        nextAll(r);
        expect(r.d.stage).toBe('playing');
        expect(five(r, 0)).toEqual({ count: i, done: false, rows: [] }); // 局中不给 rows
      }
    }
  });

  it('第五局停住；旧消息、旧局 gid、重复点击都不开新局；明确准备齐了才在原桌重开新五局', () => {
    const t = table();
    const { r, f } = t;
    r.handle(pid('A'), { t: 'start' });
    for (let i = 0; i < 5; i++) { playHand(t); if (i < 4) nextAll(r); }
    const old = r.d.gid, beforeHist = r.d.history.length, beforeNo = r.d.handNo;
    expect(beforeNo).toBe(5);
    f.run(5000);
    expect(r.d.stage).toBe('result');
    nextAll(r, undefined); // 不带 gid 的旧 next
    nextAll(r, t.gids[3]); // 上一局的 gid
    nextAll(r, 'nope');
    expect(r.d.stage).toBe('result');
    expect(r.d.ready.slice(0, 4).some(Boolean)).toBe(false);
    for (const n of ['A', 'B', 'C']) r.handle(pid(n), sanitize({ t: 'next', gid: old }));
    expect(r.d.stage).toBe('result'); // 还差 D
    r.handle(pid('D'), { t: 'next', gid: old });
    expect(r.d.stage).toBe('playing');
    expect(r.d.handNo).toBe(6);
    expect(r.d.history).toHaveLength(beforeHist); // 房间历史和局号保留
    expect(five(r, 0)).toEqual({ count: 0, done: false, rows: [] }); // 新赛清零
    nextAll(r, old); nextAll(r, old); nextAll(r, undefined); // 重复点击、旧 next
    expect(r.d.handNo).toBe(6);
    playHand(t);
    const v = five(r, 0);
    expect(v.count).toBe(1);
    expect(v.done).toBe(false);
    for (const row of v.rows) expect(row.scores).toEqual([t.hands[row.name].at(-1)]); // 只含新赛这一局
    expect(r.d.history).toHaveLength(beforeHist + 1);
  });

  it('换人：前任保留原分，接替者从零记；换座分跟人', () => {
    const t = table(NAMES, 3);
    const { r, f } = t;
    r.handle(pid('A'), { t: 'start' });
    playHand(t);
    // A 和 B 换座（B 同意）
    expect(r.handle(pid('A'), { t: 'sit', seat: 1 })).toBeNull();
    const req = (r.view(1) as any).swapReq;
    expect(r.handle(pid('B'), { t: 'swapAns', ok: true, id: req.id })).toBeNull();
    expect(r.d.seats.map((x) => x?.name)).toEqual(['B', 'A', 'C', 'D']);
    nextAll(r);
    playHand(t);
    // D 走了，E 接替他的位子（经过电脑座位）
    r.handle(pid('D'), { t: 'leave' });
    expect(r.connect(pid('E'), 'E')).toBeNull();
    nextAll(r);
    expect(r.d.stage).toBe('playing');
    playHand(t); nextAll(r); playHand(t); nextAll(r); playHand(t);
    const v = five(r, r.seatOf(pid('E')));
    const by = (n: string) => v.rows.find((x: any) => x.name === n);
    expect(v.rows).toHaveLength(5);
    for (const n of ['A', 'B', 'C']) expect(by(n).scores).toEqual(t.hands[n]);
    expect(by('D').scores).toEqual(pad(t.hands.D, 5)); // 前两局的分留着，后三局 null
    expect(by('D').scores.slice(2)).toEqual([null, null, null]);
    expect(by('E').scores.slice(0, 2)).toEqual([null, null]); // 不继承 D 的分
    expect(by('E').scores.slice(2)).toEqual(t.hands.E.slice(2));
    expect(v.rows.filter((x: any) => x.mine).map((x: any) => x.name)).toEqual(['E']);
    expect(by('D').net).toBe(sum(t.hands.D));
    expect(r.d.fs!.rows.every((x) => typeof x.id === 'string')).toBe(true);
    void f;
  });

  it('掉线的人同人重连不丢分，离线期间那局照记', () => {
    const t = table(NAMES, 5);
    const { r } = t;
    r.handle(pid('A'), { t: 'start' });
    playHand(t);
    r.disconnect(pid('A'));
    for (const n of ['B', 'C', 'D']) r.handle(pid(n), { t: 'next', gid: r.d.gid });
    expect(r.d.stage).toBe('playing'); // 离线算准备好
    playHand(t); // A 托管打完
    expect(five(r, 1).rows.find((x: any) => x.name === 'A').scores).toEqual(t.hands.A);
    expect(r.connect(pid('A'), 'A')).toBeNull(); // 同一个 pid 重连
    const v = five(r, 0);
    expect(v.rows.find((x: any) => x.name === 'A')).toMatchObject({ mine: true, scores: t.hands.A });
    expect(v.rows).toHaveLength(4);
  });

  it('从存档恢复：结算页和局中（作废重发）都不丢分、不重复记', () => {
    const t = table(NAMES, 7);
    const { r } = t;
    r.handle(pid('A'), { t: 'start' });
    playHand(t); nextAll(r); playHand(t);
    const before = five(r, 0);
    const f2 = fakeIO(2);
    f2.io.persist = () => {};
    const r2 = new Room(f2.io, JSON.parse(t.saved()));
    r2.resume();
    expect(five(r2, 0)).toEqual(before);
    nextAll(r2);
    expect(r2.d.stage).toBe('playing');
    // 局中再存一次，换进程：这局作废重发，赛分不变，打完只多一局
    const f3 = fakeIO(3);
    f3.io.persist = () => {};
    const r3 = new Room(f3.io, JSON.parse(JSON.stringify(r2.d)));
    expect(r3.d.fs!.n).toBe(2);
    expect(five(r3, 0).count).toBe(2);
    const t3: T = { ...t, f: f3, r: r3, hands: {}, gids: [], n: 0 };
    playHand(t3, f3, r3);
    const v = five(r3, 0);
    expect(v.count).toBe(3);
    for (const row of v.rows) {
      expect(row.scores.slice(0, 2)).toEqual(five(r, 0).rows.find((x: any) => x.name === row.name).scores);
      expect(row.scores[2]).toBe(t3.hands[row.name][0]);
    }
  });
});

describe('账号身份（本房以 pid 为准）', () => {
  const acctTable = (second: 'same' | 'swap') => {
    const f = fakeIO(78);
    const r = Room.create('66620', f.io);
    for (let i = 0; i < 4; i++) r.connect('q' + i, 'P' + i, { uid: second === 'same' && i === 1 ? 1 : i + 1, name: second === 'same' && i === 1 ? 'P0' : 'P' + i });
    r.handle('q0', { t: 'five', v: true });
    r.handle('q0', { t: 'start' });
    return { f, r };
  };
  const finish = (f: ReturnType<typeof fakeIO>, r: Room) => {
    for (let i = 0; i < 4; i++) r.handle('q' + i, { t: 'auto' });
    f.run(600000);
    expect(r.d.stage).toBe('result');
    return r.d.history[0].money as number[];
  };
  it('同账号两台设备（两个 pid）同时入座：四行，各认各的 mine，合计为零', () => {
    const { f, r } = acctTable('same');
    const money = finish(f, r);
    const v0 = five(r, 0), v1 = five(r, 1);
    expect(v0.rows).toHaveLength(4);
    expect(sum(v0.rows.map((x: any) => x.net))).toBe(0);
    expect(v0.rows.filter((x: any) => x.mine).map((x: any) => x.net)).toEqual([money[0]]);
    expect(v1.rows.filter((x: any) => x.mine).map((x: any) => x.net)).toEqual([money[1]]);
  });
  it('中途同 pid 换号：分和名字留给开局那个人，新人不认领', () => {
    const { f, r } = acctTable('swap');
    r.disconnect('q0');
    r.connect('q0', 'New', { name: 'New', uid: 55 });
    const money = finish(f, r);
    const v = five(r, 0);
    expect(v.rows).toHaveLength(4);
    expect(v.rows.find((x: any) => x.name === 'P0').net).toBe(money[0]);
    expect(v.rows.some((x: any) => x.name === 'New')).toBe(false);
    expect(v.rows.some((x: any) => x.mine)).toBe(false);
  });
  it('同浏览器同号断线重连：跟分', () => {
    const { f, r } = acctTable('swap');
    r.disconnect('q0');
    r.connect('q0', 'P0', { name: 'P0', uid: 1 });
    const money = finish(f, r);
    expect(five(r, 0).rows.find((x: any) => x.mine)).toMatchObject({ name: 'P0', net: money[0] });
  });
});

describe('五局终局：同 pid 换账号不继承准备', () => {
  const acctDone = () => {
    const f = fakeIO(5);
    const r = Room.create('66621', f.io);
    for (let i = 0; i < 4; i++) r.connect('q' + i, 'P' + i, { uid: i + 1, name: 'P' + i });
    r.handle('q0', { t: 'five', v: true });
    for (let h = 0; h < 5; h++) {
      r.handle('q0', { t: 'start' });
      for (let i = 0; i < 4; i++) r.handle('q' + i, { t: 'auto' });
      f.run(600000);
      expect(r.d.stage).toBe('result');
      if (h < 4) for (let i = 0; i < 4; i++) r.handle('q' + i, { t: 'next', gid: r.d.gid });
    }
    expect(five(r, 0).done).toBe(true);
    return r;
  };
  it('已准备的人换号（含登录、登出）：ready 清掉，不会因此开新赛；同号重连保留', () => {
    for (const next of [{ uid: 55, name: 'New' }, null] as const) {
      const r = acctDone();
      r.handle('q0', { t: 'next', gid: r.d.gid });
      expect(r.d.ready[0]).toBe(true);
      r.disconnect('q0');
      expect(r.connect('q0', 'X', next)).toBeNull();
      expect(r.d.ready[0]).toBe(false);
      for (const i of [1, 2, 3]) r.handle('q' + i, { t: 'next', gid: r.d.gid });
      expect(r.d.stage).toBe('result');
      expect(r.d.handNo).toBe(5);
    }
    const r = acctDone();
    r.handle('q0', { t: 'next', gid: r.d.gid });
    r.connect('q0', 'P0', { uid: 1, name: 'P0' });
    expect(r.d.ready[0]).toBe(true);
  });
  it('普通桌换号：ready 照旧', () => {
    const f = fakeIO(6);
    const r = Room.create('66622', f.io);
    for (let i = 0; i < 4; i++) r.connect('q' + i, 'P' + i, { uid: i + 1, name: 'P' + i });
    r.handle('q0', { t: 'start' });
    for (let i = 0; i < 4; i++) r.handle('q' + i, { t: 'auto' });
    f.run(600000);
    expect(r.d.stage).toBe('result');
    r.handle('q0', { t: 'next', gid: r.d.gid });
    r.connect('q0', 'New', { uid: 55, name: 'New' });
    expect(r.d.ready[0]).toBe(true);
  });
});

describe('五局终局：真人没点准备就离线（不等离线，重赛）', () => {
  /** 打满五局停在终局结算（四个真人都在线） */
  const doneTable = (seed = 1) => {
    const t = table(NAMES, seed);
    t.r.handle(pid('A'), { t: 'start' });
    for (let i = 0; i < 5; i++) { playHand(t); if (i < 4) nextAll(t.r); }
    expect(five(t.r, 0).done).toBe(true);
    return t;
  };
  // 不传 gid = 当前 gid；明确传 undefined = 不带 gid
  const skip = (r: Room, n: string, ...a: [] | [string | undefined]) => r.handle(pid(n), { t: 'next', gid: a.length ? a[0] : r.d.gid, skipOffline: true });
  const norm = (r: Room, n: string) => r.handle(pid(n), { t: 'next', gid: r.d.gid });

  it('终局离线不算准备：不自动开局，也没有 offReady；回来后常规准备照开', () => {
    const { r } = doneTable();
    r.disconnect(pid('D'));
    expect(r.d.stage).toBe('result');
    expect(r.d.ready.slice(0, 4)).toEqual([false, false, false, false]);
    for (const n of ['A', 'B', 'C']) norm(r, n);
    expect(r.d.stage).toBe('result'); // 只因为 D 掉线不自动开
    expect(r.d.handNo).toBe(5);
    expect(r.connect(pid('D'), 'D')).toBeNull();
    expect(r.d.ready[3]).toBe(false); // 回来也得自己点
    expect(r.d.stage).toBe('result');
    norm(r, 'D');
    expect(r.d.stage).toBe('playing');
    expect(r.d.handNo).toBe(6);
    expect(five(r, 0)).toEqual({ count: 0, done: false, rows: [] });
  });

  it('局中就掉线的人，终局同样不算准备好；不点准备的离线者被越过后新赛照常清零', () => {
    const t = table(NAMES, 3);
    const { r } = t;
    r.handle(pid('A'), { t: 'start' });
    for (let i = 0; i < 4; i++) { playHand(t); nextAll(r); }
    r.disconnect(pid('D')); // 第五局打到一半掉线，托管打完
    playHand(t);
    expect(r.d.stage).toBe('result');
    expect(r.d.ready[3]).toBe(false);
    expect(r.d.offReady ?? []).toEqual([]);
    for (const n of ['A', 'B', 'C']) norm(r, n);
    expect(r.d.stage).toBe('result');
    expect(skip(r, 'C')).toBeNull();
    expect(r.d.stage).toBe('playing');
    expect(r.d.handNo).toBe(6);
    expect(r.d.fs?.n).toBe(0);
  });

  it('skipOffline 越过离线者：新赛 gid 必须准确，在线真人必须全部点准备，普通 next 不越过', () => {
    const { r } = doneTable();
    r.disconnect(pid('D'));
    const old = r.d.gid;
    expect(skip(r, 'A', undefined)).toBeNull(); // 不带 gid
    expect(skip(r, 'A', 'nope')).toBeNull();
    expect(skip(r, 'A', 'x'.repeat(64))).toBeNull();
    expect(r.d.stage).toBe('result');
    expect(r.d.ready[0]).toBe(false);
    expect(skip(r, 'A', old)).toBeNull(); // A 点了，B、C 还没准备
    expect(r.d.stage).toBe('result');
    expect(r.d.ready.slice(0, 4)).toEqual([true, false, false, false]);
    norm(r, 'B'); // 没带 skipOffline：D 还挡着
    expect(r.d.stage).toBe('result');
    skip(r, 'C', old);
    expect(r.d.stage).toBe('playing');
    expect(r.d.handNo).toBe(6);
    expect(r.d.seats[3]).toMatchObject({ name: 'D', bot: false, online: false }); // 不强踢，D 还在座，托管
    expect(five(r, 0)).toEqual({ count: 0, done: false, rows: [] });
    const g = r.d.gid;
    skip(r, 'A', old); skip(r, 'B', old); // 重复点、旧 gid 不开第七局
    expect(r.d.gid).toBe(g);
    expect(r.d.handNo).toBe(6);
  });

  it('已经点过准备的人，别人断线后也能点「不等离线」，不死锁', () => {
    const { r } = doneTable();
    for (const n of ['A', 'B', 'C', 'D']) { if (n !== 'D') norm(r, n); }
    expect(r.d.ready.slice(0, 4)).toEqual([true, true, true, false]);
    r.disconnect(pid('D'));
    expect(r.d.stage).toBe('result'); // D 没点就掉线：不自动开
    expect(skip(r, 'A')).toBeNull(); // A 已准备，仍可点
    expect(r.d.stage).toBe('playing');
  });

  it('没有人没点准备就离线时，skipOffline 被忽略；其他人先离线也不影响已点准备的离线者', () => {
    const { r } = doneTable();
    skip(r, 'A'); skip(r, 'B'); skip(r, 'C');
    expect(r.d.stage).toBe('result'); // 都在线：D 没点就不开，skipOffline 不能替他点
    expect(r.d.ready[3]).toBe(false);
    norm(r, 'D');
    expect(r.d.stage).toBe('playing');
    // D 点了准备再掉线：算准备好，不用 skip
    const t2 = doneTable(5);
    for (const n of ['A', 'B', 'D']) norm(t2.r, n);
    t2.r.disconnect(pid('D'));
    expect(t2.r.d.ready[3]).toBe(true);
    norm(t2.r, 'C');
    expect(t2.r.d.stage).toBe('playing');
  });

  it('离桌 leave：电脑接替，不挡；排队补位的离线者不算准备好，要越过', () => {
    const { r } = doneTable();
    r.handle(pid('D'), { t: 'leave' });
    expect(r.d.seats[3]?.bot).toBe(true);
    for (const n of ['A', 'B', 'C']) norm(r, n);
    expect(r.d.stage).toBe('playing'); // leave 不需要 skip

    const t = doneTable(5);
    t.r.enqueue(pid('E'), 'E');
    t.r.handle(pid('D'), { t: 'leave' }); // 电脑顶位，排队的 E 入座（还没连上来 = 离线）
    expect(t.r.d.seats[3]).toMatchObject({ name: 'E', bot: false, online: false });
    expect(t.r.d.ready[3]).toBe(false);
    expect(t.r.d.offReady ?? []).toEqual([]);
    for (const n of ['A', 'B', 'C']) norm(t.r, n);
    expect(t.r.d.stage).toBe('result');
    skip(t.r, 'A');
    expect(t.r.d.stage).toBe('playing');
  });

  it('前 4 局和普通桌不变：离线的人仍算准备好、offReady 照记，skipOffline 无效', () => {
    const t = table(NAMES, 3);
    const { r } = t;
    r.handle(pid('A'), { t: 'start' });
    r.disconnect(pid('D'));
    playHand(t);
    expect(r.d.ready[3]).toBe(true);
    expect(r.d.offReady).toEqual([3]);
    expect(r.connect(pid('D'), 'D')).toBeNull();
    expect(r.d.ready[3]).toBe(false); // 回来要自己点
    nextAll(r);
    expect(r.d.stage).toBe('playing');
    r.disconnect(pid('D'));
    playHand(t);
    for (const n of ['A', 'B', 'C']) norm(r, n);
    expect(r.d.stage).toBe('playing'); // 第 2 局结算，离线者不挡

    const p = table(NAMES, 2, false);
    p.r.handle(pid('A'), { t: 'start' });
    p.r.disconnect(pid('D'));
    playHand(p);
    expect(p.r.d.ready[3]).toBe(true);
    for (const n of ['A', 'B']) p.r.handle(pid(n), { t: 'next', gid: p.r.d.gid, skipOffline: true });
    expect(p.r.d.stage).toBe('result'); // 普通桌：没点的在线真人 C 仍要点
    p.r.handle(pid('C'), { t: 'next', gid: p.r.d.gid });
    expect(p.r.d.stage).toBe('playing');
  });

  it('sanitize：skipOffline 只认真布尔 true，其他不带进来；原有字段不变', () => {
    expect(sanitize({ t: 'next', gid: 'g1', skipOffline: true })).toEqual({ t: 'next', gid: 'g1', skipOffline: true });
    for (const v of ['true', 1, 'yes', null, {}, [], false]) {
      const out: any = sanitize({ t: 'next', gid: 'g1', skipOffline: v });
      expect(out).toEqual({ t: 'next', gid: 'g1' });
      expect('skipOffline' in out).toBe(false);
    }
    expect('skipOffline' in (sanitize({ t: 'next', gid: 'g1' }) as any)).toBe(false);
    expect(sanitize({ t: 'next', skipOffline: true })).toEqual({ t: 'next', gid: undefined, skipOffline: true });
    expect((sanitize({ t: 'next', gid: 'g'.repeat(100), skipOffline: true }) as any).gid).toHaveLength(64);
  });

  it('存档恢复：终局离线未准备的房间，醒来仍不自动开，越过后照开', () => {
    const t = doneTable();
    t.r.disconnect(pid('D'));
    const f2 = fakeIO(9);
    f2.io.persist = () => {};
    const r2 = new Room(f2.io, JSON.parse(t.saved()));
    r2.resume();
    expect(r2.d.stage).toBe('result');
    for (const n of ['A', 'B', 'C']) norm(r2, n);
    expect(r2.d.stage).toBe('result');
    skip(r2, 'B');
    expect(r2.d.stage).toBe('playing');
  });
});

describe('作废、开关、权限、兼容', () => {
  it('作废的一局不计；作废后回大厅，赛制不能切；再开始接着记', () => {
    const t = table(['A'], 4);
    const { r, f } = t;
    r.d.picked = [pid('A')];
    r.handle(pid('A'), { t: 'start' });
    f.run(VOID + 1000);
    expect(r.d.stage).toBe('lobby');
    expect(r.d.five).toBe(true);
    expect(r.d.fs?.n ?? 0).toBe(0);
    r.handle(pid('A'), { t: 'start' });
    playHand(t);
    expect(five(r, 0).count).toBe(1);
    nextAll(r);
    const since = waitIdle(f, r); // 第二局电脑先走几步，确实在干等 A 了才开始算
    f.run(since + VOID - f.now() - 1);
    expect(r.d.stage).toBe('playing'); // 还差 1 毫秒不作废
    f.run(2); // 满 VOID：作废
    expect(r.d.stage).toBe('lobby');
    expect(r.d.fs!.n).toBe(1);
    expect(r.handle(pid('A'), { t: 'five', v: false })).toBe('inSeries');
    expect(r.d.five).toBe(true);
    r.handle(pid('A'), { t: 'start' });
    playHand(t);
    const v = five(r, r.seatOf(pid('A')));
    expect(v.count).toBe(2);
    expect(v.rows.find((x: any) => x.name === 'A').scores).toEqual(t.hands.A);
    expect(v.rows.filter((x: any) => x.bot)).toHaveLength(3);
  });

  it('开关：仅房主、必须是真布尔、只在大厅、可在没打过时切回', () => {
    const t = table(NAMES, 1, false);
    const { r } = t;
    expect('five' in (r.view(0) as any)).toBe(false); // 普通桌没有 five 字段
    expect(r.handle(pid('B'), { t: 'five', v: true })).toBe('hostOnly');
    expect(r.handle('stranger', { t: 'five', v: true })).toBe('notInRoom');
    expect(r.handle(pid('A'), { t: 'five', v: 'true' as any })).toBe('unknown');
    expect(r.handle(pid('A'), { t: 'five', v: 1 as any })).toBe('unknown');
    expect(r.handle(pid('A'), sanitize({ t: 'five' }))).toBe('unknown'); // 缺字段不当成「关」
    expect(r.handle(pid('A'), sanitize({ t: 'five', v: 'false' }))).toBe('unknown');
    expect(sanitize({ t: 'five', v: true })).toEqual({ t: 'five', v: true });
    expect(sanitize({ t: 'five', v: false })).toEqual({ t: 'five', v: false });
    expect(r.d.five).toBeUndefined();
    expect(r.handle(pid('A'), { t: 'five', v: true })).toBeNull();
    expect(five(r, 2)).toEqual({ count: 0, done: false, rows: [] });
    expect(r.handle(pid('A'), { t: 'five', v: false })).toBeNull();
    expect('five' in (r.view(2) as any)).toBe(false);
    expect(r.d.fs).toBeUndefined();
    r.handle(pid('A'), { t: 'five', v: true });
    r.handle(pid('A'), { t: 'start' });
    expect(r.handle(pid('A'), { t: 'five', v: false })).toBe('notDuringHand');
    expect(r.handle(pid('B'), { t: 'five', v: false })).toBe('hostOnly');
    playHand(t);
    expect(r.handle(pid('A'), { t: 'five', v: false })).toBe('notDuringHand'); // 结算页也不行
    expect(r.d.five).toBe(true);
  });

  it('普通桌和旧存档：没有 five/fs，局照打，不记赛分', () => {
    const t = table(NAMES, 2, false);
    const { r } = t;
    r.handle(pid('A'), { t: 'start' });
    playHand(t);
    expect('five' in (r.view(0) as any)).toBe(false);
    expect(JSON.stringify(r.view(0))).not.toContain('five');
    expect(r.d.fs).toBeUndefined();
    const old = JSON.parse(t.saved()); // 结算页的存档
    expect(old.five).toBeUndefined();
    expect(old.fs).toBeUndefined();
    nextAll(r, undefined); // 旧 next 照旧能开下一局
    expect(r.d.handNo).toBe(2);
    const f2 = fakeIO(2);
    const r2 = new Room(f2.io, old);
    expect('five' in (r2.view(0) as any)).toBe(false);
    nextAll(r2);
    expect(r2.d.stage).toBe('playing');
  });

  it('单人加电脑：五局照记，电脑也有一行', () => {
    const t = table(['A'], 6);
    const { r } = t;
    r.d.picked = [pid('A')];
    r.handle(pid('A'), { t: 'start' });
    playHand(t);
    const v = five(r, r.seatOf(pid('A')));
    expect(v.rows).toHaveLength(4);
    expect(v.rows.filter((x: any) => x.bot)).toHaveLength(3);
    expect(v.rows.filter((x: any) => x.mine)).toHaveLength(1);
    expect(JSON.stringify(v)).not.toContain('bot-');
  });

  it('同名玩家和特殊字符名是两行、原样给出', () => {
    const f = fakeIO(8);
    const r = Room.create('61234', f.io);
    r.connect('pid-1', 'Same'); r.connect('pid-2', 'Same'); r.connect('pid-3', '<i>"x"&'); r.connect('pid-4', 'D');
    r.handle('pid-1', { t: 'five', v: true });
    r.handle('pid-1', { t: 'start' });
    const t = { f, r, saved: () => '', hands: {}, gids: [], n: 0 } as T;
    playHand(t);
    const v = five(r, 0);
    expect(v.rows.filter((x: any) => x.name === 'Same')).toHaveLength(2);
    expect(v.rows.filter((x: any) => x.mine)).toHaveLength(1);
    expect(v.rows.map((x: any) => x.name)).toContain('<i>"x"&');
  });
});
