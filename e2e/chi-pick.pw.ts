// 老大 12-12：吃牌自己选拿哪两张。在真实牌局里冻住服务器推送，造一个「上家打出三萬、手里 12m 24m 45m」的吃碰阶段，
// 看提示条、选择弹层、键盘，以及发给服务器的是不是选中的那一组
import { expect, test, type Page } from '@playwright/test';
import { roomWithBots, waitMyTurn } from './helpers';

test.beforeEach(async ({ page }, info) => {
  await page.addInitScript(() => {
    localStorage.setItem('mj-tut-off', '1');
    const w = window as any;
    w.__hold = false; w.__fake = false; w.__acts = [];
    const send0 = WebSocket.prototype.send;
    WebSocket.prototype.send = function (this: WebSocket, d: any) {
      if (typeof d === 'string' && d.includes('"act"')) w.__acts.push(JSON.parse(d).a);
      if (w.__hold && typeof d === 'string' && d.includes('"act"')) return; // 造出来的局面：动作不真发
      return send0.call(this, d);
    };
    const Orig = WebSocket;
    class W extends Orig {
      constructor(u: string | URL, p?: string | string[]) { super(u, p); w.__ws = this; this.addEventListener('message', (e) => { try { const m = JSON.parse(String(e.data)); if (m.t === 'state') w.__last ??= m, (w.__last = w.__fake ? w.__last : m); } catch { /* ping */ } }); }
      set onmessage(fn: any) { super.onmessage = (e: MessageEvent) => { if (w.__hold && !w.__fake) return; fn(e); }; }
      get onmessage() { return super.onmessage; }
    }
    (window as any).WebSocket = W;
  });
});

/** 冻住推送，造吃碰阶段；chiN 种吃法 */
async function claimState(page: Page, chiN: 1 | 3) {
  await page.evaluate((n) => {
    const w = window as any;
    w.__hold = true;
    const m = structuredClone(w.__last);
    const g = m.game, me = m.me, left = (me + 3) % 4;
    const id = (k: number, i = 0) => k * 4 + i;
    const hand = [id(0), id(1), id(1, 1), id(3), id(3, 1), id(4), id(15), id(16), id(17), id(18), id(19), id(20), id(26), id(26, 1), id(31), id(32)];
    g.players[me].hand = hand; g.players[me].handCount = hand.length; g.players[me].melds = [];
    g.phase = 'claim'; g.turn = left; g.drawn = -1;
    g.discard = { seat: left, tile: id(2, 3) };
    g.deKind = 8; g.seq += 1;
    const pairs = [[id(0), id(1)], [id(1, 1), id(3)], [id(3, 1), id(4)]];
    g.legal = { discard: [], hu: false, gangs: [], claim: { hu: false, peng: false, gang: false, chi: n === 1 ? [pairs[2]] : pairs }, responded: false };
    g.waiting = [me]; g.deadline = 15000;
    w.__fake = true; w.__ws.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(m) })); w.__fake = false;
  }, chiN);
}
const acts = (page: Page) => page.evaluate(() => (window as any).__acts.filter((a: any) => a.type === 'chi'));
const pairAt = (page: Page, i: number) => page.evaluate((i) => (window as any).__mj.view.game.legal.claim.chi[i], i);

