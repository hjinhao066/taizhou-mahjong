// 智能牌友上局记忆（src/server/hand-memory.ts + room.ts + banter.ts + engine/chat.ts）：
// 同一桌同一批人真实接着打的下一局，电脑偶尔接一句上把的事；人一变（离桌、换座、换账号、换电脑）就忘，不指错人，不补发，不重放。
// Room 用例都是真 Room + 有控制的牌局（牌谱固定：真人打 1z，某个电脑点胡），不造随机牌局、不改私有快照。
import { describe, expect, it } from 'vitest';
import { Room, type Acct } from '../src/server/room';
import { mulberry32 } from '../src/engine/tiles';
import { DEFAULT_RULES } from '../src/engine/config';
import { newGame } from '../src/engine/game';
import { Banter, LINES, PERSONA_TALK, type Cat, type Utter } from '../src/server/banter';
import { MEMORY_FIRST, MEMORY_LINES, PHRASES, PHRASES_EN, QUICK_COUNT, VOICED_COUNT, memoryNo, memoryPhrase } from '../src/engine/chat';
import { PERSONAS } from '../src/server/ai/catalog';
import { choicesFor, describe as describePrompt, parseReply } from '../src/server/ai/prompt';
import { MEM_DELAY_MS, MEM_HOLD_MS, contextOf, memorySeed, plan, sameTable, snapshot, type MemCtx, type Prev } from '../src/server/hand-memory';
import { buildGame, fakeIO } from './helpers';

type F = ReturnType<typeof fakeIO>;
const R = (r: Room) => r as any;
const heard = (f: F, from = 0, to = 'qa') => f.log.slice(from).filter((x) => x.to === to && x.m.t === 'memory' && x.m.p >= MEMORY_FIRST);
/** 普通 chat 从来不带记忆号（旧客户端会把它当空气泡） */
const plainMemory = (f: F) => f.log.filter((x) => x.m.t === 'chat' && x.m.p >= MEMORY_FIRST);

// ---------- 真 Room：有控制的牌局 ----------
/** 单人桌：qa 选定东位（庄），三个电脑。seen 记下记忆句发出那一刻的 阶段/牌局阶段 */
function table(acct?: Acct) {
  const f = fakeIO(1);
  const seen: string[] = [];
  const send = f.io.send;
  f.io.send = (pid, msg) => {
    const m = JSON.parse(msg);
    if (pid === 'qa' && m.t === 'memory' && m.p >= MEMORY_FIRST) seen.push(`${room.d.stage}/${room.d.game?.phase}`);
    send(pid, msg);
  };
  const room = Room.create('66620', f.io);
  room.d.picked = ['qa'];
  room.connect('qa', 'Ix', acct);
  f.io.rnd = mulberry32(1);
  room.handle('qa', { t: 'start' });
  return { f, room, seen };
}
const WIN = '123456789p 123s 789s 1z', JUNK = ['147m 258s 147p 258p 1234z', '369m 369s 147p 258p 1234z'];
/** 真人（东）打出 1z，winner 座位的电脑点胡，打到结算页。mid：发牌后、出牌前做点什么 */
function playHand(f: F, room: Room, winner = 1, mid?: () => void) {
  const junk = [...JUNK];
  const hands = ['123456789m 123456s 12z', ...[1, 2, 3].map((s) => (s === winner ? WIN : junk.shift()!))];
  room.d.game = buildGame({ hands, de: '4z' });
  R(room).afterAction();
  mid?.();
  expect(room.handle('qa', { t: 'act', a: { type: 'discard', tile: 108 } })).toBeNull();
  f.run(12000);
  expect(room.d.stage).toBe('result');
  expect(room.d.history.at(-1)).toMatchObject({ winner, how: 'discard' });
}
/** 桌上的真人都点「下一局」 */
const nextHand = (room: Room) => { for (const s of room.d.seats) if (s && !s.bot) room.handle(s.pid, { t: 'next', gid: room.d.gid }); };

