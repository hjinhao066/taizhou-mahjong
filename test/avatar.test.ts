// 头像（老大 12-13）：内置 28 个随便选、登录用户可以上传一张；房间里换了全桌看到
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { AV_MAX_BYTES, AV_PER_DAY, AccountStore, imageType, isWebp, type Sql } from '../src/server/accounts';
import { Room, type RoomIO } from '../src/server/room';
import { mulberry32 } from '../src/engine/tiles';

function memSql(): Sql {
  const db = new DatabaseSync(':memory:');
  return {
    exec(q: string, ...b: unknown[]) {
      const st = db.prepare(q);
      const args = b.map((x) => (x === undefined ? null : typeof x === 'boolean' ? Number(x) : x)) as any[];
      const rows = /^\s*SELECT/i.test(q) ? (st.all(...args) as Record<string, unknown>[]) : (st.run(...args), []);
      return { toArray: () => rows };
    },
  };
}
const webp = (n = 200) => { const b = new Uint8Array(n); b.set(new TextEncoder().encode('RIFF'), 0); b.set(new TextEncoder().encode('WEBP'), 8); return b; };

async function user() {
  let now = 1_800_000_000_000;
  const s = new AccountStore(memSql(), () => now);
  const r = await s.register('tester', 'secret12', '1.1.1.1');
  if (!r.ok) throw new Error(r.err);
  const o = await s.register('other1', 'secret12', '1.1.1.2');
  if (!o.ok) throw new Error(o.err);
  return { s, token: r.token, tick: (ms: number) => { now += ms; } };
}

describe('头像：账号', () => {
  it('新账号没选头像（空 = 自动）；内置 p1–p28 能选，p0、p29、乱写的不行；空字符串回到自动', async () => {
    const { s, token } = await user();
    const me = await s.session(token);
    expect(s.me(me!.uid)!.av).toBe('');
    for (const bad of ['p0', 'p29', 'p01', 'x', 'p1 ', 'javascript:1', 12]) expect(await s.setAvatarByToken(token, bad)).toMatchObject({ ok: false, err: 'badAvatar' });
    expect(await s.setAvatarByToken(token, 'p28')).toMatchObject({ ok: true, user: { av: 'p28' } });
    expect(await s.setAvatarByToken(token, '')).toMatchObject({ ok: true, user: { av: '' } });
    expect(await s.setAvatarByToken('nope-nope-nope-nope-nope', 'p1')).toMatchObject({ ok: false, err: 'noSession' });
  });

  it('上传：只收 WebP、不超过上限；传完头像就是这张、版本号递增；不能选别人的或旧版本', async () => {
    const { s, token } = await user();
    const uid = (await s.session(token))!.uid;
    expect(isWebp(webp())).toBe(true);
    const jpg = new Uint8Array(100); jpg.set([0xff, 0xd8, 0xff, 0xe0]);
    expect(imageType(jpg)).toBe('image/jpeg');
    expect(imageType(new TextEncoder().encode('\x89PNG\r\n\x1a\n'.padEnd(32)))).toBe(''); // PNG 不收（前端统一转 JPEG）
    expect((await s.uploadAvatarByToken(token, jpg)).ok).toBe(true);
    expect(await s.setAvatarByToken(token, '')).toMatchObject({ ok: true });
    expect(await s.uploadAvatarByToken(token, new TextEncoder().encode('<svg onload=alert(1)>'.padEnd(64)))).toMatchObject({ ok: false, err: 'badAvatar' });
    expect(await s.uploadAvatarByToken(token, webp(AV_MAX_BYTES + 1))).toMatchObject({ ok: false, err: 'badAvatar' });
    expect(await s.uploadAvatarByToken(token, webp())).toMatchObject({ ok: true, user: { av: `u${uid}v2` } });
    expect(s.avatarImage(uid)).toMatchObject({ v: 2 });
    expect(s.avatarImage(uid)!.img.length).toBe(200);
    expect(await s.uploadAvatarByToken(token, webp(300))).toMatchObject({ ok: true, user: { av: `u${uid}v3` } });
    expect(await s.setAvatarByToken(token, `u${uid}v2`)).toMatchObject({ ok: false, err: 'badAvatar' }); // 旧版本
    expect(await s.setAvatarByToken(token, `u${uid + 1}v1`)).toMatchObject({ ok: false, err: 'badAvatar' }); // 别人的
    expect(await s.setAvatarByToken(token, 'p3')).toMatchObject({ ok: true, user: { av: 'p3' } });
    expect(await s.setAvatarByToken(token, `u${uid}v3`)).toMatchObject({ ok: true, user: { av: `u${uid}v3` } }); // 换回自己那张
    expect(s.avatarImage(uid + 1)).toBeNull();
  });

  it(`上传一天最多 ${AV_PER_DAY} 次，过一天恢复`, async () => {
    const { s, token, tick } = await user();
    for (let i = 0; i < AV_PER_DAY; i++) expect((await s.uploadAvatarByToken(token, webp())).ok).toBe(true);
    expect(await s.uploadAvatarByToken(token, webp())).toMatchObject({ ok: false, err: 'avatarLimit' });
    tick(24 * 3600 * 1000 + 1);
    expect((await s.uploadAvatarByToken(token, webp())).ok).toBe(true);
  });
});

function io(): { io: RoomIO; sent: Record<string, any[]> } {
  const sent: Record<string, any[]> = {};
  return {
    sent,
    io: {
      send: (pid, msg) => { (sent[pid] ??= []).push(JSON.parse(msg)); },
      sendWatchers: () => {}, watchers: () => 0,
      setTimer: () => 0, clearTimer: () => {}, persist: () => {}, now: () => 0, rnd: mulberry32(1),
    },
  };
}
const lastState = (sent: Record<string, any[]>, pid: string) => [...(sent[pid] ?? [])].reverse().find((m) => m.t === 'state');

describe('头像：房间', () => {
  it('换内置头像全桌看到；空 = 自动；乱写的拒；游客不能用上传头像，登录的只能用自己账号的', () => {
    const f = io();
    const r = Room.create('12345', f.io);
    r.connect('a', '甲');
    r.connect('b', '乙', { uid: 7, name: 'user7' });
    expect(r.handle('a', { t: 'avatar', v: 'p12' })).toBeNull();
    expect(lastState(f.sent, 'b').seats[0].av).toBe('p12');
    expect(lastState(f.sent, 'b').seats[1].av).toBe('');
    expect(r.handle('a', { t: 'avatar', v: 'p29' })).toBe('badAvatar');
    expect(r.handle('a', { t: 'avatar', v: 'u7v1' })).toBe('badAvatar'); // 游客冒用别人的上传头像
    expect(r.handle('b', { t: 'avatar', v: 'u8v1' })).toBe('badAvatar');
    expect(r.handle('b', { t: 'avatar', v: 'u7v3' })).toBeNull();
    expect(lastState(f.sent, 'a').seats[1].av).toBe('u7v3');
    expect(r.handle('a', { t: 'avatar', v: '' })).toBeNull();
    expect(lastState(f.sent, 'b').seats[0].av).toBe('');
  });
});
