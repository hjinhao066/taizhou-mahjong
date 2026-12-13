import { expect, test } from '@playwright/test';
import { doubleTap } from './helpers';
import { openTable } from './seeded-table';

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
