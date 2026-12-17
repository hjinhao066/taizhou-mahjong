// 得（赖子）保护（RULES.md 1）：点得 / 拖得不出牌、抖一下加提示；开局提示本局得、手里的得高亮；勾「以后不再提示」后不弹，设置里能重新打开
import { expect, test, type Page } from '@playwright/test';
import { dragTo, roomWithBots, sent, trackSends, waitMyTurn } from './helpers';

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1')); });

async function hookWs(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    const Orig = WebSocket;
    w.__freeze = false;
    w.WebSocket = class extends Orig {
      constructor(...a: any[]) {
        super(...(a as [string]));
        let h: any = null;
        Object.defineProperty(this, 'onmessage', { configurable: true, get: () => h, set: (f) => { h = f; } });
        this.addEventListener('message', (e: MessageEvent) => {
          try { const m = JSON.parse(String(e.data)); if (m.t === 'state') w.__last = m; } catch { /* 忽略 */ }
          if (!w.__freeze && h) h.call(this, e);
        });
        w.__inject = (m: any) => h && h.call(this, { data: JSON.stringify(m) });
      }
    };
  });
}
/** 牌局定住：不再收服务器推送，塞一份没有吃碰杠胡可选的状态（真的吃碰按钮会让提示让位、点不到） */
async function pinTable(page: Page) {
  await page.evaluate(() => {
    const w = window as any;
    w.__freeze = true;
    const m = JSON.parse(JSON.stringify(w.__last));
    m.game.legal = null;
    w.__inject(m);
  });
}
/** 轮到我出牌时，把手里第一张的牌面当成得：服务器给的 legal 里去掉它（和真服务器一样），停住真消息 */
async function rigWild(page: Page): Promise<number> {
  return page.evaluate(() => {
    const w = window as any;
    w.__freeze = true;
    const m = JSON.parse(JSON.stringify(w.__last));
    const g = m.game;
    const hand: number[] = g.players[m.me].hand;
    const k = hand[0] >> 2;
    g.deKind = k; g.deTile = (k << 2) + 3;
    g.legal.discard = hand.filter((t: number) => t >> 2 !== k);
    w.__inject(m);
    return hand[0];
  });
}

test('点得：抖一下、提示「得（赖子）不能打」、不选中、不出牌；双击和拖出去也一样', async ({ page }) => {
  await trackSends(page);
  await hookWs(page);
  await roomWithBots(page, 'zh');
  expect(await waitMyTurn(page)).toBe(true);
  const id = await rigWild(page);
  const tile = page.locator(`.hand .t[data-id="${id}"]`);
  await expect(tile).toHaveCount(1);
  const n0 = await sent(page);
  await tile.click();
  await expect(tile).toHaveClass(/shake/);
  await expect(page.locator('#toast')).toHaveText('得（赖子）不能打');
  expect(await page.evaluate(() => (window as any).__mj.sel)).toBe(-1);
  await tile.dblclick();
  await page.waitForTimeout(300);
  // 拖到牌桌中间
  const r = (await tile.boundingBox())!;
  const b = (await page.locator('.board').boundingBox())!;
  await dragTo(page, { x: r.x + r.width / 2, y: r.y + r.height / 2 }, { x: b.x + b.width / 2, y: b.y + b.height / 2 });
  await page.waitForTimeout(400);
  expect(await sent(page)).toBe(n0);
  await expect(tile).toHaveCount(1);
});

test('英文：Wilds can\'t be discarded', async ({ page }) => {
  await hookWs(page);
  await roomWithBots(page, 'en');
  expect(await waitMyTurn(page)).toBe(true);
  const id = await rigWild(page);
  await page.locator(`.hand .t[data-id="${id}"]`).click();
  await expect(page.locator('#toast')).toHaveText("Wilds can't be discarded");
});

test('真服务器：轮到我时，手里的得不在能打的牌里', async ({ page }) => {
  await roomWithBots(page, 'zh');
  for (let i = 0; i < 6; i++) {
    if (!(await waitMyTurn(page))) break;
    const bad = await page.evaluate(() => { const v = (window as any).__mj.view; const g = v.game; return g.legal.discard.filter((t: number) => t >> 2 === g.deKind).length && g.legal.discard.some((t: number) => t >> 2 !== g.deKind); });
    expect(bad).toBeFalsy();
    const can = page.locator('.hand .t.can').last();
    await can.dblclick();
    await page.waitForTimeout(500);
  }
});

