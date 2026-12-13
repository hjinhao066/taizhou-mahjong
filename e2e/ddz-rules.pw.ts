// 斗地主规则页（DDZ.md 第 1 节）：首页、房间页、牌桌顶栏都能打开，/ddz?rules=1 深链直接开；
// 米黄底深棕字，浅色、深色系统设置下逐字量对比度过 AA；英文页零汉字；打牌中开着规则，状态刷新不跳回顶上、回车不出牌；手机不溢出。
import { expect, test, type Page } from '@playwright/test';
import { contrastIssues } from './contrast';

const fmt = (b: Awaited<ReturnType<typeof contrastIssues>>) => b.map((x) => `${x.ratio}<${x.need} ${x.sel} 「${x.text}」 ${x.fg} on ${x.bg}`).join('\n');
const sheet = (page: Page) => page.locator('.sheet.rules');

async function aa(page: Page, what: string) {
  await page.waitForTimeout(300);
  const bad = await contrastIssues(page, '.sheet.rules');
  expect.soft(bad, `${what} 对比度不达标：\n${fmt(bad)}`).toEqual([]);
}
/** 规则页和所在的顶栏都不横向溢出，关闭键点得到 */
async function fits(page: Page, bar: string) {
  const r = await page.evaluate((bar) => {
    const W = innerWidth;
    const out: string[] = [];
    for (const e of document.querySelectorAll(`${bar} > *, .sheet.rules, .sheet.rules .sh-top > *`)) {
      const b = e.getBoundingClientRect();
      if (b.width && (b.left < -1 || b.right > W + 1)) out.push(`${e.className} ${Math.round(b.left)}–${Math.round(b.right)}`);
    }
    const body = document.querySelector('.rules-body') as HTMLElement | null;
    if (body && body.scrollWidth > body.clientWidth + 1) out.push(`rules-body scrollWidth ${body.scrollWidth} > ${body.clientWidth}`);
    return out;
  }, bar);
  expect(r).toEqual([]);
}
async function quickRoom(page: Page, lang: 'zh' | 'en' = 'zh') {
  await page.goto(`/ddz?lang=${lang}`);
  await page.evaluate(() => localStorage.setItem('mj-name', 'Rules'));
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
}

test('首页：规则按钮打开、关闭键和 Esc 关掉、点遮罩关掉', async ({ page }) => {
  await page.goto('/ddz?lang=zh');
  await page.click('.home .bar [data-act="rules"]');
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page)).toContainText('叫分（默认）');
  await expect(sheet(page)).not.toContainText('本房间');
  await fits(page, '.home .bar');
  await aa(page, '首页规则（浅色）');
  await sheet(page).locator('[data-act="closeOverlay"]').click();
  await expect(sheet(page)).toHaveCount(0);
  await page.click('.home .bar [data-act="rules"]');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await page.click('.home .bar [data-act="rules"]');
  await page.mouse.click(3, page.viewportSize()!.height - 3); // 遮罩
  await expect(sheet(page)).toHaveCount(0);
});

test('键盘：规则页 Tab 在框里转圈、焦点圈深棕看得见、Esc 关掉焦点回到规则键', async ({ page }) => {
  await page.goto('/ddz?lang=zh');
  await page.focus('.home .bar [data-act="rules"]');
  await page.keyboard.press('Enter');
  await expect(sheet(page)).toBeVisible();
  for (let i = 0; i < 7; i++) {
    await page.keyboard.press(i === 3 ? 'Shift+Tab' : 'Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('.sheet.rules')), `第 ${i + 1} 下 Tab 跑出了规则页`).toBe(true);
  }
  await sheet(page).locator('[data-act="closeOverlay"]').focus();
  await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab'); // 用键盘落上去，:focus-visible 才亮
  const ring = await page.evaluate(() => { const cs = getComputedStyle(document.activeElement!); return `${cs.outlineStyle} ${cs.outlineColor}`; });
  expect(ring).toBe('solid rgb(122, 62, 12)');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  expect(await page.evaluate(() => (document.activeElement as HTMLElement)?.dataset.act)).toBe('rules');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`深链 /ddz?rules=1 直接打开，打开后地址栏去掉参数；${scheme} 也是米黄底、过 AA`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/ddz?rules=1&lang=zh');
    await expect(sheet(page)).toBeVisible();
    expect(new URL(page.url()).searchParams.get('rules')).toBeNull();
    const bg = await sheet(page).evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(bg).toBe('rgb(251, 245, 230)');
    await aa(page, `深链规则（${scheme}）`);
    await page.reload();
    await expect(sheet(page)).toHaveCount(0); // 参数去掉了，刷新不再弹
  });
}

test('英文规则页零汉字、过 AA，页内切语言跟着变', async ({ page }) => {
  await page.goto('/ddz?rules=1&lang=en');
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page)).toContainText('Bidding (default)');
  const cjk = await sheet(page).evaluate((e) => (e as HTMLElement).innerText.match(/[　-鿿＀-￯]/g));
  expect(cjk).toBeNull();
  await aa(page, '英文规则');
  await sheet(page).locator('[data-act="lang"]').click();
  await expect(sheet(page)).toContainText('叫分（默认）');
});

test('房间页：顶栏规则按钮，标出本房间用的叫法，房主换成抢地主跟着换', async ({ page }) => {
  await quickRoom(page);
  await page.click('.tbar [data-act="rules"]');
  await expect(sheet(page).locator('h3', { hasText: '叫分（默认）' }).locator('.cur')).toHaveText('本房间');
  await fits(page, '.tbar');
  await aa(page, '房间页规则');
  await page.keyboard.press('Escape');
  await page.click('[data-act="bidMode"][data-v="rob"]');
  await expect(page.locator('[data-act="bidMode"][data-v="rob"]')).toHaveAttribute('aria-checked', 'true');
  await page.click('.tbar [data-act="rules"]');
  await expect(sheet(page).locator('h3', { hasText: '抢地主' }).locator('.cur')).toHaveText('本房间');
  await expect(sheet(page).locator('.cur')).toHaveCount(1);
});

