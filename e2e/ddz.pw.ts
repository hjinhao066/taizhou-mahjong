// 斗地主端到端（DDZ.md 4.6）：一人加电脑开一局打完、结算对账；四人两副也打完；手机横屏、竖屏、桌面都不溢出；
// 选了不成牌型的牌点出牌不发消息、提示原因；英文模式牌桌上没有汉字。
import { expect, test, type Page } from '@playwright/test';
import { FOUR_ENABLED } from '../src/games/ddz/rules';

const ddz = (page: Page) => page.evaluate(() => (window as any).__ddz());

async function trackPlays(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    w.__plays = [];
    const orig = WebSocket.prototype.send;
    WebSocket.prototype.send = function (this: WebSocket, d: any) {
      if (typeof d === 'string' && d.includes('"act"')) w.__plays.push(d);
      return orig.call(this, d);
    };
  });
}

async function openRoom(page: Page, mode: 'classic' | 'four', lang: 'zh' | 'en' = 'zh') {
  await page.goto(`/ddz?lang=${lang}`);
  await page.evaluate(() => localStorage.setItem('mj-name', 'Tester'));
  if (mode === 'four') await page.click('[data-act="homeMode"][data-v="four"]');
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  await page.click('[data-act="pace"][data-v="fast"]');
  await page.click('[data-act="start"]');
  await expect(page.locator('#hand .cd').first()).toBeVisible();
}

/** 自己的回合：叫地主点最高的；出牌点「提示」再「出牌」，没有能出的就「不要」。打到结算 */
async function playToEnd(page: Page, timeout = 200_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.locator('.sheet.result').isVisible().catch(() => false)) return;
    const bid = page.locator('.acts [data-act="bid"]');
    if (await bid.first().isVisible().catch(() => false)) {
      await bid.last().click({ timeout: 1000 }).catch(() => {});
      await page.waitForTimeout(100);
      continue;
    }
    const play = page.locator('.acts [data-act="play"]');
    if (await play.isVisible().catch(() => false)) {
      await page.click('.acts [data-act="hint"]', { timeout: 1000 }).catch(() => {});
      await play.click({ timeout: 1000 }).catch(() => {});
      await page.waitForTimeout(120);
      continue;
    }
    const pass = page.locator('.acts [data-act="pass"]');
    if (await pass.isVisible().catch(() => false)) { await pass.click({ timeout: 1000 }).catch(() => {}); await page.waitForTimeout(100); continue; }
    await page.waitForTimeout(100);
  }
  throw new Error('打不完');
}

async function noOverflow(page: Page) {
  const r = await page.evaluate(() => {
    const W = innerWidth, H = innerHeight;
    const bad: string[] = [];
    if (document.documentElement.scrollWidth > W + 1) bad.push('scrollWidth');
    for (const el of document.querySelectorAll<HTMLElement>('#hand .cd, .acts .btn, .plate, .tbar .ib')) {
      const b = el.getBoundingClientRect();
      if (b.width === 0) continue;
      if (b.left < -1 || b.right > W + 1 || b.top < -1 || b.bottom > H + 1) bad.push(el.className + ' ' + Math.round(b.left) + ',' + Math.round(b.top) + ',' + Math.round(b.right) + ',' + Math.round(b.bottom));
    }
    return bad;
  });
  expect(r).toEqual([]);
}

