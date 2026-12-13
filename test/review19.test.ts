// -19 上线前新上下文复审确认的问题（REVIEW-19）：修前这些断言都不成立
import { describe, expect, it } from 'vitest';
import { Room } from '../src/server/room';
import { checkName } from '../src/server/accounts';
import { fakeIO } from './helpers';

function playOut(r: Room, f: ReturnType<typeof fakeIO>) {
  for (let i = 0; i < 20000 && r.d.stage === 'playing'; i++) {
    for (const [s, pid] of [[0, 'a'], [1, 'b']] as const) {
      const L = (r.view(s) as any).game?.legal;
      if (!L) continue;
      if (L.hu) r.handle(pid, { t: 'act', a: { type: 'hu' } });
      else if (L.claim && !L.responded) r.handle(pid, { t: 'act', a: L.claim.hu ? { type: 'hu' } : { type: 'pass' } });
      else if (L.discard.length) r.handle(pid, { t: 'act', a: { type: 'discard', tile: L.discard.at(-1) } });
    }
    f.run(500);
  }
}
function winRoom() {
  for (let seed = 1; seed < 200; seed++) {
    const f = fakeIO(seed);
    const r = Room.create('61234', f.io);
    r.connect('a', 'A'); r.connect('b', 'B');
    r.handle('a', { t: 'start' });
    playOut(r, f);
    const res = r.d.game?.result;
    if (r.d.stage === 'result' && res?.type === 'win' && res.how !== 'manguan') return { f, r };
  }
  throw new Error('no win');
}

describe('REVIEW-19', () => {
  it('1 观战看结算：胡家的分组（真牌号）也藏起来', () => {
    const { r } = winRoom();
    const v: any = r.view(-1);
    for (const p of v.game.result.players) { expect(p.hand).toEqual([]); expect(p.groups).toBeUndefined(); }
    const me: any = r.view(0);
    expect(me.game.result.players[me.game.result.winner].groups?.length).toBeGreaterThan(0); // 桌上的人照样看得到
  });
  it('2 结算页改名不算换人：moved 按 pid 判断', () => {
    const { r } = winRoom();
    expect(r.handle('a', { t: 'rename', name: 'Zed' })).toBeNull();
    const v: any = r.view(0);
    expect(v.played[0].moved).toBe(false);
    expect(v.playedMe).toBe(0);
  });
  it('4 清洗后和原名一样（全角、零宽）：回 nameSame，不当成功也不静默', () => {
    const f = fakeIO(1);
    const r = Room.create('61235', f.io);
    r.connect('a', 'abc');
    expect(r.handle('a', { t: 'rename', name: 'ａｂｃ' })).toBe('nameSame');
    expect(r.handle('a', { t: 'rename', name: 'ab​c' })).toBe('nameSame');
    expect(r.handle('a', { t: 'rename', name: 'abd' })).toBeNull();
  });
  it('账号名「阿福_」也算冒充电脑；「小玲-2」照常', () => {
    expect(checkName('阿福_')).toEqual({ err: 'nameReserved' });
    expect('err' in checkName('小玲-2')).toBe(false);
  });
});
