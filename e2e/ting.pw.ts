// 老大 12-12：听牌时告诉玩家等哪几张、每张还剩几张；轮到自己打牌时提示打哪张能听、打了听哪些。
// 真实牌局里冻住服务器推送，造固定手牌：16 张 123m 456m 789s 234p 2345s（听 2s、5s），左家牌河一张 5s。
import { expect, test, type Page } from '@playwright/test';
import { installFreeze } from './freeze';
import { roomWithBots, waitMyTurn } from './helpers';

test.beforeEach(async ({ page }) => installFreeze(page));

const K = { m: 0, s: 9, p: 18 } as const;
/** myTurn=false：别人回合、我 16 张听牌；true：轮到我、17 张（多一张 9p） */
async function fake(page: Page, myTurn: boolean, extra: Record<string, unknown> = {}) {
  await page.evaluate(({ myTurn, K, extra }) => {
    const w = window as any;
    w.__hold = true;
    const m = structuredClone(w.__last);
    const g = m.game, me = m.me, left = (me + 3) % 4;
    const id = (k: number, i = 0) => k * 4 + i;
    const ks = [K.m + 0, K.m + 1, K.m + 2, K.m + 3, K.m + 4, K.m + 5, K.s + 6, K.s + 7, K.s + 8, K.p + 1, K.p + 2, K.p + 3, K.s + 1, K.s + 2, K.s + 3, K.s + 4];
    const hand = ks.map((k) => id(k));
    if (myTurn) hand.push(id(K.p + 8));
    for (let s = 0; s < 4; s++) { g.players[s].discards = []; g.players[s].melds = []; g.players[s].flowers = []; }
    g.players[me].hand = hand; g.players[me].handCount = hand.length;
    g.players[left].discards = [id(K.s + 4, 3)];
    g.deKind = 8; g.deTile = id(8, 3); g.flowerKind = 33; g.discard = null;
    g.phase = 'play'; g.turn = myTurn ? me : left; g.drawn = myTurn ? id(K.p + 8) : -1;
    g.legal = myTurn ? { discard: hand.slice(), hu: false, gangs: [], claim: null, responded: false } : null;
    g.waiting = [g.turn]; g.seq += 1;
    Object.assign(m, extra);
    w.__fake = true; w.__ws.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(m) })); w.__fake = false;
  }, { myTurn, K, extra });
}
const box = (page: Page, sel: string) => page.locator(sel).first().boundingBox();
const overlap = (a: any, b: any) => a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const lang of ['zh', 'en'] as const) {
  test(`听牌条：等 2s（剩 3）、5s（剩 2），在屏幕里、不挡手牌（${lang}）`, async ({ page }) => {
    await roomWithBots(page, lang);
    expect(await waitMyTurn(page)).toBe(true);
    await fake(page, false);
    const bar = page.locator('.ting');
    await expect(bar).toBeVisible();
    await expect(bar.locator('b:not(.tl)')).toHaveText(lang === 'zh' ? '听' : 'Waits');
    await expect(bar.locator('.tw-i em')).toHaveText(['×3', '×2']);
    expect(await bar.locator('.tw-i .t').evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.id) >> 2))).toEqual([K.s + 1, K.s + 4]);
    await expect(bar.locator('.sr')).toHaveText(lang === 'zh' ? '听 二条剩 3 张，五条剩 2 张' : 'Waits 2B, 3 left; 5B, 2 left'); // 读屏读这段隐藏文字（live region 不读 aria-label）
    // 在屏幕里，不压住手牌
    const vp = page.viewportSize()!;
    const b = (await bar.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0); expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(vp.width); expect(b.y + b.height).toBeLessThanOrEqual(vp.height);
    for (const t of await page.locator('.hand .t').all()) expect(overlap(b, await t.boundingBox())).toBeFalsy();
    // 竖屏手牌上面那行名牌、亮出的牌也不能压（第一版压住了自己的名牌）
    for (const el of await page.locator('.me .plate, .me .melds').all()) expect(overlap(b, await el.boundingBox())).toBeFalsy();
    await page.screenshot({ path: `test-results/ting-wait-${lang}-${vp.width}x${vp.height}.png` });
  });

  test(`轮到自己：打了能听的 3 张牌带金点；选中 9p 显示「打九筒听」，选不听的牌不显示（${lang}）`, async ({ page }) => {
    await roomWithBots(page, lang);
    expect(await waitMyTurn(page)).toBe(true);
    await fake(page, true);
    await expect(page.locator('.ting')).toHaveCount(0);
    const dots = page.locator('.hand .t.tw');
    expect(await dots.evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.id) >> 2).sort((a, b) => a - b))).toEqual([K.s + 1, K.s + 4, K.p + 8]);
    await expect(page.locator('.hand .t .twd')).toHaveCount(3);
    expect(await page.locator(`.hand .t[data-id="${(K.p + 8) * 4}"]`).getAttribute('aria-label')).toContain(lang === 'zh' ? '打了能听牌' : 'leaves you ready');
    await page.locator(`.hand .t[data-id="${(K.p + 8) * 4}"]`).click(); // 点一下是选中（再点才打出，推送冻着也不会真发）
    const bar = page.locator('.ting');
    await expect(bar).toBeVisible();
    await expect(bar.locator('b:not(.tl)')).toHaveText(lang === 'zh' ? '打九筒听' : 'Drop 9D → waits');
    await expect(bar.locator('.tw-i em')).toHaveText(['×3', '×2']);
    // 选中抬起的牌不被听牌条挡住
    const sel = await box(page, '.hand .t.sel');
    expect(overlap(await bar.boundingBox(), sel)).toBeFalsy();
    await page.screenshot({ path: `test-results/ting-drop-${lang}-${page.viewportSize()!.width}.png` });
    // 选一张打了不听的（3s）：条消失
    await page.locator(`.hand .t[data-id="${(K.s + 2) * 4}"]`).click();
    await expect(page.locator('.ting')).toHaveCount(0);
  });
}

