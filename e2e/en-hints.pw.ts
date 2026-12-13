// -27 给老外看牌（老大 12-13）：英文角标默认开、能关；悬停 / 长按看全名；第一次进英文房间弹一次牌面图例；
// 吃碰杠胡按钮下面一句小解释
import { expect, test, type Page } from '@playwright/test';
import { doubleTap, roomWithBots, waitMyTurn } from './helpers';

const LABEL = /^([1-9][CBD]|E|S|W|N|Red|Grn|Wht)$/;
const FULL = /^([1-9] of (Characters|Bamboo|Dots)|East|South|West|North|(Red|Green|White) Dragon)$/;

test.describe('图例', () => {
  test.use({ storageState: { cookies: [], origins: [] } }); // 全局默认关了图例，这里要看它弹
  test('英文第一次进房间弹一次图例；这个标签页不再弹；勾了 Don\'t show again 新标签页也不弹；设置里能打开', async ({ page, context }) => {
    await page.addInitScript(() => { localStorage.setItem('mj-tut-off', '1'); localStorage.setItem('mj-name', 'Lg'); });
    await page.goto('/?lang=en');
    await page.click('[data-act="quick"]');
    const sheet = page.locator('.legend-sheet');
    await expect(sheet).toBeVisible();
    // 十种牌 + 得，各有角标和说明；箭牌带中文含义小注，风牌不带 wind
    await expect(sheet.locator('.lg-row')).toHaveCount(11);
    await expect(sheet).toContainText('中 (zhōng) — center');
    await expect(sheet).toContainText('发 (fā) — fortune');
    await expect(sheet).toContainText('白 (bái) — white');
    await expect(sheet).not.toContainText(/wind/i);
    // 「Got it」和勾选框不用滚就点得到，整个弹窗不出屏
    const vp = page.viewportSize()!;
    for (const sel of ['.legend-sheet .sh-foot .btn', '.legend-sheet [data-legend-off]', '.legend-sheet [data-act="closeOverlay"]']) {
      const b = (await page.locator(sel).first().boundingBox())!;
      expect(b.y >= 0 && b.y + b.height <= vp.height && b.x >= 0 && b.x + b.width <= vp.width, sel).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.click('.legend-sheet .sh-foot [data-act="closeOverlay"]');
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('.seat-list')).toBeVisible();
    // 同一个标签页刷新：不再弹
    await page.reload();
    await expect(page.locator('.seat-list')).toBeVisible();
    await page.waitForTimeout(600);
    await expect(sheet).toHaveCount(0);
    // 新标签页没勾：还会弹；勾上不再提示
    const p2 = await context.newPage();
    await p2.goto(page.url());
    await expect(p2.locator('.legend-sheet')).toBeVisible();
    await p2.locator('.legend-sheet [data-legend-off]').check();
    await p2.click('.legend-sheet .sh-foot [data-act="closeOverlay"]');
    const p3 = await context.newPage();
    await p3.goto('/?lang=en'); // 自己新开一间（进别人的房间没有「开始」）
    await p3.click('[data-act="quick"]');
    await expect(p3.locator('.seat-list')).toBeVisible();
    await p3.waitForTimeout(600);
    await expect(p3.locator('.legend-sheet')).toHaveCount(0);
    // 开打以后从设置里打开
    await p3.click('[data-act="start"]');
    if (vp.height > vp.width && vp.width < 600) await p3.click('[data-act="keepPortrait"]');
    await expect(p3.locator('.hand .t').first()).toBeVisible();
    await p3.locator('.top [data-act="settings"]').click();
    await p3.click('.set-panel [data-act="legendOpen"]');
    await expect(p3.locator('.legend-sheet')).toBeVisible();
    await expect(p3.locator('.legend-sheet [data-legend-off]')).toBeChecked();
  });
  test('自动弹的图例开着时房主开打：图例收起，不挡出牌', async ({ page, context }) => {
    await page.addInitScript(() => { localStorage.setItem('mj-tut-off', '1'); localStorage.setItem('mj-name', 'Host'); localStorage.setItem('mj-legend-off', '1'); });
    await page.goto('/?lang=en');
    await page.click('[data-act="quick"]');
    await expect(page.locator('.seat-list')).toBeVisible();
    const guest = await context.browser()!.newContext({ viewport: page.viewportSize()!, storageState: { cookies: [], origins: [] } });
    const g = await guest.newPage();
    await g.addInitScript(() => { localStorage.setItem('mj-tut-off', '1'); localStorage.setItem('mj-name', 'Guest'); });
    await g.goto(page.url());
    await expect(g.locator('.legend-sheet')).toBeVisible();
    await page.click('[data-act="start"]');
    await expect(g.locator('.hand .t').first()).toBeAttached({ timeout: 20_000 });
    await expect(g.locator('.legend-sheet')).toHaveCount(0);
    await guest.close();
  });
  test('中文不弹图例', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
    await page.goto('/?lang=zh');
    await page.click('[data-act="quick"]');
    await expect(page.locator('.seat-list')).toBeVisible();
    await page.waitForTimeout(600);
    await expect(page.locator('.legend-sheet')).toHaveCount(0);
  });
});

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1')); });

