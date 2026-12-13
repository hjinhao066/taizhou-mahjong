// 固定种子复盘：四个客户端在同一个房间反复打牌、换座、掉线重连、再开局。
// 用规则电脑挑合法动作，仍然走真人的 Room.handle、ready 和计分路径。
import { expect, it } from 'vitest';
import { decide } from '../src/engine/ai';
import { waitingOn } from '../src/engine/game';
import { Room } from '../src/server/room';
import { fakeIO } from './helpers';

for (const tiles of [13, 16] as const) for (const wilds of [false, true]) {
  const seed = tiles * 100 + Number(wilds);
  it(`${tiles} 张${wilds ? '有得' : '无得'}，连续 25 局轮换座位，逐人对账（seed ${seed}）`, {timeout: 30_000}, () => {
    const f = fakeIO(seed);
    const r = Room.create('64323', f.io);
    const pids = ['A', 'B', 'C', 'D'];
    const total = new Map(pids.map(pid => [pid, 0]));
    for (const pid of pids) r.connect(pid, pid);
    r.handle('A', { t: 'tiles', v: tiles });
    r.handle('A', { t: 'wilds', v: wilds });
    r.handle('A', { t: 'start' });
    for (let hand = 1; hand <= 25; hand++) {
      const g = r.d.game!;
      const at = `seed=${seed} hand=${hand}`;
      expect(r.d.handNo, at).toBe(hand);
      expect(g.rules.handSize).toBe(tiles);
      expect(g.rules.wilds !== false).toBe(wilds);
      const seated = r.d.seats.map(x => x!.pid);
      for (let n = 0; n < 500 && !g.result; n++) {
        const s = waitingOn(g)[0];
        const a = decide(g, s);
        if (!a) throw new Error(at + ' no action on step ' + n);
        const error = r.handle(seated[s], { t: 'act', a });
        if (error) throw new Error(at + ' step ' + n + ': ' + error);
        f.run(5);
        f.log.length = 0;
      }
      expect(r.d.stage, at).toBe('result');
      const money = [...g.result!.money];
      expect(money.reduce((sum, x) => sum + x, 0), at).toBe(0);
      seated.forEach((pid, i) => total.set(pid, total.get(pid)! + money[i]));
      const from = hand % 4, to = (from + 1) % 4;
      r.handle(seated[from], { t: 'next' });
      r.handle(seated[from], { t: 'sit', seat: to });
      const req = r.view(to).swapReq!;
      r.handle(seated[to], { t: 'swapAns', id: req.id, ok: true });
      expect(r.seatOf(seated[from]), at).toBe(to);
      expect(r.d.ready[to], at).toBe(true);
      expect(r.d.ready[from], at).toBe(false);
      r.disconnect(seated[to]);
      r.connect(seated[to], seated[to]);
      for (const pid of pids) {
        const s = r.seatOf(pid);
        const v = r.view(s);
        expect(v.playedMe, at).toBe(seated.indexOf(pid));
        expect(v.played?.[v.playedMe!]?.currentSeat, at).toBe(s);
        expect(v.seats[s]?.score, at).toBe(total.get(pid));
      }
      expect(g.result!.money, at).toEqual(money);
      expect(r.d.history.at(-1)!.money, at).toEqual(r.d.seats.map(x=>money[seated.indexOf(x!.pid)]));
      if (hand < 25) for (const pid of pids) if (pid !== seated[from]) r.handle(pid, { t: 'next' });
    }
  });
}