test('经典 3 人：一人加两个电脑打完一局，结算对账，界面不溢出', async ({ page }, info) => {
  await openRoom(page, 'classic');
  await noOverflow(page);
  const v0 = (await ddz(page)).view;
  expect(v0.g.hand.length).toBe(17);
  expect(v0.seats.length).toBe(3);
  await page.screenshot({ path: `test-results/ddz-${info.project.name}-bid.png` });
  // 等到出牌阶段截一张
  await expect.poll(async () => (await ddz(page)).view?.g?.phase, { timeout: 60_000 }).not.toBe('bid').catch(() => {});
  await playToEnd(page);
  const v = (await ddz(page)).view;
  expect(v.stage).toBe('result');
  const r = v.g.result;
  expect(r.money.reduce((a: number, b: number) => a + b, 0)).toBe(0);
  expect(v.seats.map((s: any) => s.score)).toEqual(r.money);
  await expect(page.locator('.sheet.result tbody tr')).toHaveCount(3);
  await page.screenshot({ path: `test-results/ddz-${info.project.name}-result.png` });
  await noOverflow(page);
  // 再来一局：开新的一局
  await page.click('.sheet.result [data-act="next"]');
  await expect.poll(async () => (await ddz(page)).view?.handNo, { timeout: 30_000 }).toBe(2);
});

test('出牌：选不成牌型的牌，点出牌不发消息、提示原因；提示会选上牌', async ({ page }) => {
  await trackPlays(page);
  await openRoom(page, 'classic');
  const end = Date.now() + 200_000;
  // 等到自己先出（叫 3 分多半当地主；没当上就一直不要，等别人都不要轮回来或下一局）
  while (Date.now() < end) {
    if (await page.locator('.sheet.result').isVisible().catch(() => false)) { await page.click('.sheet.result [data-act="next"]', { timeout: 3000 }).catch((e) => console.log('next 点不动', String(e).slice(0, 300))); await page.waitForTimeout(200); continue; }
    const bid = page.locator('.acts [data-act="bid"]');
    if (await bid.first().isVisible().catch(() => false)) { await bid.last().click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(100); continue; }
    const leading = await page.locator('.acts [data-act="play"]').isVisible().catch(() => false) && !(await page.locator('.acts [data-act="pass"]').isVisible().catch(() => false));
    if (leading) break;
    if (await page.locator('.acts [data-act="pass"]').isVisible().catch(() => false)) { await page.click('.acts [data-act="pass"]', { timeout: 3000 }).catch(() => {}); continue; }
    await page.waitForTimeout(100);
  }
  const before = await page.evaluate(() => (window as any).__plays.length);
  // 找两张点数不同、又不是大小王的牌
  const ids: number[] = (await ddz(page)).view.g.hand;
  const rk = (id: number) => { const i = id % 54; return i < 52 ? 3 + (i >> 2) : 16 + (i - 52); };
  const a = ids.find((x) => rk(x) < 15)!;
  const b = ids.find((x) => rk(x) < 15 && Math.abs(rk(x) - rk(a)) >= 2)!;
  // 牌是叠着排的，中间被下一张盖住；点露出来的左上角
  await page.locator(`#hand .cd[data-id="${a}"]`).click({ position: { x: 6, y: 12 } });
  await page.locator(`#hand .cd[data-id="${b}"]`).click({ position: { x: 6, y: 12 } });
  await expect(page.locator('#hand .cd.sel')).toHaveCount(2);
  // 出牌键此时是 aria-disabled（灰着但能点，点了说原因），Playwright 默认不点它
  await expect(page.locator('.acts [data-act="play"]')).toHaveAttribute('aria-disabled', 'true');
  await page.locator('.acts [data-act="play"]').click({ force: true });
  await expect(page.locator('.toast')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__plays.length)).toBe(before);
  // 点空白清掉选择，再点提示：选上一组能出的牌
  await page.click('[data-act="hint"]');
  const sel = await page.locator('#hand .cd.sel').count();
  expect(sel).toBeGreaterThan(0);
  await page.click('.acts [data-act="play"]');
  await expect.poll(() => page.evaluate(() => (window as any).__plays.length)).toBe(before + 1);
});

