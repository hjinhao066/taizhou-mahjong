import { expect, type Page } from '@playwright/test';
import { DEFAULT_TIMING } from '../src/engine/config';
import { Room } from '../src/server/room';
import { mulberry32 } from '../src/engine/tiles';
import { fakeIO } from '../test/helpers';

// 只替换传输层和随机种子。浏览器必须收到 Room 主动发回的状态，不能手工推送 view。
export async function openTable(page: Page, { first = 1, second = 3175, slowNext = false } = {}) {
  const next: string[] = [];
  const replies: (() => void)[] = [];
  let join!: () => void;
  let tables = 0;
  let advance!: (ms: number) => void;
  await page.routeWebSocket(/\/ws\?/, socket => {
    const { io, run } = fakeIO();
    advance = run;
    io.watchers = () => 0;
    io.send = (pid, data) => {
      if (pid !== 'user0') return;
      if (slowNext && next.length) replies.push(() => socket.send(data));
      else socket.send(data);
    };
    const room = Room.create(String(60000 + ++tables), io);
    join = () => room.connect('friend', 'OldTableGuest');
    // 固定牌序以东位玩家为基准。单人开局若另抽座位，会抢先消耗洗牌的随机数。
    room.d.picked = ['user0'];
    socket.onMessage(data => {
      if (data === 'ping') return socket.send('pong');
      const m = JSON.parse(String(data));
      if (m.t === 'start') io.rnd = mulberry32(tables === 2 ? second : first);
      if (slowNext && m.t === 'next') {
        next.push(m.gid);
        io.rnd = mulberry32(next.length === 1 ? 647 : 1);
      }
      room.handle('user0', m);
    });
    room.connect('user0', 'Ix');
  });
  await page.addInitScript(() => {
    localStorage.setItem('mj-tut-off', '1');
    localStorage.setItem('mj-name', 'Ix');
  });
  await page.goto('/?lang=zh');
  await page.click('[data-act=quick]');
  await page.click('[data-act=start]');
  const vp = page.viewportSize()!;
  if (vp.width < 600 && vp.height > vp.width) await page.click('[data-act=keepPortrait]');
  await expect(page.locator(first === 3175 ? '.settle' : '.hand')).toBeVisible();
  page.on('dialog', d => d.accept());
  return {
    idle: () => advance(DEFAULT_TIMING.voidMs + 1), join: () => join(), next,
    playBots: () => advance(30_000),
    release: () => replies.splice(0).forEach(send => send()),
  };
}