describe('Room：同桌同人接着打', () => {
  for (const winner of [1, 2, 3]) {
    it(`第二局只有点胡的电脑 ${winner} 接话，对得上上局：第一局、结算页都没有；10–35 秒内、只在出牌阶段、观战同步、只一句、不补发`, () => {
      const { f, room, seen } = table();
      playHand(f, room, winner);
      f.run(60_000);
      expect(heard(f)).toHaveLength(0);
      const from = f.log.length, t0 = f.now();
      nextHand(room);
      f.run(40_000);
      const m = heard(f, from);
      expect(m).toHaveLength(1);
      expect(m[0].m.seat).toBe(winner);
      expect([memoryNo('bWinOnH'), memoryNo('bWinOnH', room.d.seats[winner]!.ai!.persona)]).toContain(m[0].m.p);
      expect(m[0].at).toBeGreaterThanOrEqual(t0 + MEM_DELAY_MS);
      expect(m[0].at).toBeLessThanOrEqual(t0 + MEM_HOLD_MS);
      expect(heard(f, from, '@watch').map((x) => x.m.p)).toEqual([m[0].m.p]);
      expect(seen).toEqual(['playing/play']);
      expect(plainMemory(f)).toHaveLength(0);
      expect(R(room).banter.said[winner]).toBeLessThanOrEqual(R(room).banter.quota[winner]); // 算进他本局配额
    });
  }

  interface Case { name: string; acct?: Acct; mid?: (r: Room) => void; after?: (r: Room) => void; want: 0 | 1 | 'max1' }
  const sit = (r: Room, seat: number) => expect(r.handle('qa', { t: 'sit', seat })).toBeNull();
  const persona = (r: Room, p: string) => expect(r.handle('qa', { t: 'setAI', seat: 1, model: 'rule', persona: p })).toBeNull();
  const other = (r: Room) => PERSONAS.find((p) => p !== r.d.seats[1]!.ai!.persona)!;
  const ME: Acct = { uid: 7, name: 'Ix', key: 'a' };
  const CASES: Case[] = [
    { name: '什么都不变', want: 1 },
    { name: '改昵称（认的不是昵称）', after: (r) => { expect(r.handle('qa', { t: 'rename', name: '新名字' })).toBeNull(); }, want: 1 },
    { name: '同一个账号换设备重登（key 变，uid 不变）', acct: ME, after: (r) => { r.connect('qa', 'Ix', { ...ME, key: 'b' }); }, want: 1 },
    { name: '结算页短线重连同一个人：零次或一次，不重复', after: (r) => { r.disconnect('qa'); r.connect('qa', 'Ix'); }, want: 'max1' },
    { name: '出牌中短线重连同一个人：零次或一次，不重复', mid: (r) => { r.disconnect('qa'); r.connect('qa', 'Ix'); }, want: 'max1' },
    { name: '换座一次', after: (r) => sit(r, 2), want: 0 },
    { name: '换座再换回原位', after: (r) => { sit(r, 2); sit(r, 0); }, want: 0 },
    { name: '电脑改性格', after: (r) => persona(r, other(r)), want: 0 },
    { name: '电脑改性格再改回原性格', after: (r) => { const p = r.d.seats[1]!.ai!.persona; persona(r, other(r)); persona(r, p); }, want: 0 },
    { name: '结算页离座，同一个 pid 回来', after: (r) => { r.handle('qa', { t: 'leave' }); r.connect('qa', 'Ix'); }, want: 0 },
    { name: '出牌中离座，同一个 pid 回来', mid: (r) => { r.handle('qa', { t: 'leave' }); r.connect('qa', 'Ix'); }, want: 0 },
    { name: '同一个 pid 游客变成登录账号', after: (r) => { r.connect('qa', 'Ix', ME); }, want: 0 },
    { name: '同一个 pid 换了另一个账号', acct: ME, after: (r) => { r.connect('qa', 'Ix', { uid: 8, name: 'Zed', key: 'c' }); }, want: 0 },
    { name: '同一个 pid 账号退出变游客', acct: ME, after: (r) => { r.connect('qa', 'Ix', null); }, want: 0 },
    { name: '电脑被请走、开局补回新电脑', after: (r) => { expect(r.handle('qa', { t: 'removeBot', seat: 1 })).toBeNull(); }, want: 0 },
    { name: '又来一位真人顶掉电脑', after: (r) => { r.connect('other', '乙'); }, want: 0 },
  ];
  for (const c of CASES) {
    it(`${c.want === 1 ? '照常接话' : c.want === 0 ? '不接话' : '最多一次'}：${c.name}`, () => {
      const { f, room } = table(c.acct);
      playHand(f, room, 1, c.mid && (() => c.mid!(room)));
      c.after?.(room);
      const from = f.log.length;
      nextHand(room);
      f.run(12000);
      for (const to of ['qa', '@watch']) {
        const n = heard(f, from, to).length;
        if (c.want === 'max1') expect(n).toBeLessThanOrEqual(1); else expect(n).toBe(c.want);
      }
    });
  }

  it('错过次数属于这位真人：换人就清零，不把「错过一次下次必说」交给新人', () => {
    // 挑一个桌号，让第二局开局那一下的专用随机数「这次不说」：错过次数记 1
    const code = Array.from({ length: 200 }, (_, i) => String(66000 + i)).find((c) => mulberry32(memorySeed(c, 2))() >= 0.5)!;
    const { f, room } = table();
    room.d.code = code;
    playHand(f, room);
    nextHand(room);
    expect(R(room).memQuiet).toBe(1);
    room.connect('qa', 'Ix', { uid: 9, name: 'Ix', key: 'z' }); // 同一个 pid 换了账号
    expect(R(room).memQuiet).toBe(0);
  });

  it('局中换人：排着的那句作废，之后一句不说，也没留空闹钟', () => {
    const { f, room } = table();
    playHand(f, room);
    nextHand(room);
    f.run(3000);
    expect(R(room).banter.queue.some((q: any) => q.u.mem)).toBe(true);
    const from = f.log.length;
    room.connect('qa', 'Ix', { uid: 9, name: 'Ix', key: 'z' }); // 同一个 pid 换成另一个账号
    expect(R(room).banter.queue.some((q: any) => q.u.mem)).toBe(false);
    if (!R(room).banter.queue.length) expect(R(room).chatTimer).toBeNull();
    f.run(60_000);
    for (const to of ['qa', '@watch']) expect(heard(f, from, to)).toHaveLength(0);
  });

  it('多真人桌：几个人打完，一个人走了、只剩一个人，下一局也不把不是他的事说成他的', () => {
    for (const leaves of [false, true]) {
      const f = fakeIO(1);
      const room = Room.create('66620', f.io);
      room.connect('qa', '甲'); room.connect('b2', '乙');
      room.handle('qa', { t: 'start' });
      room.d.game = buildGame({ hands: ['123456789m 123456s 12z', WIN, ...JUNK], de: '4z' });
      R(room).afterAction();
      expect(room.handle('qa', { t: 'act', a: { type: 'discard', tile: 108 } })).toBeNull();
      expect(room.handle('b2', { t: 'act', a: { type: 'hu' } })).toBeNull();
      f.run(12000);
      expect(room.d.stage).toBe('result');
      if (leaves) room.handle('b2', { t: 'leave' });
      nextHand(room);
      f.run(40_000);
      for (const to of ['qa', 'b2', '@watch']) expect(heard(f, 0, to), `leaves=${leaves} ${to}`).toHaveLength(0);
    }
  });

  it('存档恢复不重放：结算页重建、局中重建，都没有记忆句', () => {
    const { f, room } = table();
    playHand(f, room);
    const f2 = fakeIO(1);
    const r2 = new Room(f2.io, JSON.parse(JSON.stringify(room.d)));
    r2.connect('qa', 'Ix');
    nextHand(r2);
    f2.run(40_000);
    expect(heard(f2)).toHaveLength(0);
    const f3 = fakeIO(1);
    const r3 = new Room(f3.io, JSON.parse(JSON.stringify(r2.d))); // 第二局打到一半的存档：作废重发
    r3.connect('qa', 'Ix');
    f3.run(40_000);
    expect(heard(f3)).toHaveLength(0);
  });

  it('这一局被作废（回大厅）：没说的记忆句不再冒出来', () => {
    const { f, room } = table();
    playHand(f, room);
    nextHand(room);
    f.run(5000);
    R(room).voidHand();
    const from = f.log.length;
    f.run(120_000);
    expect(heard(f, from)).toHaveLength(0);
    expect(R(room).prevHand).toBeNull();
  });

  it('只增不改牌序：有没有上局记忆，下一局的牌墙、配额、两条随机数列完全一样', () => {
    const go = (noise: boolean) => {
      const { f, room } = table();
      playHand(f, room);
      if (noise) { // 电脑改性格再改回：座位和性格都没变，只是不再认上局
        const p = room.d.seats[1]!.ai!.persona;
        for (const x of [PERSONAS.find((y) => y !== p)!, p]) room.handle('qa', { t: 'setAI', seat: 1, model: 'rule', persona: x });
      }
      nextHand(room);
      return { wall: JSON.stringify(room.d.game!.wall), quota: R(room).banter.quota, io: f.io.rnd(), banter: R(room).banter.rnd(), queued: R(room).banter.queue.length };
    };
    const a = go(false), b = go(true);
    expect(a.queued).toBe(1);
    expect(b.queued).toBe(0);
    expect({ ...a, queued: 0 }).toEqual({ ...b, queued: 0 });
  });
});

