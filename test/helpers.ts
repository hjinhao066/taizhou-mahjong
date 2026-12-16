import { newGame, type Game } from '../src/engine/game';
import { DEFAULT_RULES, type RuleConfig } from '../src/engine/config';
import { mulberry32, parseKinds, WHITE } from '../src/engine/tiles';
import { Room, type RoomIO } from '../src/server/room';

/** 按 kind 造一副固定牌墙：hands[s] 是每家起手（庄家 17 张），head 是之后从牌头摸的，tail 是从牌尾补的 */
export function buildGame(opts: {
  dealer?: number; hands: string[]; de: string; head?: string; tail?: string; rules?: RuleConfig;
}): Game {
  const dealer = opts.dealer ?? 0;
  const used = new Set<number>();
  const take = (k: number) => {
    for (let i = 0; i < 4; i++) {
      const id = k * 4 + i;
      if (!used.has(id)) { used.add(id); return id; }
    }
    throw new Error('5th copy of kind ' + k);
  };
  const rules = opts.rules ?? DEFAULT_RULES;
  const hs = rules.handSize, rounds = Math.floor(hs / 4), extra = hs - rounds * 4;
  const hands = opts.hands.map((h) => parseKinds(h));
  if (hands[dealer].length !== hs + 1) throw new Error(`dealer needs ${hs + 1}`);
  const deal: number[] = [];
  for (let r = 0; r < rounds; r++) for (let i = 0; i < 4; i++) {
    const s = (dealer + i) % 4;
    for (const k of hands[s].slice(r * 4, r * 4 + 4)) deal.push(take(k));
  }
  const jumps = hands[dealer].slice(rounds * 4).map(take);
  const othersExtra: number[] = [];
  for (let i = 1; i < 4; i++) for (const k of hands[(dealer + i) % 4].slice(rounds * 4, rounds * 4 + extra)) othersExtra.push(take(k));
  const deTile = take(parseKinds(opts.de)[0]);
  const head = parseKinds(opts.head ?? '').map(take);
  const tail = parseKinds(opts.tail ?? '').map(take);
  const rest: number[] = [];
  const flowers: number[] = [];
  for (let id = 0; id < 136; id++) if (!used.has(id)) (id >> 2 === WHITE ? flowers : rest).push(id);
  // 跳牌：庄家隔一墩拿上面那张（13 张版再拿下一墩上面那张），然后其他三家各拿 extra 张
  const after = [...othersExtra, ...head, ...rest, ...flowers];
  for (let j = jumps.length - 1; j >= 0; j--) after.splice(2 + j, 0, jumps[j]);
  const wall = [...deal, ...after, ...tail.reverse(), deTile];
  return newGame(dealer, Math.random, rules, wall);
}

/** 假的房间 IO：手动推进时间（和 banter.test 里的一样） */
export function fakeIO(seed = 1) {
  let now = 0;
  let timers: { at: number; cb: () => void; id: number }[] = [];
  let id = 0;
  const log: { to: string; at: number; m: any }[] = [];
  const io: RoomIO = {
    send: (pid, msg) => { log.push({ to: pid, at: now, m: JSON.parse(msg) }); },
    sendWatchers: (msg) => { log.push({ to: '@watch', at: now, m: JSON.parse(msg) }); },
    watchers: () => 1,
    setTimer: (ms, cb) => { const t = { at: now + ms, cb, id: ++id }; timers.push(t); return t.id; },
    clearTimer: (h) => { timers = timers.filter((t) => t.id !== h); },
    persist: () => {},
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
  return { io, run, log, now: () => now, pending: () => timers.length };
}

/** 单人局的测试玩家在托管暂停后亲自点胡，让后续结算断言走真实操作路径。 */
export function confirmWin(r: Room, pid: string) {
  const s = r.seatOf(pid);
  if (s < 0 || r.d.stage !== 'playing' || r.d.seats[s]?.auto) return;
  const L = (r.view(s) as any).game?.legal;
  if (L?.hu || (L?.claim?.hu && !L.responded)) r.handle(pid, { t: 'act', a: { type: 'hu' } });
}

/** 四个真人：能胡就胡、别人打的一律过、摸什么打什么；打 hands 局 */
export function playHumans(hands: number, seed = 1, wrap?: (f: ReturnType<typeof fakeIO>) => void, onStep?: (r: Room) => void) {
  const f = fakeIO(seed);
  wrap?.(f);
  const r = Room.create('61234', f.io);
  for (let i = 0; i < 4; i++) r.connect('p' + i, 'P' + i);
  r.handle('p0', { t: 'start' });
  let done = 0, acts = 0, lastHand = r.d.handNo;
  for (let step = 0; step < 200000 && done < hands; step++) {
    if (r.d.stage === 'result') {
      done++;
      if (done >= hands) break;
      for (let s = 0; s < 4; s++) r.handle('p' + s, { t: 'next' });
      f.run(10);
      continue;
    }
    if (r.d.handNo !== lastHand) lastHand = r.d.handNo;
    let moved = false;
    for (let s = 0; s < 4; s++) {
      const g = (r.view(s) as any).game;
      if (!g?.legal) continue;
      const L = g.legal;
      let a: any = null;
      if (L.hu) a = { type: 'hu' };
      else if (L.claim && !L.responded) a = L.claim.hu ? { type: 'hu' } : { type: 'pass' };
      else if (L.discard.length) a = { type: 'discard', tile: L.discard.at(-1) };
      if (a && r.handle('p' + s, { t: 'act', a }) === null) { moved = true; acts++; }
    }
    f.run(moved ? 1 : 200);
    onStep?.(r);
  }
  return { f, r, acts, hands: done };
}
