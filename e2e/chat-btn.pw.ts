// 老大 12-12：快捷语按钮从顶栏挪到左下角自己的名牌旁边；面板从按钮往上展开，不挡手牌、不挡「轮到你出牌」
import { expect, test, type Page } from '@playwright/test';
import { roomWithBots, waitMyTurn } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('mj-tut-off', '1'); localStorage.setItem('mj-hint-off', '1'); });
});

type Box = { x: number; y: number; width: number; height: number };
const hit = (a: Box | null, b: Box | null) => !!a && !!b && Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;
const boxes = (page: Page, sel: string) => page.locator(sel).evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent !== null || getComputedStyle(e).position === 'fixed').map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; }));

test('快捷语按钮在左下角名牌旁、顶栏没有；面板在视口内、不挡手牌和提示条', async ({ page }, info) => {
  await roomWithBots(page);
  expect(await waitMyTurn(page)).toBe(true);
  const vp = page.viewportSize()!;
  await expect(page.locator('.top .icons [data-act="chat"]')).toHaveCount(0);
  const btn = page.locator('.me .chatb');
  await expect(btn).toHaveCount(1);
  const b = (await btn.boundingBox())!;
  expect(b.width).toBeGreaterThanOrEqual(44);
  expect(b.height).toBeGreaterThanOrEqual(44);
  expect(b.x + b.width / 2, '在左边').toBeLessThan(vp.width * 0.6);
  expect(b.y + b.height / 2, '在下面').toBeGreaterThan(vp.height * 0.6);
  // 紧挨着自己的名牌
  const plate = (await page.locator('.me .plate').boundingBox())!;
  expect(b.x - (plate.x + plate.width)).toBeLessThanOrEqual(8);
  // 不压手牌、花、亮牌、操作条
  for (const t of await boxes(page, '.me .hand .t, .me .fl, .me .melds .t, .actions .ab')) expect(hit(b, t), '按钮压到了别的东西').toBe(false);

  await btn.click();
  await expect(page.locator('.chat-panel')).toBeVisible();
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
  const p = (await page.locator('.chat-panel').boundingBox())!;
  expect(p.x >= 0 && p.y >= 0 && p.x + p.width <= vp.width + 0.5 && p.y + p.height <= vp.height + 0.5, '面板在视口内').toBe(true);
  for (const t of await boxes(page, '.me .hand .t')) expect(hit(p, t), '面板挡手牌').toBe(false);
  expect(hit(p, b), '面板挡按钮').toBe(false);
  const cue = page.locator('#turncue');
  if (await cue.isVisible()) expect(hit(p, await cue.boundingBox()), '面板挡「轮到你出牌」').toBe(false);
  await page.screenshot({ path: info.outputPath(`chat-${info.project.name}.png`) });
  if (process.env.TURN_CUE_SHOTS) await page.screenshot({ path: `${process.env.TURN_CUE_SHOTS}/chat-e2e-${info.project.name}.png` });
  // 发一句：面板收起
  await page.locator('.chat-panel [data-act="say"]').first().click();
  await expect(page.locator('.chat-panel')).toHaveCount(0);
});

test('观战的人没有快捷语按钮', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'desktop', '桌面跑一次就够');
  await roomWithBots(page);
  const code = await page.evaluate(() => (window as any).__mj.view.code);
  const w = await (await browser.newContext({ viewport: { width: 1366, height: 820 } })).newPage();
  await w.goto(`/?room=${code}&watch=1`);
  await expect(w.locator('.hand .t').first()).toBeVisible();
  await expect(w.locator('[data-act="chat"]')).toHaveCount(0);
});