// ---------- 句表、配音、隔离 ----------
describe('记忆句表：独立于原快捷语，一处定义', () => {
  it('PHRASES/PHRASES_EN 28 句（12-14 加赖子梗 p25–p27）都有配音；记忆句从 28 起，编号 = 表里的位置', () => {
    expect([PHRASES.length, PHRASES_EN.length, VOICED_COUNT, MEMORY_FIRST, QUICK_COUNT]).toEqual([28, 28, 28, 28, 22]);
    expect(PHRASES[24]).toBe('先说好，今天谁赢谁请夜宵。');
    expect(MEMORY_LINES).toHaveLength(17);
    MEMORY_LINES.forEach((l, i) => {
      expect(memoryNo(l.ctx, l.persona)).toBe(MEMORY_FIRST + i);
      expect(memoryPhrase(MEMORY_FIRST + i, false)).toBe(l.zh);
      expect(memoryPhrase(MEMORY_FIRST + i, true)).toBe(l.en);
    });
    expect(memoryNo('bWinOnH')).toBe(32); // 固定桌 66620 第二局看到的那句（12-14 赖子梗占了 25–27，记忆句整体后移 3）
    for (const i of [-1, 0, 24, 27, 1.5, MEMORY_FIRST + 17, NaN]) expect(memoryPhrase(i, false)).toBe('');
    expect(memoryNo('draw', '没这个性格')).toBe(-1);
  });

  it('文字：中英都有、不重复、英文短；不指错人（不写他她、座位、昵称）；不再写「吃了你那张」「让对手小心」', () => {
    for (const l of MEMORY_LINES) {
      expect(l.zh).toMatch(/[一-龥]/);
      expect(l.en).toMatch(/[A-Za-z]{3}/);
      expect(l.en).not.toMatch(/[一-龥]/);
      expect(l.en.length).toBeLessThanOrEqual(48);
      expect(l.zh).not.toMatch(/他|她|它|上家|下家|对家|东家|南家|西家|北家|玩家|老大|阿福|吃了你|小心点/);
      expect(l.en).not.toMatch(/\b(he|she|they|him|her|them|his)\b/i);
    }
    expect(new Set(MEMORY_LINES.map((l) => l.zh)).size).toBe(17);
    expect(new Set(MEMORY_LINES.map((l) => l.en)).size).toBe(17);
    expect(memoryPhrase(memoryNo('bWinOnH'), false)).toBe('你上把那张牌，正好让我胡了！');
  });

  it('场景齐全：九种通用句都有；每个性格至少两句自己的，场景不和自己重复，名字都在 PERSONAS 里', () => {
    const ctxs = new Set(MEMORY_LINES.map((l) => l.ctx));
    expect(ctxs.size).toBe(9);
    for (const c of ctxs) expect(memoryNo(c), c).toBeGreaterThan(0);
    const keys = MEMORY_LINES.map((l) => `${l.ctx}|${l.persona ?? ''}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const l of MEMORY_LINES) if (l.persona) expect(PERSONAS as readonly string[]).toContain(l.persona);
    for (const p of PERSONAS) expect(MEMORY_LINES.filter((l) => l.persona === p).length, p).toBeGreaterThanOrEqual(2);
  });

  it('闲聊、性格偏好、随机挑句、大模型提示和回答、玩家快捷语，都够不到记忆编号', () => {
    for (const i of Object.values(LINES).flat()) expect(i).toBeLessThan(MEMORY_FIRST);
    for (const p of Object.values(PERSONA_TALK)) for (const i of Object.values(p.prefer).flat()) expect(i).toBeLessThan(MEMORY_FIRST);
    for (const x of [0, 0.3, 0.7, 0.99999]) for (const c of Object.keys(LINES) as Cat[]) for (const p of [...PERSONAS, undefined]) expect(new Banter(() => x).pick(1, p, c)).toBeLessThan(MEMORY_FIRST);
    const g = newGame(0, mulberry32(3), DEFAULT_RULES);
    const text = describePrompt(g, 0, choicesFor(g, 0));
    expect(text).toContain(`24=${PHRASES[24]}`);
    for (const l of MEMORY_LINES) expect(text).not.toContain(l.zh);
    expect(parseReply('{"a":0,"say":24}', 3)?.say).toBe(24);
    for (const s of [MEMORY_FIRST, 29, 41]) expect(parseReply(`{"a":0,"say":${s}}`, 3)?.say).toBe(-1);
    const f = fakeIO(2), r = Room.create('52999', f.io);
    r.connect('p1', '甲');
    expect(r.handle('p1', { t: 'say', p: 0 })).toBeNull();
    f.run(4000);
    for (const p of [QUICK_COUNT, 24, MEMORY_FIRST, 32, 41, 44, -1, 1.5]) expect(r.handle('p1', { t: 'say', p }), String(p)).toBe('noPhrase');
  });

  it('Banter 队列：记忆编号只给记忆句、记忆句只能用记忆编号；hold 住的不排闹钟（等牌局事件放开）；dropMem 只清记忆句', () => {
    const b = new Banter(() => 0.5);
    b.newHand([null, '话痨阿姨', '激进赌徒', '稳健老手']);
    b.enqueue({ seat: 1, kind: 'say', p: MEMORY_FIRST }, 0, 1000);
    b.enqueue({ seat: 1, kind: 'say', p: 3, mem: true }, 0, 1000);
    expect(b.queue).toHaveLength(0);
    const hold = (u: Utter) => u.kind === 'say' && !!u.mem;
    b.enqueue({ seat: 1, kind: 'say', p: MEMORY_FIRST, mem: true }, 100, 5000);
    expect(b.wakeAt()).toBe(100);
    expect(b.wakeAt(hold)).toBe(Infinity);
    expect(b.next(50)).toBeNull();
    b.enqueue({ seat: 2, kind: 'say', p: 3 }, 200, 5000);
    expect(b.wakeAt(hold)).toBe(200);
    const ordinary = b.next(300, hold);
    expect(ordinary).toMatchObject({ seat: 2, p: 3 }); // 普通句不被记忆句挡住
    b.spoke(300, ordinary!);
    expect(b.next(10_000, hold)).toBeNull(); // 过了有效期就算了
    b.enqueue({ seat: 1, kind: 'say', p: MEMORY_FIRST, mem: true }, 0, 20_000);
    b.enqueue({ seat: 3, kind: 'say', p: 9 }, 0, 20_000);
    expect(b.dropMem()).toBe(true);
    expect(b.dropMem()).toBe(false);
    expect(b.queue.map((q) => q.u.seat)).toEqual([3]);
  });
});

// ---------- 纯逻辑 ----------
const prev = (o: Partial<Prev> = {}, personas = ['话痨阿姨', '激进赌徒', '稳健老手']): Prev => ({
  handNo: 1, nextDealer: 1, seats: [{ bot: false, persona: '' }, ...personas.map((p) => ({ bot: true, persona: p }))],
  human: 0, winner: null, how: null, from: null, streak: 0, ...o,
});

describe('上局快照、同桌、谁能接话、谁说哪句', () => {
  const bots = (d: any[]) => d.map((x, i) => (i ? { pid: 'b' + i, bot: true, ai: { persona: x } } : { pid: 'h', name: '很独特的昵称', bot: false, hand: [1, 2, 3], uid: 5, akey: 'k' }));
  const res = (o: object = {}) => ({ winner: null, how: null, from: null, nextDealer: 1, ...o });

  it('只有「一个真人 + 三个电脑」才记；快照里只有公开结果和座位类型，没有 pid、昵称、账号、手牌', () => {
    const d = { seats: bots(['', '话痨阿姨', '激进赌徒', '稳健老手']), handNo: 4, dealer: 0 };
    const s = snapshot(d, res({ winner: 2, how: 'discard', from: 0 }))!;
    expect(Object.keys(s).sort()).toEqual(['from', 'handNo', 'how', 'human', 'nextDealer', 'seats', 'streak', 'winner']);
    expect(s.seats.map((x) => Object.keys(x).sort())).toEqual([['bot', 'persona'], ['bot', 'persona'], ['bot', 'persona'], ['bot', 'persona']]);
    expect(JSON.stringify(s)).not.toMatch(/pid|name|uid|akey|hand\b|昵称|"h"|b1/);
    const humans = (n: number) => ({ ...d, seats: d.seats.map((x, i) => (i < n ? { ...x, bot: false } : x)) });
    expect(snapshot(humans(2), res())).toBeNull();
    expect(snapshot({ ...d, seats: d.seats.map((x) => ({ ...x, bot: true })) }, res())).toBeNull();
    expect(snapshot({ ...d, seats: [d.seats[0], null, d.seats[2], d.seats[3]] }, res())).toBeNull();
    expect(snapshot(d, res({ streak: { after: -2.7 } }))!.streak).toBe(0);
  });

  it('同桌兜底：局号、庄家、哪个座位是真人、电脑性格任何一项对不上都不算', () => {
    const d = { seats: bots(['', '话痨阿姨', '激进赌徒', '稳健老手']), handNo: 4, dealer: 2 };
    const p = snapshot(d, res({ nextDealer: 2 }))!;
    expect(sameTable(p, d)).toBe(true);
    expect(sameTable(p, { ...d, handNo: 5 })).toBe(false);
    expect(sameTable(p, { ...d, dealer: 3 })).toBe(false);
    expect(sameTable(p, { ...d, seats: [d.seats[1], d.seats[0], d.seats[2], d.seats[3]] })).toBe(false);
    expect(sameTable(p, { ...d, seats: d.seats.map((x, i) => (i === 2 ? { ...x, ai: { persona: '冷面高手' } } : x)) })).toBe(false);
    expect(sameTable(p, { ...d, seats: [d.seats[0], null, d.seats[2], d.seats[3]] })).toBe(false);
  });

  const CASES: [string, Partial<Prev>, (MemCtx | null)[]][] = [
    ['流局', {}, ['draw', 'draw', 'draw']],
    ['流局不算连庄', { streak: 3 }, ['draw', 'draw', 'draw']],
    ['真人自摸', { winner: 0, how: 'zimo' }, ['hZimo', 'hZimo', 'hZimo']],
    ['真人胡电脑 2 放的炮：只有 2 说「我放的」', { winner: 0, how: 'discard', from: 2 }, ['hWon', 'hWinOnMe', 'hWon']],
    ['真人抢杠胡：不说「我放的」', { winner: 0, how: 'rob', from: 2 }, ['hWon', 'hWon', 'hWon']],
    ['电脑 2 自摸：只有他说', { winner: 2, how: 'zimo' }, [null, 'bZimo', null]],
    ['电脑 3 胡真人的牌', { winner: 3, how: 'discard', from: 0 }, [null, null, 'bWinOnH']],
    ['电脑 3 胡电脑 1 的牌：不点名', { winner: 3, how: 'discard', from: 1 }, [null, null, 'bWon']],
    ['电脑 3 抢杠', { winner: 3, how: 'rob', from: 1 }, [null, null, 'bWon']],
    ['真人连庄', { winner: 0, how: 'zimo', nextDealer: 0, streak: 2 }, ['hStreak', 'hStreak', 'hStreak']],
    ['电脑 1 连庄', { winner: 1, how: 'zimo', nextDealer: 1, streak: 1 }, ['bStreak', null, null]],
    ['庄家胡但连庄数是 0，不算连庄', { winner: 1, how: 'zimo', nextDealer: 1, streak: 0 }, ['bZimo', null, null]],
    ['闲家胡、庄家下庄，不算连庄', { winner: 1, how: 'zimo', nextDealer: 2, streak: 1 }, ['bZimo', null, null]],
  ];
  it.each(CASES)('谁能接话：%s', (_n, o, want) => {
    const p = prev(o);
    expect([1, 2, 3].map((s) => contextOf(p, s))).toEqual(want);
    expect(contextOf(p, 0)).toBeNull(); // 真人不会被代说
  });
  it('座位上不是电脑就不说', () => {
    const p = prev();
    p.seats[2] = { bot: false, persona: '' };
    expect(contextOf(p, 2)).toBeNull();
  });

  it('plan：同输入同结果；错过一次下次必说；没人能接或配额用完是 null；胡牌的电脑没配额别的电脑不替他说', () => {
    const all = () => 2;
    expect(plan(prev(), all, mulberry32(7), 1)).toEqual(plan(prev(), all, mulberry32(7), 1));
    expect(plan(prev(), all, () => 0.99, 0)).toBe('quiet');
    expect(plan(prev(), all, () => 0.99, 1)).not.toBe('quiet');
    expect(plan(prev(), () => 0, () => 0, 0)).toBeNull();
    expect(plan(prev({ winner: 2, how: 'zimo' }), (s) => (s === 2 ? 0 : 2), () => 0, 0)).toBeNull();
    expect(memorySeed('A1', 3)).toBe(memorySeed('A1', 3));
    expect(memorySeed('A1', 3)).not.toBe(memorySeed('A1', 4));
    expect(memorySeed('A1', 3)).not.toBe(memorySeed('B1', 3));
  });

  it('每个性格的专属句都说得出来，且只说自己的或通用句；说话的人、句子都对得上场景', () => {
    const outcome: Record<MemCtx, Partial<Prev>> = {
      draw: {}, hZimo: { winner: 0, how: 'zimo' }, hWinOnMe: { winner: 0, how: 'discard', from: 1 }, hWon: { winner: 0, how: 'discard', from: 2 },
      bZimo: { winner: 1, how: 'zimo' }, bWinOnH: { winner: 1, how: 'discard', from: 0 }, bWon: { winner: 1, how: 'discard', from: 2 },
      hStreak: { winner: 0, how: 'zimo', streak: 1, nextDealer: 0 }, bStreak: { winner: 1, how: 'zimo', streak: 1, nextDealer: 1 },
    };
    for (const l of MEMORY_LINES.filter((x) => x.persona)) {
      const own = memoryNo(l.ctx, l.persona), generic = memoryNo(l.ctx);
      const got = new Set<number>();
      for (let seed = 1; seed <= 80; seed++) {
        const m = plan(prev(outcome[l.ctx], [l.persona!, '冷面高手', '稳健老手']), () => 2, mulberry32(seed), 1);
        if (m && m !== 'quiet' && m.seat === 1) { // 别的电脑也能接的场景，只看座位 1（被测的性格）
          expect(m.ctx).toBe(l.ctx);
          got.add(m.p);
        }
      }
      expect([...got].sort(), `${l.persona} ${l.ctx}`).toEqual([generic, own].sort());
    }
  });
});