for (const lang of ['zh', 'en'] as const) {
  test(`多种吃法：点吃弹出 3 种、被吃的那张高亮、手里两张跟着亮；再点吃不会自动吃；返回、键盘 1/2/3、Esc（${lang}）`, async ({ page }) => {
    await roomWithBots(page, lang);
    expect(await waitMyTurn(page)).toBe(true);
    await claimState(page, 3);
    // 牌名换成牌面小图（12-13），图的 alt 是牌名：读屏读出来还是「上家打出 三万」
    await expect(page.locator('.claim-note')).toHaveText(lang === 'zh' ? '上家打出' : /^Left player discarded( ?3C)?$/); // 英文牌面带角标 3C（-27）
    await expect(page.locator('.claim-note .t img')).toHaveAttribute('alt', lang === 'zh' ? '三万' : '3C');
    expect(await page.locator('.claim-note').evaluate((e) => [...e.childNodes].map((n) => n.nodeType === 3 ? n.textContent : (n as Element).querySelector('img')?.alt ?? '').join('').replace(/\s+/g, ' ').trim())).toBe(lang === 'zh' ? '上家打出 三万' : 'Left player discarded 3C');
    await page.click('.actions [data-act="chi"]');
    const pick = page.locator('.chi-pick');
    await expect(pick).toBeVisible();
    await expect(pick.locator('button[data-i]')).toHaveCount(3);
    // 弹层整个在屏幕里（原来 .pop 是 fixed，弹层跑到屏幕上面看不见，点第二下吃就直接吃了第一种）
    const vp = page.viewportSize()!;
    for (const sel of ['.chi-pick', '.claim-note', '.actions .ab[data-act="pass"]']) {
      const b = (await page.locator(sel).boundingBox())!;
      if (sel === '.claim-note' && vp.height > vp.width) continue; // 竖屏弹层开着时提示条让位
      expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= vp.width && b.y + b.height <= vp.height, sel).toBe(true);
    }
    for (let i = 0; i < 3; i++) {
      await expect(pick.locator('button[data-i]').nth(i).locator('.t')).toHaveCount(3);
      await expect(pick.locator('button[data-i]').nth(i).locator('.t.claim')).toHaveCount(1);
    }
    await page.screenshot({ path: test.info().outputPath(`chi-open-${lang}.png`) });
    // 鼠标放在第二种上：手里 2m、4m 两张一起亮
    await pick.locator('button[data-i="1"]').hover();
    const p1 = await pairAt(page, 1);
    await expect(page.locator('.hand .t.chi-hl')).toHaveCount(2);
    expect(await page.locator('.hand .t.chi-hl').evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.id)))).toEqual(p1);
    // 弹层开着再点「吃」：不能直接吃第一种（老大看到的「自动挑了一种」）
    await page.click('.actions .ab[data-act="chi"]');
    expect(await acts(page)).toEqual([]);
    await expect(pick).toBeVisible();
    // 返回：回到吃 / 过
    await page.click('.chi-pick [data-act="chiBack"]');
    await expect(pick).toHaveCount(0);
    await expect(page.locator('.actions .ab[data-act="pass"]')).toBeVisible();
    // Esc 也能返回
    await page.click('.actions .ab[data-act="chi"]');
    await expect(pick).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(pick).toHaveCount(0);
    // 键盘 3：吃 3-4-5
    await page.click('.actions .ab[data-act="chi"]');
    await page.keyboard.press('3');
    expect(await acts(page)).toEqual([{ type: 'chi', tiles: await pairAt(page, 2) }]);
    await page.screenshot({ path: test.info().outputPath(`chi-${lang}.png`) });
  });
}

test('多种吃法：点哪个吃哪个，发给服务器的就是那一组', async ({ page }) => {
  await roomWithBots(page, 'zh');
  expect(await waitMyTurn(page)).toBe(true);
  await claimState(page, 3);
  await page.click('.actions .ab[data-act="chi"]');
  await page.click('.chi-pick button[data-i="1"]');
  expect(await acts(page)).toEqual([{ type: 'chi', tiles: await pairAt(page, 1) }]);
});

test('只有一种吃法：点吃直接吃，不弹选择', async ({ page }) => {
  await roomWithBots(page, 'zh');
  expect(await waitMyTurn(page)).toBe(true);
  await claimState(page, 1);
  await page.click('.actions .ab[data-act="chi"]');
  await expect(page.locator('.chi-pick')).toHaveCount(0);
  expect(await acts(page)).toEqual([{ type: 'chi', tiles: await pairAt(page, 0) }]);
});

test('超时：服务器按过处理，局面往下走，选择弹层收起', async ({ page }) => {
  await roomWithBots(page, 'zh');
  expect(await waitMyTurn(page)).toBe(true);
  await claimState(page, 3);
  await page.click('.actions .ab[data-act="chi"]');
  await expect(page.locator('.chi-pick')).toBeVisible();
  // 服务器超时默认过（test/room.test.ts 覆盖）以后推来出牌阶段：弹层收起，没发吃
  await page.evaluate(() => { const w = window as any; w.__hold = false; const m = structuredClone(w.__last); m.game.seq += 2; w.__ws.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(m) })); });
  await expect(page.locator('.chi-pick')).toHaveCount(0);
  expect(await acts(page)).toEqual([]);
});
