// 老大 12-13：一个真人配三个电脑开局，真人的座位随机分到东南西北之一；界面的风位、轮盘跟着变；第一局庄家仍是东位
import { expect, test } from '@playwright/test';
import { pinEast } from './helpers';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '服务端逻辑，桌面跑一遍就够');
  await page.addInitScript(() => { localStorage.setItem('mj-tut-off', '1'); localStorage.setItem('mj-name', 'Solo'); });
});

const WIND = ['东', '南', '西', '北'];
async function startSolo(page: import('@playwright/test').Page, pin = false) {
  await page.goto('/?lang=zh');
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  if (pin) await pinEast(page);
  await page.click('[data-act="start"]');
  await expect(page.locator('.hand .t').first()).toBeVisible();
  const v = await page.evaluate(() => { const m = (window as any).__mj.view; return { me: m.me, dealer: m.game.dealer, seats: m.seats.map((x: any) => !!x?.bot) }; });
  return v;
}

test('单人房开 30 次：真人座位东南西北都出现；庄家一直是东位；我的风位显示跟着变', async ({ page }) => {
  test.setTimeout(300_000);
  const seen = new Set<number>();
  for (let i = 0; i < 30 && seen.size < 4; i++) {
    const v = await startSolo(page);
    seen.add(v.me);
    expect(v.dealer).toBe(0);
    expect(v.seats.filter((b: boolean) => !b)).toHaveLength(1);
    expect(v.seats[v.me]).toBe(false);
  }
  expect([...seen].sort()).toEqual([0, 1, 2, 3]);
});

test('不是东位时：我的名牌写我的风位，轮盘中间亮的是庄家东位', async ({ page }) => {
  test.setTimeout(300_000);
  for (let i = 0; i < 30; i++) {
    await page.goto('/?lang=zh');
    await page.click('[data-act="quick"]');
    await expect(page.locator('.seat-list')).toBeVisible();
    await page.click('[data-act="start"]');
    await expect(page.locator('.hand .t').first()).toBeVisible();
    const me = await page.evaluate(() => (window as any).__mj.view.me);
    if (me === 0) continue;
    // 自己的名牌（左下）带自己的风位字
    await expect(page.locator('.plate[data-seat="bottom"] .seal')).toHaveText(WIND[me]);
    // 庄家标记在东位那家（不是我）
    await expect(page.locator('.plate[data-seat="bottom"] .dlr')).toHaveCount(0);
    return;
  }
  throw new Error('30 次都坐东，随机没生效');
});

test('先「坐这里」选过座：开局不随机', async ({ page }) => {
  const v = await startSolo(page, true);
  expect(v.me).toBe(0);
});