async function labels(page: Page) {
  return page.locator('.hand .t').evaluateAll((ts) => ts.map((t) => ({ tl: t.querySelector('.tl')?.textContent ?? null, title: t.getAttribute('title'), name: (t as HTMLElement).dataset.name ?? null })));
}

test('英文：手牌角标默认开（5C / 7B / E / Red…），悬停看全名；设置里 Show tile labels 能关', async ({ page }) => {
  await roomWithBots(page, 'en');
  const ls = await labels(page);
  expect(ls.length).toBeGreaterThan(10);
  for (const x of ls) { expect(x.tl).toMatch(LABEL); expect(x.title).toMatch(FULL); expect(x.name).toBe(x.title); }
  // 角标在牌面左上角、整个在牌里
  const inside = await page.locator('.hand .t').first().evaluate((t) => { const a = t.getBoundingClientRect(), b = t.querySelector('.tl')!.getBoundingClientRect(); return b.left >= a.left && b.top >= a.top && b.right <= a.left + a.width / 2 + 4 && b.bottom <= a.top + a.height / 2; });
  expect(inside).toBe(true);
  // 别家打出的牌、副露也有角标
  await page.locator('.top [data-act="settings"]').click();
  const box = page.locator('.set-panel [data-tlabel]');
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(page.locator('.hand .t .tl')).toHaveCount(0);
  await expect(page.locator('.hand .t').first()).toHaveAttribute('title', FULL); // 关了角标，悬停全名还在
  await box.check();
  await expect(page.locator('.hand .t .tl').first()).toBeVisible();
});

test('中文：角标默认关，打开以后显示；不出英文悬停全名', async ({ page }) => {
  await roomWithBots(page, 'zh');
  await expect(page.locator('.hand .t .tl')).toHaveCount(0);
  expect((await labels(page)).every((x) => x.title === null)).toBe(true);
  await page.locator('.top [data-act="settings"]').click();
  await expect(page.locator('.set-panel')).toContainText('牌角显示英文角标');
  await page.locator('.set-panel [data-tlabel]').check();
  for (const x of await labels(page)) expect(x.tl).toMatch(LABEL);
  // 中文的开关和英文的分开记
  await page.goto('/?lang=en');
  expect(await page.evaluate(() => localStorage.getItem('mj-tlabel-en'))).toBeNull();
});

test('触屏长按牌河里的牌：冒出全名小气泡；拖动、点一下不冒；手牌长按是预打，不冒', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', '桌面用鼠标悬停 title');
  await roomWithBots(page, 'en');
  // 我是庄家：先打一张，牌河里才有牌
  expect(await waitMyTurn(page)).toBe(true);
  const legal: number[] = await page.evaluate(() => (window as any).__mj.view.game.legal.discard);
  await doubleTap(page, `.hand .t[data-id="${legal[legal.length - 1]}"]`);
  const t = page.locator('.river .t[data-name]').first();
  await expect(t).toBeVisible({ timeout: 30_000 });
  const { name, at } = await t.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const at = { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
    const name = el.getAttribute('data-name')!;
    el.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', isPrimary: true, bubbles: true, ...at }));
    // 电脑可能在 450ms 内吃碰，按下时的节点就消失了。固定复现这个时序。
    el.replaceWith(el.cloneNode(true));
    return { name, at };
  });
  await page.waitForTimeout(700);
  await expect(page.locator('.tname')).toHaveText(name);
  await t.dispatchEvent('pointerup', { pointerType: 'touch', bubbles: true });
  await expect(page.locator('.tname')).toHaveCount(0, { timeout: 3000 });
  // 点一下（没按够）不冒
  await t.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true, bubbles: true, ...at });
  await page.waitForTimeout(150);
  await t.dispatchEvent('pointerup', { pointerType: 'touch', bubbles: true });
  await page.waitForTimeout(600);
  await expect(page.locator('.tname')).toHaveCount(0);
  // 按下以后拖开 20px 不冒
  await t.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true, bubbles: true, ...at });
  await page.evaluate(([x, y]) => document.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'touch', clientX: x + 20, clientY: y, bubbles: true })), [at.clientX, at.clientY]);
  await page.waitForTimeout(700);
  await expect(page.locator('.tname')).toHaveCount(0);
  await t.dispatchEvent('pointerup', { pointerType: 'touch', bubbles: true });
  // 手牌：不冒
  const h = page.locator('.hand .t').nth(2);
  await h.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true, bubbles: true });
  await page.waitForTimeout(700);
  await expect(page.locator('.tname')).toHaveCount(0);
  await h.dispatchEvent('pointerup', { pointerType: 'touch', bubbles: true });
});

