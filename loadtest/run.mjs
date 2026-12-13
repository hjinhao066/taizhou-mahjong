// 压测：N 个「真人」机器人客户端走 WebSocket，4 人一桌（全是客户端，没有服务器电脑 —— 这样进 DO 的消息最多，最费额度）。
// 可选再加 W 个观战连接挂在第一桌上。记录：动作延迟（发出出牌到收到 seq 前进的状态）、观战延迟、错误、计费请求估算。
//
// node loadtest/run.mjs --url wss://mahjong.jinhaohu.com --players 200 --duration 120 [--watchers 0] [--ramp 20] [--think 300-1500] [--visits 25]
// --visits N：每个玩家另外每 N 秒发一拍访问统计（POST /api/visit，真页面是 5 分钟一拍），看统计会不会拖慢出牌
import WebSocket from 'ws';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { timerGate, reconnectBatch } from './gate.mjs';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, arr) => (x.startsWith('--') ? [...a, [x.slice(2), arr[i + 1]]] : a), []));
const URL = args.url ?? 'ws://127.0.0.1:8787';
const PLAYERS = Number(args.players ?? 20);
// --reconnect N：稳态中途强制断开 N 个客户端，500ms 后以相同身份重连。
const RECONNECT = Number(args.reconnect ?? 0);
if (!Number.isInteger(RECONNECT) || RECONNECT < 0 || RECONNECT > PLAYERS) throw Error('invalid --reconnect');
const WATCHERS = Number(args.watchers ?? 0);
const DURATION = Number(args.duration ?? 60) * 1000;
const RAMP = Number(args.ramp ?? Math.min(30, Math.ceil(PLAYERS / 20))) * 1000;
const [TMIN, TMAX] = (args.think ?? '300-1500').split('-').map(Number);
const OUT = args.out;
const VISITS = Number(args.visits ?? 0) * 1000;
const HTTP = URL.replace(/^ws/, 'http');

const stats = {
  connects: 0, connectFail: 0, closedEarly: 0, errMsgs: {}, msgsSent: 0, msgsRecv: 0, bytesRecv: 0,
  actionLat: [], connectLat: [], watchLat: [],
  visitSent: 0, visitStatus: {}, visitLat: [],
};
const now = () => performance.now();
const pid = () => randomBytes(15).toString('base64url');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const think = () => TMIN + Math.random() * (TMAX - TMIN);
let stopping = false;
const seqSeen = new Map(); // 第一桌：seq → 玩家收到的时间（算观战延迟）
let firstCode = null;

// 只计已收到首份状态的玩家，观众不计。重连前后同一座位最多算一次。
const live = new Map();
const reconnectMs = [];
const hands = new Set(), finished = new Set();
let peakPlayers = 0, peakTables = 0, fullSince = null, fullMs = 0, planned = 0;
function measure() {
  const counts = new Map();
  for (const { code } of live.values()) counts.set(code, (counts.get(code) ?? 0) + 1);
  peakTables = Math.max(peakTables, [...counts.values()].filter(n => n === 4).length);
  peakPlayers = Math.max(peakPlayers, live.size);
  if (live.size === PLAYERS && !stopping) fullSince ??= now();
  else if (fullSince !== null) { fullMs += now() - fullSince; fullSince = null; }
}

