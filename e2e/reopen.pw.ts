import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_TIMING } from '../src/engine/config';
import { Room } from '../src/server/room';
import { mulberry32 } from '../src/engine/tiles';
import { fakeIO } from '../test/helpers';
import { doubleTap } from './helpers';

// 只替换传输层和随机种子。浏览器必须收到 Room 主动发回的状态，不能手工推送 view。
async function openTable(page: Page, { first = 1, second = 3175, slowNext = false } = {}) {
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

test('退桌重开遇到起手满贯，直接看结算，下一局能正常出牌', async ({ page }) => {
  const table = await openTable(page);
  await page.click('.top [data-act=leave]');
  await page.click('[data-act=quick]');
  await page.click('[data-act=start]');
  await expect(page.locator('.settle')).toContainText('满贯', { timeout: 3000 });
  await page.click('.settle [data-act=next]');
  await expect(page.locator('.hand .t').first()).toBeVisible();
  await expect(page.locator('.wildtip')).toBeVisible();
  table.playBots();
  await expect(page.locator('.hand .t.can').first()).toBeVisible({ timeout: 3000 });
  await doubleTap(page, '.hand .t.can >> nth=0');
  await expect.poll(() => page.evaluate(() => {
    const v = (window as any).__mj.view;
    return v.game.players[v.me].discards.length;
  }), { timeout: 3000 }).toBe(1);
});

test('掷骰时立即退桌，首页不残留旧桌横幅', async ({ page }) => {
  await openTable(page);
  await expect(page.locator('.callout.k-dice')).toBeVisible();
  await page.click('.top [data-act=leave]');
  await expect(page.locator('[data-act=quick]')).toBeVisible();
  expect(await page.locator('.callout').count()).toBe(0);
});

test('连庄特效等待中退桌，不在首页播放旧桌动画或语音', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  await openTable(page);
  await page.evaluate(() => (window as any).__mjStreakFx(3));
  await page.click('.top [data-act=leave]');
  await page.waitForTimeout(1800);
  expect(errors).toEqual([]);
  expect(await page.locator('.streakfx').count()).toBe(0);
  expect(await page.evaluate(() => (window as any).__mjAudio().asked)).not.toContain('streak-3');
});

test('退桌后才下载完的牌桌语音不会在首页播放', async ({ page }) => {
  let allow!: () => void;
  const gate = new Promise<void>(resolve => { allow = resolve; });
  const clip = /\/voice\/zh\/[^/]+\/p14\.mp3$/;
  await page.route(clip, async route => { await gate; await route.continue(); });
  await openTable(page);
  const requested = page.waitForRequest(clip);
  const response = page.waitForResponse(clip);
  await page.evaluate(() => (window as any).__mjSay(14, 1));
  await requested;
  await page.click('.top [data-act=leave]');
  allow();
  expect((await response).ok()).toBe(true);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).__mjAudio().played)).not.toContain('p14');
});

test('单人局等到作废，原桌重开同一局号照样有开局提示', async ({ page }) => {
  const table = await openTable(page);
  const hand = () => page.evaluate(() => {
    const { gid, handNo, code } = (window as any).__mj.view;
    return { gid, handNo, code };
  });
  const old = await hand();
  await expect(page.locator('.wildtip')).toBeVisible();
  table.idle();
  await expect(page.locator('[data-act=start]')).toBeVisible();
  await expect(page.locator('.wildtip')).toHaveCount(0);
  await page.click('[data-act=start]');
  await expect(page.locator('.hand')).toBeVisible();
  const current = await hand();
  expect(current.code).toBe(old.code);
  expect(current.handNo).toBe(old.handNo);
  expect(current.gid).not.toBe(old.gid);
  await expect.soft(page.locator('.callout.k-dice')).toBeVisible({ timeout: 1200 });
  await expect(page.locator('.wildtip')).toBeVisible({ timeout: 3500 });
});

test('慢回包时连点下一局，也只确认眼前的结算', async ({ page }) => {
  const table = await openTable(page, { first: 3175, slowNext: true });
  const gid = await page.evaluate(() => (window as any).__mj.view.gid);
  await page.locator('.settle [data-act=next]').dblclick({ delay: 20 });
  await expect.poll(() => table.next.length).toBeGreaterThan(0);
  await page.waitForTimeout(200);
  table.release();
  await page.waitForFunction(() => (window as any).__mj.view.handNo >= 2);
  expect(table.next).toEqual([gid]);
  await expect(page.locator('.settle [data-act=next]')).toBeVisible();
});

test('换桌后赖子等新桌自己的开局提示才高亮', async ({ page }) => {
  await openTable(page, { second: 3 });
  await expect(page.locator('.wildtip')).toBeVisible();
  await page.click('.top [data-act=leave]');
  await page.click('[data-act=quick]');
  await page.click('[data-act=start]');
  await expect(page.locator('.callout.k-dice')).toBeVisible();
  const wild = page.locator('.hand .t:has(> .de)').first();
  await expect(wild).toBeVisible();
  expect(await wild.evaluate(el => getComputedStyle(el).animationName)).not.toContain('de-glow');
  await expect(page.locator('.wildtip')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/de-flash/);
});

test('旧桌的加入提醒不跟到新桌', async ({ page }) => {
  const table = await openTable(page, { first: 3175, second: 1 });
  table.join();
  await expect(page.locator('#toast.on')).toContainText('OldTableGuest');
  await page.click('.settle [data-act=leave]');
  await page.click('[data-act=quick]');
  await expect(page.locator('[data-act=start]')).toBeVisible();
  expect(await page.locator('#toast.on').allTextContents()).toEqual([]);
});