test('观战看不到听牌条', async ({ page }) => {
  await roomWithBots(page, 'zh');
  expect(await waitMyTurn(page)).toBe(true);
  await fake(page, false);
  await expect(page.locator('.ting')).toBeVisible();
  await page.evaluate(() => { (window as any).__mj.watch = true; });
  await fake(page, false);
  await expect(page.locator('.ting')).toHaveCount(0);
});

// 新上下文找虫（12-13）确认的两条：两张得、等 9 种的宽条
async function wideHand(page: Page, claim: boolean) {
  await page.evaluate(({ claim }) => {
    const w = window as any; w.__hold = true;
    const m = structuredClone(w.__last); const g = m.game, me = m.me, left = (me + 3) % 4;
    const id = (k: number, i = 0) => k * 4 + i;
    const ks = [0, 1, 2, 3, 4, 5, 15, 16, 17, 19, 20, 21, 8, 8, 10, 15];
    const hand = ks.map((k, i) => id(k, k === 8 ? i % 2 : (i === 15 ? 1 : 0)));
    for (let s = 0; s < 4; s++) { g.players[s].discards = []; g.players[s].melds = []; g.players[s].flowers = []; }
    g.players[me].hand = hand; g.players[me].handCount = 16;
    g.players[me].discards = [27, 28, 29, 30, 31, 32, 23, 24, 25, 26, 22, 7].map((k) => id(k, 1));
    g.players[left].discards = [id(27, 0)];
    g.deKind = 8; g.deTile = id(8, 3); g.flowerKind = 33; g.drawn = -1; g.turn = left;
    if (claim) {
      g.discard = { tile: id(27, 0), seat: left }; g.phase = 'claim'; g.waiting = [me];
      g.legal = { discard: [], hu: false, gangs: [], claim: { chi: [], peng: true, gang: false, hu: true }, responded: false };
    } else { g.discard = null; g.phase = 'play'; g.legal = null; g.waiting = [left]; }
    g.seq += 1;
    w.__fake = true; w.__ws.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(m) })); w.__fake = false;
  }, { claim });
}

test('别家打出牌、我有碰/胡按钮时不显示听牌条（第一版压住「上家打出东风」和碰胡按钮）', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mj-auto-hu', '0')); // 手动胡模式
  await roomWithBots(page, 'zh');
  expect(await waitMyTurn(page)).toBe(true);
  await wideHand(page, true);
  await expect(page.locator('.actions button').first()).toBeVisible();
  await expect(page.locator('.ting')).toHaveCount(0);
});

test('等张多的宽条不压自己牌河：放不下的收进「+N」，总数对得上', async ({ page }) => {
  await roomWithBots(page, 'zh');
  expect(await waitMyTurn(page)).toBe(true);
  await wideHand(page, false);
  const bar = page.locator('.ting');
  await expect(bar).toBeVisible();
  await page.waitForTimeout(300);
  const b = (await bar.boundingBox())!;
  for (const t of await page.locator('.river.r-b .t').all()) expect(overlap(b, await t.boundingBox())).toBeFalsy();
  for (const t of await page.locator('.hand .t').all()) expect(overlap(b, await t.boundingBox())).toBeFalsy();
  const shown = await bar.locator('.tw-i:visible').count();
  const more = Number((await bar.locator('.tw-more:visible').textContent().catch(() => '+0'))?.replace('+', '') || 0);
  expect(shown).toBeGreaterThanOrEqual(1);
  expect(shown + more).toBe((await bar.locator('.sr').textContent())!.split('，').length);
  await page.screenshot({ path: `test-results/ting-wide-${page.viewportSize()!.width}x${page.viewportSize()!.height}.png` });
});

test('打哪张都能听（两张得）就不点金点，选中一张照样显示「打X听」', async ({ page }) => {
  await roomWithBots(page, 'zh');
  expect(await waitMyTurn(page)).toBe(true);
  await page.evaluate(() => {
    const w = window as any; w.__hold = true;
    const m = structuredClone(w.__last); const g = m.game, me = m.me;
    const hand = [0, 4, 8, 12, 16, 20, 24, 28, 33, 34, 40, 44, 48, 52, 56, 60, 64]; // 一到八万、两张九万（得）、二到八条
    for (let s = 0; s < 4; s++) { g.players[s].discards = []; g.players[s].melds = []; g.players[s].flowers = []; }
    g.players[me].hand = hand; g.players[me].handCount = hand.length;
    g.deKind = 8; g.deTile = 35; g.flowerKind = 33; g.discard = null; g.phase = 'play'; g.turn = me; g.drawn = -1;
    g.legal = { discard: hand.slice(), hu: false, gangs: [], claim: null, responded: false };
    g.waiting = [me]; g.seq += 1;
    w.__fake = true; w.__ws.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(m) })); w.__fake = false;
  });
  await expect(page.locator('.hand .t').first()).toBeVisible();
  await expect(page.locator('.hand .t.tw')).toHaveCount(0);
  await page.locator('.hand .t[data-id="12"]').click();
  await expect(page.locator('.ting b')).toHaveText('打四万听');
});