function player(room, name, onCode, id = pid(), previous = null) {
  return new Promise((resolve) => {
    const t0 = now();
    const ws = new WebSocket(`${URL}/ws?room=${room}&pid=${id}&name=${encodeURIComponent(name)}`, { handshakeTimeout: 10000 });
    let opened = false, gotState = false, pending = null, timer = null, code = null, lastSeq = -1;
    const client = { ws, id, name, code: null, key: null, dropping: false };
    const gate = timerGate();
    const later = (fn, ms) => setTimeout(() => { timer = null; gate.fired(); fn(); }, ms);
    const send = (m) => { if (ws.readyState === 1) { ws.send(JSON.stringify(m)); stats.msgsSent++; } };
    ws.on('open', () => { opened = true; stats.connects++; resolve(ws); });
    ws.on('error', () => { if (!opened) { stats.connectFail++; resolve(null); } });
    ws.on('close', () => {
      clearTimeout(timer);
      if (!gotState) onCode?.(null);
      if (live.get(client.key) === client) { live.delete(client.key); measure(); }
      if (!stopping && opened && !client.dropping) stats.closedEarly++;
    });
    ws.on('message', (data) => {
      stats.msgsRecv++; stats.bytesRecv += data.length;
      const m = JSON.parse(data);
      if (m.t === 'err') { stats.errMsgs[m.msg] = (stats.errMsgs[m.msg] ?? 0) + 1; pending = null; return; }
      if (m.t !== 'state') return;
      if (!gotState) {
        gotState = true;
        const key = m.code + '/' + m.me;
        if (!m.seats[m.me]?.online || m.seats[m.me].bot || (previous && key !== previous.key)) {
          stats.errMsgs.wrongSeat = (stats.errMsgs.wrongSeat ?? 0) + 1;
          ws.close();
          onCode?.(null);
          return;
        }
        if (previous) reconnectMs.push(now() - t0);
        else stats.connectLat.push(now() - t0);
        client.key = key;
        client.code = m.code;
        live.set(key, client);
        measure();
      }
      if (!code) { code = m.code; onCode?.(code); }
      const g = m.game;
      if (g) {
        if (pending && g.seq > pending.seq) { stats.actionLat.push(now() - pending.t); pending = null; }
        const key = m.handNo * 100000 + g.seq;
        if (code === firstCode && !seqSeen.has(key)) seqSeen.set(key, now());
        lastSeq = g.seq;
      }
      const hand = code + '/' + m.handNo;
      if (m.stage === 'playing') hands.add(hand);
      if (m.stage === 'result') finished.add(hand);
      if (stopping) return;
      if (gate.same(m) && timer) return; // 同一个待办动作：别重排思考时间
      clearTimeout(timer); timer = null;
      // 准备：第一个人坐满就开始；结算：点下一局
      if (m.stage === 'lobby' && m.host && m.seats.every((x) => x)) { timer = later(() => send({ t: 'start' }), 300); return; }
      if (m.stage === 'result' && !m.ready[m.me]) { timer = later(() => send({ t: 'next' }), think()); return; }
      if (!g || !g.legal) return;
      const L = g.legal;
      if (g.phase === 'play' && g.turn === m.me) {
        timer = later(() => {
          if (L.hu) { send({ t: 'act', a: { type: 'hu' } }); return; }
          const tile = L.discard.includes(g.drawn) ? g.drawn : L.discard[Math.floor(Math.random() * L.discard.length)];
          pending = { seq: lastSeq, t: now() };
          send({ t: 'act', a: { type: 'discard', tile } });
        }, think());
      } else if (L.claim && !L.responded) {
        timer = later(() => send({ t: 'act', a: { type: L.claim.hu ? 'hu' : 'pass' } }), think() * 0.6);
      }
    });
  });
}

function watcher(code) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`${URL}/ws?room=${code}&watch=1`);
    let opened = false, seen = -1;
    ws.on('open', () => { opened = true; stats.connects++; resolve(ws); });
    ws.on('error', () => { if (!opened) { stats.connectFail++; resolve(null); } });
    ws.on('close', () => { if (!stopping && opened) stats.closedEarly++; });
    ws.on('message', (data) => {
      stats.msgsRecv++; stats.bytesRecv += data.length;
      const m = JSON.parse(data);
      if (m.t === 'state' && m.game) {
        if (m.game.players.some((p) => p.hand !== null)) stats.errMsgs.watcherSawHand = (stats.errMsgs.watcherSawHand ?? 0) + 1;
        // 只算 seq 前进的那一条（同一 seq 的重发，比如有人加入观战，不算）
        const key = m.handNo * 100000 + m.game.seq;
        if (key > seen) {
          const t = seqSeen.get(key);
          if (t !== undefined && seen >= 0) stats.watchLat.push(now() - t);
          seen = key;
        }
      }
    });
  });
}

async function table(i) {
  let code;
  const got = new Promise((r) => { code = r; });
  const socks = [await player('new', `LT${i}a`, (c) => code(c))];
  if (!socks[0]) return { code: null, socks };
  const c = await Promise.race([got, sleep(10000).then(() => null)]);
  if (!c) { socks[0].terminate(); return { code: null, socks }; }
  if (i === 0) firstCode = c;
  for (const k of ['b', 'c', 'd']) socks.push(await player(c, `LT${i}${k}`));
  return { code: c, socks };
}

const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]); };

/** 访问统计的一拍：每个玩家一个访客 id、一个会话 id，各用一个假 IP（不然同一个 IP 每分钟 30 次的防刷会把大部分拍子挡掉） */
async function visitBeat(v, end) {
  const t = now();
  stats.visitSent++;
  try {
    const r = await fetch(`${HTTP}/api/visit`, {
      method: 'POST', headers: { Origin: HTTP, 'Content-Type': 'application/json', 'CF-Connecting-IP': v.ip },
      body: JSON.stringify({ v: v.vid, s: v.sid, st: v.st, on: Math.round((Date.now() - v.st) / 1000), pl: Math.round((Date.now() - v.st) / 1000), h: 0, va: ['16'], sa: false, dv: 'phone', end }),
    });
    stats.visitStatus[r.status] = (stats.visitStatus[r.status] ?? 0) + 1;
  } catch { stats.visitStatus.err = (stats.visitStatus.err ?? 0) + 1; }
  stats.visitLat.push(now() - t);
}
const visitTimers = [];
function startVisits(i) {
  if (!VISITS) return;
  const v = { vid: pid(), sid: pid(), st: Date.now(), ip: `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}` };
  void visitBeat(v, false);
  const h = setInterval(() => { if (!stopping) void visitBeat(v, false); }, VISITS + Math.random() * 2000);
  visitTimers.push({ h, v });
}

