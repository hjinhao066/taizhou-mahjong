import { expect, it } from 'vitest';
import { mulberry32 } from '../src/engine/tiles';
import { Room } from '../src/server/room';
import { cueOf } from '../src/client/turncue-core';
import { fakeIO } from './helpers';

it.each([[1, 3175], [4, 647]])('新桌 %i 人开局即满贯，玩家和观众各收到一次结算，下一局仍能开', (humans, seed) => {
  const { io, log } = fakeIO();
  const room = Room.create('12345', io);
  const players = Array.from({ length: humans }, (_, i) => 'user' + i);
  players.forEach((id, i) => room.connect(id, 'P' + i));
  if (humans === 1) room.d.picked = [players[0]]; // 固定东位，不让抽座改变满贯牌序
  io.rnd = mulberry32(seed);
  log.length = 0;
  expect(room.handle(players[0], { t: 'start' })).toBeNull();
  expect(room.d.game?.p[1].flowers).toHaveLength(4);
  expect(room.d.history).toMatchObject([{ no: 1, how: 'manguan', winner: 1 }]);
  const states = log.filter(({ m }) => m.t === 'state');
  expect(states.map(({ to }) => to)).toEqual([...players, '@watch']);
  for (const { m } of states) {
    expect(m).toMatchObject({ stage: 'result', handNo: 1, game: { result: { how: 'manguan' } } });
  }
  for (const id of players) room.handle(id, { t: 'next' });
  expect(room.d.stage).toBe('playing');
  expect(room.d.handNo).toBe(2);
  expect(room.d.history).toHaveLength(1);
});

it('原桌重发一副牌时提示新回合，同一副牌重连不重复提醒', () => {
  const { io, run } = fakeIO();
  const room = Room.create('12345', io);
  room.connect('user0', 'Ix');
  room.d.picked = ['user0']; // 两次都从同一座位观察提示
  const start = () => {
    io.rnd = mulberry32(1);
    room.handle('user0', { t: 'start' });
    return room.view(0);
  };
  const first = start();
  run(room.timing.voidMs + 1);
  expect(room.d.stage).toBe('lobby');
  const second = start();
  expect(second.handNo).toBe(first.handNo);
  expect(second.gid).not.toBe(first.gid);
  const cue = cueOf(second, false);
  expect(cue.kind).toBe('play');
  expect(cue.key).not.toBe(cueOf(first, false).key);
  room.connect('user0', 'Ix');
  expect(cueOf(room.view(0), false).key).toBe(cue.key);
});