test('开局弹「本局得（赖子）」、手里的得高亮；勾了不再提示，下一局不弹；设置里重新打开又弹', async ({ page }) => {
  await hookWs(page);
  await page.goto('/?lang=zh');
  await page.evaluate(() => localStorage.setItem('mj-name', 'Wd'));
  await page.click('[data-act="quick"]');
  await page.click('[data-act="start"]');
  const vp = page.viewportSize();
  if (vp && vp.height > vp.width && vp.width < 600) await page.click('[data-act="keepPortrait"]');
  const tip = page.locator('.wildtip');
  await expect(tip).toBeVisible({ timeout: 6000 });
  const de = await page.evaluate(() => (window as any).__mj.view.game.deKind);
  await expect(tip.locator('b')).toContainText('本局得（赖子）：');
  await expect(tip.locator('.wt-tile .t')).toHaveCount(1);
  // 同一个弹窗写起手亮了几张花
  const fl = await page.evaluate(() => { const v = (window as any).__mj.view; return { n: v.game.players[v.me].flowers.length, red: v.game.flowerKind === 31 }; });
  const nm = fl.red ? '红中' : '白板';
  await expect(tip.locator('.wt-fl')).toHaveText(fl.n ? `你亮了 ${fl.n} 张${nm}：+${fl.n * 4} 胡、+${fl.n} 番` : `你没有${nm}`);
  // 老大 12-13：白板这行和赖子那行一样醒目——配一张白板（红中当花时红中）小牌面，字号不小于 16px
  await expect(tip.locator('.wt-fl .t img')).toHaveAttribute('alt', nm);
  expect(await tip.locator('.wt-fl').evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
  // 「以后不再提示」旁边写明设置里能重新打开
  await expect(tip.locator('.wt-off')).toContainText('设置');
  expect(de).toBeGreaterThanOrEqual(0);
  await expect(page.locator('html.de-flash')).toHaveCount(1);
  // 提示在屏幕里，关闭按钮点得到
  const box = (await tip.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp!.width);
  await pinTable(page); // 电脑打出能吃碰的牌时提示会让位、勾不到（12-13 时过时不过）
  await tip.locator('[data-wildtip-off]').check();
  expect(await page.evaluate(() => localStorage.getItem('mj-wildtip-off'))).toBe('1');
  // 勾上以后 0.8 秒自己收起
  await expect(tip).toHaveCount(0, { timeout: 1500 });
  await page.evaluate(() => { (window as any).__freeze = false; });
  // 下一局（新开一个房间）：不弹，得照样高亮
  await page.locator('.top [data-act="leave"]').click();
  page.once('dialog', (d) => d.accept());
  await page.goto('/?lang=zh');
  await page.click('[data-act="quick"]');
  await page.click('[data-act="start"]');
  if (vp && vp.height > vp.width && vp.width < 600) await page.click('[data-act="keepPortrait"]');
  await expect(page.locator('.hand .t').first()).toBeVisible();
  await expect(page.locator('html.de-flash')).toHaveCount(1, { timeout: 5000 });
  await page.waitForTimeout(800);
  await expect(tip).toHaveCount(0);
  // 设置面板里重新打开
  await page.locator('.top [data-act="settings"]').click();
  const box2 = page.locator('.set-panel [data-wildtip-on]');
  await expect(box2).not.toBeChecked();
  await box2.check();
  expect(await page.evaluate(() => localStorage.getItem('mj-wildtip-off'))).toBeNull();
  page.once('dialog', (d) => d.accept());
  await page.goto('/?lang=zh');
  await page.click('[data-act="quick"]');
  await page.click('[data-act="start"]');
  if (vp && vp.height > vp.width && vp.width < 600) await page.click('[data-act="keepPortrait"]');
  await expect(tip).toBeVisible({ timeout: 6000 });
});

test('无赖子局：提示写「本局无赖子」，白板张数照报，不放牌面、不闪得', async ({ page }) => {
  await page.goto('/?lang=zh');
  await page.evaluate(() => localStorage.setItem('mj-name', 'Nw'));
  await page.click('[data-act="quick"]');
  await page.click('[data-act="wilds"][data-v="0"]');
  await page.click('[data-act="start"]');
  const vp = page.viewportSize();
  if (vp && vp.height > vp.width && vp.width < 600) await page.click('[data-act="keepPortrait"]');
  await expect(page.locator('.hand .t').first()).toBeVisible();
  const tip = page.locator('.wildtip');
  await expect(tip).toBeVisible({ timeout: 6000 });
  await expect(tip.locator('b')).toHaveText('本局无赖子');
  await expect(tip.locator('.wt-tile')).toHaveCount(0);
  const n = await page.evaluate(() => { const v = (window as any).__mj.view; return v.game.players[v.me].flowers.length; });
  await expect(tip.locator('.wt-fl')).toHaveText(n ? `你亮了 ${n} 张白板：+${n * 4} 胡、+${n} 番` : '你没有白板');
  expect(await page.locator('html.de-flash').count()).toBe(0);
});

test('减少动态效果：得只亮不动', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?lang=zh');
  await page.evaluate(() => localStorage.setItem('mj-name', 'Rm'));
  await page.click('[data-act="quick"]');
  await page.click('[data-act="start"]');
  const vp = page.viewportSize();
  if (vp && vp.height > vp.width && vp.width < 600) await page.click('[data-act="keepPortrait"]');
  await expect(page.locator('.wildtip')).toBeVisible({ timeout: 6000 });
  expect(await page.locator('.wildtip').evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
});

test('这局很快就打完：开局提示跟着收起，不盖在结算页上；英文无障碍名用半角冒号', async ({ page }) => {
  await hookWs(page);
  await page.goto('/?lang=en');
  await page.evaluate(() => localStorage.setItem('mj-name', 'Wd'));
  await page.click('[data-act="quick"]');
  await page.click('[data-act="start"]');
  const vp = page.viewportSize();
  if (vp && vp.height > vp.width && vp.width < 600) await page.click('[data-act="keepPortrait"]');
  const tip = page.locator('.wildtip');
  await expect(tip).toBeVisible({ timeout: 6000 });
  expect.soft(await tip.getAttribute('aria-label')).toMatch(/^Wild tile this round: /);
  // 停住真消息，注入同一局的「已经胡了」
  await page.evaluate(() => {
    const w = window as any;
    w.__freeze = true;
    const m = JSON.parse(JSON.stringify(w.__last));
    m.game.phase = 'over';
    w.__inject(m);
  });
  await expect(tip).toHaveCount(0, { timeout: 2000 });
});

test('开局 2 秒内就结束：还没弹出来的提示不再弹', async ({ page }) => {
  await hookWs(page);
  await page.goto('/?lang=zh');
  await page.evaluate(() => localStorage.setItem('mj-name', 'Wd'));
  await page.click('[data-act="quick"]');
  await page.click('[data-act="start"]');
  await page.waitForFunction(() => (window as any).__last?.game?.deKind >= 0);
  await page.evaluate(() => {
    const w = window as any;
    w.__freeze = true;
    const m = JSON.parse(JSON.stringify(w.__last));
    m.game.phase = 'over';
    w.__inject(m);
  });
  // 5 秒里一直看着（toHaveCount(0) 会重试到提示 6 秒后自己收起，测不出来）
  let most = 0;
  for (let k = 0; k < 20; k++) { await page.waitForTimeout(250); most = Math.max(most, await page.locator('.wildtip').count()); }
  expect(most).toBe(0);
});

test('提示的交互：不挡选牌、碰杠胡横幅出来时让位、5 秒自己收起、点一下就关；观战只报本局得', async ({ page, browser }) => {
  await hookWs(page);
  await page.goto('/?lang=zh');
  await page.evaluate(() => localStorage.setItem('mj-name', 'Ix'));
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  const vp = page.viewportSize()!;
  // 观战的人在准备页就进来，开局时亲眼看着换局
  const code = await page.evaluate(() => (window as any).__mj.view.code);
  const w = await browser.newPage({ viewport: vp });
  await w.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  await w.goto(`/?room=${code}&watch=1&lang=zh`);
  await expect(page.locator('.watching .num').first()).toHaveText('1', { timeout: 8000 });
  await page.click('[data-act="start"]');
  if (vp.height > vp.width && vp.width < 600) await page.click('[data-act="keepPortrait"]');
  const tip = page.locator('.wildtip');
  await expect(tip).toBeVisible({ timeout: 6000 });
  const shownAt = Number(await tip.getAttribute('data-at'));
  // 牌局定住：提示出来后不再收服务器推送，塞一份没有吃碰杠胡可选的状态。
  // 不然电脑打出我能吃碰的牌，真的吃碰按钮出来，提示一直让位，后面「横幅走了再回来」时过时不过（12-13 wild-guard:215 竖屏）
  await pinTable(page);
  await expect(page.locator('.actions:not(.autobar), .callout:not(.k-dice)')).toHaveCount(0);
  // 观战：只报本局得是哪张，不报白板张数
  const wt = w.locator('.wildtip');
  await expect(wt).toBeVisible({ timeout: 6000 });
  await expect(wt.locator('b')).toContainText('本局得（赖子）：');
  await expect(wt.locator('.wt-fl')).toHaveCount(0);
  await expect(tip.locator('.wt-fl')).toHaveCount(1);
  // 不挡选牌：提示和手牌区不重叠，手牌区中间点到的是牌
  const tb = (await tip.boundingBox())!;
  const hb = (await page.locator('.hand').boundingBox())!;
  expect(tb.y + tb.height).toBeLessThan(hb.y);
  expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.hand'), [hb.x + hb.width / 2, hb.y + hb.height / 2])).toBe(true);
  // 碰杠胡横幅出来时让位（透明、点不到），横幅走了再回来
  await page.evaluate(() => { const c = document.createElement('div'); c.className = 'callout k-peng'; c.id = 'fake-co'; document.body.appendChild(c); });
  await expect.poll(() => tip.evaluate((e) => getComputedStyle(e).opacity)).toBe('0');
  expect(await tip.evaluate((e) => getComputedStyle(e).pointerEvents)).toBe('none');
  await page.evaluate(() => document.getElementById('fake-co')?.remove());
  await expect.poll(() => tip.evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
  // 要我选吃碰杠胡的按钮出来时也让位（弹窗在正中，别盖住按钮）
  await page.evaluate(() => { const c = document.createElement('div'); c.className = 'actions claim'; c.id = 'fake-act'; document.body.appendChild(c); });
  await expect.poll(() => tip.evaluate((e) => getComputedStyle(e).opacity)).toBe('0');
  expect(await tip.evaluate((e) => getComputedStyle(e).pointerEvents)).toBe('none');
  await page.evaluate(() => document.getElementById('fake-act')?.remove());
  await expect.poll(() => tip.evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
  // 没勾不再提示：5 秒自己收起（4 秒时还在，6.5 秒内没了）
  const left = 4000 - (Date.now() - shownAt);
  if (left > 0) { await page.waitForTimeout(left); expect(await tip.count()).toBe(1); }
  await expect(tip).toHaveCount(0, { timeout: Math.max(500, 6500 - (Date.now() - shownAt)) });
  await w.close();
  await page.evaluate(() => { (window as any).__freeze = false; });
  // 点一下就关：再开一局，提示出来后点卡片正文；勾选框没被碰
  page.once('dialog', (d) => d.accept());
  await page.locator('.top [data-act="leave"]').click();
  await page.click('[data-act="quick"]');
  await page.click('[data-act="start"]');
  if (vp.height > vp.width && vp.width < 600) await page.locator('[data-act="keepPortrait"]').click({ timeout: 3000 }).catch(() => {}); // 同一页面选过一次就不再问
  await expect(tip).toBeVisible({ timeout: 6000 });
  await pinTable(page);
  await tip.locator('.wt-body > span').first().click();
  await expect(tip).toHaveCount(0, { timeout: 1000 });
  expect(await page.evaluate(() => localStorage.getItem('mj-wildtip-off'))).toBeNull();
});