const tables = Math.ceil(PLAYERS / 4);
const t0 = Date.now();
console.log(`players=${PLAYERS} tables=${tables} watchers=${WATCHERS} duration=${DURATION / 1000}s ramp=${RAMP / 1000}s url=${URL}`);
const all = [];
const tasks = [];
for (let i = 0; i < tables; i++) {
  tasks.push(table(i).then((t) => all.push(...t.socks)));
  await sleep(RAMP / tables);
}
await Promise.all(tasks);
for (let i = 0; i < PLAYERS; i++) startVisits(i);
const ws = [];
if (WATCHERS && firstCode) for (let i = 0; i < WATCHERS; i++) { ws.push(await watcher(firstCode)); if (i % 50 === 49) await sleep(200); }
console.log(`connected in ${((Date.now() - t0) / 1000).toFixed(1)}s, running…`);
const deadline = now() + DURATION;
if (RECONNECT) {
  await sleep(DURATION / 2);
  // 交错抽样，尽量分散到不同房间。
  const batch = reconnectBatch([...live.values()], RECONNECT);
  for (const client of batch) {
    client.dropping = true;
    client.ws.terminate();
    planned++;
  }
  await sleep(500);
  await Promise.all(batch.map(async c => all.push(await player(c.code, c.name, null, c.id, c))));
}
await sleep(Math.max(0, deadline - now()));
stopping = true;
const finalPlayers = live.size;
measure();
for (const s of [...all, ...ws]) s?.close();
for (const { h, v } of visitTimers) { clearInterval(h); void visitBeat(v, true); }
await sleep(1500);

const elapsed = (Date.now() - t0) / 1000;
const errTotal = Object.values(stats.errMsgs).reduce((a, b) => a + b, 0);
const result = {
  url: URL, players: PLAYERS, watchers: WATCHERS, durationS: DURATION / 1000, elapsedS: Math.round(elapsed), think: `${TMIN}-${TMAX}ms`,
  peakPlayers, peakTables, finalPlayers, fullSeconds: +(fullMs / 1000).toFixed(2),
  plannedDrops: planned, rejoined: reconnectMs.length,
  reconnectMs: { p50: pct(reconnectMs, 50), p95: pct(reconnectMs, 95), max: pct(reconnectMs, 100) },
  connects: stats.connects, connectFail: stats.connectFail, closedEarly: stats.closedEarly,
  errors: stats.errMsgs, errorRate: +((errTotal + stats.connectFail + stats.closedEarly) / Math.max(1, stats.msgsSent + stats.connects)).toFixed(4),
  msgsSent: stats.msgsSent, msgsRecv: stats.msgsRecv, mbRecv: +(stats.bytesRecv / 1e6).toFixed(1),
  actions: stats.actionLat.length, actionMs: { p50: pct(stats.actionLat, 50), p95: pct(stats.actionLat, 95), p99: pct(stats.actionLat, 99), max: pct(stats.actionLat, 100) },
  connectMs: { p50: pct(stats.connectLat, 50), p95: pct(stats.connectLat, 95), max: pct(stats.connectLat, 100) },
  watchMs: WATCHERS ? { p50: pct(stats.watchLat, 50), p95: pct(stats.watchLat, 95), max: pct(stats.watchLat, 100), samples: stats.watchLat.length } : null,
  handsStarted: hands.size, handsFinished: finished.size,
  // 计费：每次连接（升级）算 1 个请求；收到的 WebSocket 消息 20 条算 1 个请求；发出去的不算
  billedRequests: Math.ceil(stats.connects + stats.msgsSent / 20),
  visits: VISITS ? { everyS: VISITS / 1000, sent: stats.visitSent, status: stats.visitStatus, ms: { p50: pct(stats.visitLat, 50), p95: pct(stats.visitLat, 95), max: pct(stats.visitLat, 100) } } : null,
};
console.log(JSON.stringify(result, null, 2));
if (OUT) writeFileSync(OUT, JSON.stringify(result, null, 2));
process.exit(0);
