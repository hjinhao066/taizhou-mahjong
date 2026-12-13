import { expect, it, vi } from 'vitest';
import { mulberry32 } from '../src/engine/tiles';
import { Room } from '../src/server/room';
import { fakeIO } from './helpers';
import { sanitize } from '../src/server/worker';

vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));

it.each([1, 4])('下一局也起手满贯，%i 人桌重复的准备消息不会替人跳过结算', n => {
  const { io, run } = fakeIO();
  const r = Room.create('61234', io);
  const players = Array.from({ length: n }, (_, i) => 'p' + i);
  players.forEach(p => r.connect(p, p));
  if (n === 1) r.d.picked = ['p0']; // 牌序从发牌开始，跳过抽座
  io.rnd = mulberry32(n === 1 ? 3175 : 647);
  r.handle('p0', { t: 'start' });
  expect(r.d.stage).toBe('result');
  const next = sanitize({ t: 'next', gid: r.d.gid });
  io.rnd = mulberry32(647);
  for (const p of players.slice(1)) r.handle(p, next);
  r.handle('p0', next);
  expect(r.d.stage).toBe('result');
  expect(r.d.handNo).toBe(2);
  run(20);
  r.handle('p0', next);
  run(1800);
  r.handle('p0', next);
  expect(r.d.handNo).toBe(2);
  expect(r.d.ready[0]).toBe(false);
  expect(r.d.history).toHaveLength(2);
  io.rnd = mulberry32(1);
  const realNext = sanitize({ t: 'next', gid: r.d.gid });
  for (const p of players) r.handle(p, realNext);
  expect(r.d.handNo).toBe(3);
  expect(r.d.stage).toBe('playing');
});

it.each([20, 450])('旧版不带牌局标识，%i 毫秒的连击不能越过下一副牌的即时结算', ms => {
  const { io, run } = fakeIO();
  const r = Room.create('61234', io);
  r.connect('p0', 'Ix');
  r.d.picked = ['p0']; // 固定东位，不让抽座改变满贯牌序
  io.rnd = mulberry32(3175);
  r.handle('p0', { t: 'start' });
  io.rnd = mulberry32(647);
  r.handle('p0', { t: 'next' });
  run(ms);
  r.handle('p0', { t: 'next' });
  expect(r.d.handNo).toBe(2);
  expect(r.d.ready[0]).toBe(false);
  run(1000);
  r.handle('p0', { t: 'next' });
  expect(r.d.handNo).toBe(3);
});

it.each([false, true])('旧页面先点准备，其他人随后准备，仍不能跨局连击（混合版本 %s）', modern => {
  const { io, run } = fakeIO();
  const r = Room.create('61234', io);
  for (let s = 0; s < 4; s++) r.connect('p' + s, 'P' + s);
  io.rnd = mulberry32(647);
  r.handle('p0', { t: 'start' });
  const next = sanitize({ t: 'next', gid: modern ? r.d.gid : undefined });
  r.handle('p0', { t: 'next' });
  run(10);
  io.rnd = mulberry32(647);
  for (let s = 1; s < 4; s++) r.handle('p' + s, next);
  expect(r.d.stage).toBe('result');
  expect(r.d.handNo).toBe(2);
  run(10);
  r.handle('p0', { t: 'next' });
  expect(r.d.ready[0]).toBe(false);
  run(1000);
  r.handle('p0', { t: 'next' });
  expect(r.d.ready[0]).toBe(true);
});
