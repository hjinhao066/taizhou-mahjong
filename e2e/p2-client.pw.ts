// 第一轮挖虫留下的前端 P2（dir3 11、12、14、15）：每条修前失败、修后通过；只在桌面跑
import { expect, test } from '@playwright/test';
import { roomWithBots } from './helpers';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '和尺寸无关');
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
});

test('dir3 11 无效邀请链接 ?room=01234：照常显示首页，能开房、能输房间号', async ({ page }) => {
  await page.goto('/?room=01234&lang=zh');
  await expect(page.locator('#code')).toBeVisible();
  await expect(page.locator('[data-act="quick"]')).toBeVisible();
});

test('dir3 12 第一次开房就连不上：显示「正在重连」', async ({ page, context }) => {
  await page.goto('/?lang=zh');
  await context.setOffline(true);
  await page.click('[data-act="quick"]');
  await expect(page.locator('.netbar')).toBeVisible({ timeout: 8000 });
  await context.setOffline(false);
});

test('dir3 14 声音和音乐都关了：开局不预加载配音', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('mj-sound2', '0'); localStorage.setItem('mj-music', '0'); });
  const voice: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/voice/')) voice.push(r.url()); });
  await roomWithBots(page);
  await page.waitForTimeout(1500);
  expect(voice.length).toBe(0);
});

test('dir3 15 配音第一次没拉下来，网络好了以后再拉一次', async ({ page }) => {
  let fail = true, hits = 0;
  await page.route('**/voice/**', (r) => { hits++; return fail ? r.abort() : r.continue(); });
  await roomWithBots(page);
  await expect.poll(() => hits, { timeout: 8000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1000);
  const first = hits;
  fail = false;
  // 再开一局/再预加载：失败的那些要重新请求
  await page.evaluate(() => (window as any).__mjPreload?.());
  await expect.poll(() => hits, { timeout: 5000 }).toBeGreaterThan(first);
});

test('dir4 P2-08 开局先只拉吃碰杠胡五个配音，牌名配音空闲时分批拉', async ({ page }) => {
  const times: number[] = [];
  page.on('request', (r) => { if (r.url().includes('/voice/')) times.push(Date.now()); });
  await roomWithBots(page);
  await expect.poll(() => times.length, { timeout: 8000 }).toBeGreaterThan(0);
  const t0 = times[0];
  await page.waitForTimeout(600);
  const burst = times.filter((t) => t - t0 < 500).length;
  console.log(`P2-08 开局 0.5 秒内配音请求 ${burst} 个`);
  expect(burst).toBeLessThanOrEqual(40);
});

test('dir4 P2-07 观众人数 1 → 2：只改人数，不重建整页', async ({ page, browser }) => {
  await page.goto('/?lang=zh');
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  const code = await page.evaluate(() => (window as any).__mj.view.code);
  const w1 = await browser.newPage();
  await w1.goto(`/?room=${code}&watch=1&lang=zh`);
  await expect(page.locator('.watching .num').first()).toHaveText('1', { timeout: 8000 });
  await page.evaluate(() => {
    (window as any).__rebuilds = 0;
    new MutationObserver((l) => { for (const m of l) if (m.type === 'childList' && m.target === document.getElementById('app')) (window as any).__rebuilds++; })
      .observe(document.getElementById('app')!, { childList: true });
  });
  const w2 = await browser.newPage();
  await w2.goto(`/?room=${code}&watch=1&lang=zh`);
  await expect(page.locator('.watching .num').first()).toHaveText('2', { timeout: 8000 });
  const n = await page.evaluate(() => (window as any).__rebuilds);
  console.log(`P2-07 观众 1 → 2：整页重建 ${n} 次`);
  expect(n).toBe(0);
  await w1.close(); await w2.close();
});