test('带房间号的深链：/ddz?room=…&rules=1 进房间同时打开规则', async ({ page, browser }) => {
  await quickRoom(page);
  const code = (await page.evaluate(() => (window as any).__ddz().view.code)) as string;
  const p2 = await browser.newPage({ viewport: page.viewportSize()! });
  await p2.goto(`/ddz?room=${code}&rules=1&lang=zh`);
  await expect(p2.locator('.seat-list')).toBeVisible();
  await expect(p2.locator('.sheet.rules')).toBeVisible();
  expect(new URL(p2.url()).searchParams.get('room')).toBe(code);
  expect(new URL(p2.url()).searchParams.get('rules')).toBeNull();
  await p2.close();
});

/** 叫地主时轮到自己就叫最高；等到出牌阶段轮到自己 */
async function untilMyPlayTurn(page: Page) {
  await expect.poll(async () => {
    const bid = page.locator('.acts [data-act="bid"]');
    if (await bid.first().isVisible().catch(() => false)) await bid.last().click({ timeout: 1000 }).catch(() => {});
    return page.evaluate(() => { const g = (window as any).__ddz().view?.g; return !!(g && g.phase === 'play' && g.legal); });
  }, { timeout: 90_000, intervals: [200] }).toBe(true);
}

test('牌桌：顶栏打开规则；开着时空格、回车不出牌；托管打牌、状态刷新时不跳回顶上', async ({ page }) => {
  test.setTimeout(150_000);
  await page.addInitScript(() => {
    const w = window as any;
    w.__sent = [];
    const orig = WebSocket.prototype.send;
    WebSocket.prototype.send = function (this: WebSocket, d: any) { if (typeof d === 'string') w.__sent.push(d); return orig.call(this, d); };
  });
  await quickRoom(page);
  await page.click('[data-act="pace"][data-v="fast"]');
  await page.click('[data-act="start"]');
  await expect(page.locator('#hand .cd').first()).toBeVisible();
  await untilMyPlayTurn(page);
  // 手机点击区：360 宽及以上顶栏按钮 44px 宽（复审 R2）
  const bw = await page.locator('.tbar [data-act="rules"]').evaluate((e) => e.getBoundingClientRect().width);
  expect(bw).toBeGreaterThanOrEqual(page.viewportSize()!.width >= 360 ? 44 : 38);
  await fits(page, '.tbar');
  await page.click('.tbar [data-act="rules"]');
  await expect(sheet(page)).toBeVisible();
  await fits(page, '.tbar');
  await aa(page, '牌桌规则');
  // 轮到自己出牌：规则盖着时空格（提示）、回车（出牌）都不该动牌桌
  const before = await page.evaluate(() => (window as any).__sent.length);
  await sheet(page).locator('h2').first().click(); // 焦点挪开关闭键（关闭键上按空格、回车本来就是关掉）
  await page.keyboard.press(' ');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  expect(await page.evaluate((n) => (window as any).__sent.slice(n), before)).toEqual([]);
  expect(await page.evaluate(() => (window as any).__ddz().sel.length)).toBe(0);
  await expect(sheet(page)).toBeVisible();
  await sheet(page).locator('[data-act="closeOverlay"]').click();
  await expect(sheet(page)).toHaveCount(0);
  // 托管：电脑替自己打，状态一直刷新；这时开着规则往下翻，翻到的位置要留住
  await page.locator('.tbar [data-act="auto"]').click();
  await page.click('.tbar [data-act="rules"]');
  const body = sheet(page).locator('.rules-body');
  await body.evaluate((e) => { e.scrollTop = e.scrollHeight / 2; });
  const top = await body.evaluate((e) => e.scrollTop);
  expect(top).toBeGreaterThan(100);
  const snap = () => page.evaluate(() => JSON.stringify((window as any).__ddz().view?.g ?? null));
  const s0 = await snap();
  await page.waitForTimeout(2500);
  expect(await snap(), '2.5 秒里牌桌状态没变，测不到刷新').not.toBe(s0);
  await expect(sheet(page)).toBeVisible();
  expect(Math.abs((await body.evaluate((e) => e.scrollTop)) - top)).toBeLessThan(2);
  await sheet(page).locator('[data-act="closeOverlay"]').click();
  await expect(page.locator('#hand')).toBeVisible();
});

test('320 宽竖屏：首页、房间、牌桌顶栏带规则按钮不溢出，规则页不横滑', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await page.goto('/ddz?lang=zh');
  await page.click('.home .bar [data-act="rules"]');
  await fits(page, '.home .bar');
  await page.keyboard.press('Escape');
  await page.evaluate(() => localStorage.setItem('mj-name', 'Rules'));
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  await page.click('.tbar [data-act="rules"]');
  await fits(page, '.tbar');
  await page.keyboard.press('Escape');
  await page.click('[data-act="pace"][data-v="fast"]');
  await page.click('[data-act="start"]');
  await expect(page.locator('#hand .cd').first()).toBeVisible();
  // 等底牌、倍数出来（顶栏最挤的时候）
  await untilMyPlayTurn(page);
  await expect(page.locator('.tbar .mult')).toBeVisible();
  await fits(page, '.tbar');
  await page.click('.tbar [data-act="rules"]');
  await fits(page, '.tbar');
  await page.close();
});