test('四人两副：25 张起手、底牌 8 张，打完一局结算对账', async ({ page }, info) => {
  // 四人局先关着（老大 12-13：先只上经典 3 人）；打开 rules.ts 的 FOUR_ENABLED 再跑
  test.skip(!FOUR_ENABLED, '四人局未开放');
  await openRoom(page, 'four');
  const v0 = (await ddz(page)).view;
  expect(v0.g.hand.length).toBe(25);
  expect(v0.g.counts).toEqual([25, 25, 25, 25]);
  await noOverflow(page);
  await page.screenshot({ path: `test-results/ddz4-${info.project.name}-start.png` });
  await playToEnd(page, 300_000);
  const v = (await ddz(page)).view;
  expect(v.g.result.money.reduce((a: number, b: number) => a + b, 0)).toBe(0);
  await expect(page.locator('.sheet.result tbody tr')).toHaveCount(4);
  await page.screenshot({ path: `test-results/ddz4-${info.project.name}-result.png` });
});

test('四人局关着时首页和大厅都没有「四人」选项', async ({ page }) => {
  test.skip(FOUR_ENABLED, '四人局已开放');
  await page.goto('/ddz');
  await page.evaluate(() => localStorage.setItem('mj-name', 'Tester'));
  await expect(page.locator('[data-act="quick"]')).toBeVisible();
  await expect(page.locator('[data-v="four"]')).toHaveCount(0);
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  await expect(page.locator('[data-v="four"]')).toHaveCount(0);
  await expect(page.locator('.seat-list > li')).toHaveCount(3);
});

test('320 宽的小手机竖屏：叫分四个键、地主 20 张都不溢出', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-portrait', '只在竖屏跑');
  await page.setViewportSize({ width: 320, height: 640 });
  // 要轮到我叫分才看得到四个叫分键；电脑先叫了 3 分就换一桌再来
  let sawBid = false;
  for (let tries = 0; tries < 8 && !sawBid; tries++) {
    await openRoom(page, 'classic');
    await noOverflow(page);
    for (let i = 0; i < 100; i++) {
      const v = (await ddz(page)).view;
      if (v.g.phase !== 'bid') break;
      const bid = page.locator('.acts [data-act="bid"]');
      if (await bid.first().isVisible().catch(() => false)) {
        if (!sawBid) { await noOverflow(page); sawBid = true; }
        await bid.last().click({ timeout: 3000 }).catch(() => {});
      }
      await page.waitForTimeout(100);
    }
  }
  expect(sawBid).toBe(true);
  await noOverflow(page);
  await page.screenshot({ path: `test-results/ddz-320-${info.project.name}.png` });
});

test('英文模式：首页、大厅、牌桌没有汉字', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mj-lang', 'en'));
  await page.goto('/ddz?lang=en');
  // 唯一允许的汉字：首页切语言按钮写的「中文」（按钮写要切到的语言，和麻将首页一样）
  const cjk = () => page.evaluate(() => {
    const b = document.body.cloneNode(true) as HTMLElement;
    b.querySelectorAll('[data-act="homeLang"] span[lang="zh"]').forEach((e) => e.remove());
    document.body.appendChild(b); b.style.cssText = 'position:absolute;left:-99999px';
    const txt = b.innerText; b.remove();
    return (txt.match(/[㐀-鿿]/g) ?? []).join('');
  });
  await page.evaluate(() => localStorage.setItem('mj-name', 'Tester'));
  await page.reload();
  expect(await cjk()).toBe('');
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  expect(await cjk()).toBe('');
  await page.click('[data-act="start"]');
  await expect(page.locator('#hand .cd').first()).toBeVisible();
  expect(await cjk()).toBe('');
});

test('麻将首页能切到斗地主，斗地主房间号在麻将首页加入会跳过去', async ({ page }) => {
  await page.goto('/ddz?lang=zh');
  await page.evaluate(() => localStorage.setItem('mj-name', 'Tester'));
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  const code = (await ddz(page)).view.code;
  await page.goto('/?lang=zh');
  await expect(page.locator('.games a[href="/ddz"]')).toBeVisible();
  await page.goto('/?room=' + code);
  await page.waitForURL(/\/ddz\?room=/);
  await expect(page.locator('.seat-list')).toBeVisible();
});