test('英文吃碰胡按钮下面有一句小解释，悬停整句；中文没有', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    // 手动操作时才会展示胡牌按钮，默认自动胡另有回归覆盖。
    localStorage.setItem('mj-auto-hu', '0');
    w.__hold = false; w.__fake = false;
    const send0 = WebSocket.prototype.send;
    WebSocket.prototype.send = function (this: WebSocket, d: any) { if (w.__hold && typeof d === 'string' && d.includes('"act"')) return; return send0.call(this, d); };
    const Orig = WebSocket;
    class W extends Orig {
      constructor(u: string | URL, p?: string | string[]) { super(u, p); w.__ws = this; this.addEventListener('message', (e) => { try { const m = JSON.parse(String(e.data)); if (m.t === 'state') w.__last = m; } catch { /* 不是 JSON */ } }); }
      set onmessage(fn: any) { super.onmessage = (e: MessageEvent) => { if (w.__hold && !w.__fake) return; fn(e); }; }
      get onmessage() { return super.onmessage; }
    }
    (window as any).WebSocket = W;
  });
  for (const lang of ['en', 'zh'] as const) {
    await roomWithBots(page, lang);
    expect(await waitMyTurn(page)).toBe(true);
    await page.evaluate(() => {
      const w = window as any;
      w.__hold = true;
      const m = structuredClone(w.__last);
      const g = m.game, me = m.me, left = (me + 3) % 4;
      const id = (k: number, i = 0) => k * 4 + i;
      const hand = [id(0), id(1), id(2, 1), id(2, 2), id(3), id(15), id(16), id(17), id(18), id(19), id(20), id(26), id(26, 1), id(31), id(32), id(33)];
      g.players[me].hand = hand; g.players[me].handCount = hand.length; g.players[me].melds = [];
      g.phase = 'claim'; g.turn = left; g.drawn = -1; g.discard = { seat: left, tile: id(2, 3) }; g.deKind = 8; g.seq += 1;
      g.legal = { discard: [], hu: false, gangs: [], claim: { hu: true, peng: true, gang: false, chi: [[id(0), id(1)]] }, responded: false };
      g.waiting = [me]; g.deadline = 15000;
      w.__fake = true; w.__ws.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(m) })); w.__fake = false;
    });
    await expect(page.locator('.actions [data-act="chi"]')).toBeVisible();
    if (lang === 'zh') { await expect(page.locator('.abw .en.hint')).toHaveCount(0); break; }
    const hint = (a: string) => page.locator(`.abw:has([data-act="${a}"]) .en.hint`);
    await expect(hint('chi')).toHaveText('make a run');
    await expect(hint('peng')).toHaveText('3 of a kind');
    await expect(hint('hu')).toHaveText('win the hand');
    await expect(page.locator('.actions [data-act="chi"]')).toHaveAttribute('title', /^Chow: take this tile to make a run/);
    await expect(page.locator('.actions [data-act="peng"]')).toHaveAttribute('title', /^Pung:/);
    await expect(page.locator('.actions [data-act="hu"]')).toHaveAttribute('title', /^Win:/);
    // 出牌提示的定位不能把按钮下的解释挤成一条细缝，也不能盖住手牌。
    const clipped = await page.locator('.abw .en.hint').evaluateAll((els) => {
      const top = Math.min(...Array.from(document.querySelectorAll('.hand .t'), el => el.getBoundingClientRect().top));
      return els.filter(el => el.clientHeight < el.scrollHeight || el.clientWidth < el.scrollWidth ||
        el.getBoundingClientRect().bottom > top).map(el => el.textContent);
    });
    expect(clipped).toEqual([]);
    // 小字整个在屏幕里、互不重叠，也不压在按钮上
    const vp = page.viewportSize()!;
    const boxes = await page.locator('.abw .en.hint, .actions .ab').evaluateAll((es) => es.map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, h: e.classList.contains('hint') }; }));
    for (const a of boxes) expect(a.x >= 0 && a.y >= 0 && a.r <= vp.width && a.b <= vp.height, JSON.stringify(a)).toBe(true);
    for (const a of boxes) for (const b of boxes) if (a !== b && (a.h || b.h)) expect(a.r <= b.x + 1 || b.r <= a.x + 1 || a.b <= b.y + 1 || b.b <= a.y + 1, `${JSON.stringify(a)} ${JSON.stringify(b)}`).toBe(true);
    await page.screenshot({ path: test.info().outputPath(`hints-${lang}.png`) });
    await page.evaluate(() => { (window as any).__hold = false; });
  }
});
