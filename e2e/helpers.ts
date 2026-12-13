import { expect, type Page } from '@playwright/test';

export const st = (page: Page) => page.evaluate(() => {
  const S = (window as any).__mj;
  const v = S.view;
  if (!v?.game) return { stage: v?.stage ?? null, discards: 0, hand: 0, myTurn: false, me: v?.me ?? -1, sel: S.sel };
  const g = v.game;
  const p = g.players[v.me];
  return { stage: v.stage, discards: p.discards.length, hand: p.handCount, myTurn: g.phase === 'play' && g.turn === v.me, me: v.me, sel: S.sel, phase: g.phase };
});

/** 记下客户端发出的出牌消息（验证「不该打的时候没发」） */
export async function trackSends(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    w.__sent = [];
    const orig = WebSocket.prototype.send;
    WebSocket.prototype.send = function (this: WebSocket, d: any) {
      if (typeof d === 'string' && d.includes('"discard"')) w.__sent.push(d);
      return orig.call(this, d);
    };
  });
}
export const sent = (page: Page) => page.evaluate(() => ((window as any).__sent as string[]).length);

/** 开房间、坐满 3 个电脑、开始、跳过掷骰 */
/** 单人房开局会随机座位（老大 12-13）；老用例默认真人坐东、坐庄：先坐南再坐回东，算「自己选过座」，就不随机了 */
export async function pinEast(page: Page) {
  await page.click('.seat-list [data-act="sit"][data-seat="1"]');
  await expect(page.locator('.seat-list [data-act="sit"][data-seat="0"]')).toBeVisible();
  await page.click('.seat-list [data-act="sit"][data-seat="0"]');
  await expect(page.locator('.seat-list [data-act="sit"][data-seat="1"]')).toBeVisible();
}
export async function roomWithBots(page: Page, lang: 'zh' | 'en' = 'zh', name = 'Tester') {
  await page.goto(`/?lang=${lang}`);
  await page.evaluate((n) => localStorage.setItem('mj-name', n), name);
  await page.click('[data-act=\"quick\"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  await fastIfRemote(page);
  await pinEast(page);
  // 空位不用一个个加：直接开始，电脑自动补上
  await page.click('[data-act="start"]');
  // 手机竖着会提示横过来：测试里点「先竖着看」
  const vp = page.viewportSize();
  if (vp && vp.height > vp.width && vp.width < 600) await page.click('[data-act="keepPortrait"]');
  // 不再弹掷骰窗口：直接看到手牌
  await expect(page.locator('.hand .t').first()).toBeVisible();
  await expect(page.locator('.veil')).toHaveCount(0);
}

/** 等到轮到自己出牌；中途有吃碰就点「过」（win=true 时能胡就胡）。局结束返回 false */
export async function waitMyTurn(page: Page, win = false, timeout = 90_000): Promise<boolean> {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.locator('.sheet .pay').isVisible().catch(() => false)) return false;
    const hu = page.locator('.actions [data-act="hu"]');
    if (win && await hu.isVisible().catch(() => false)) { await hu.click({ timeout: 1000 }).catch(() => {}); await page.waitForTimeout(150); continue; }
    const pass = page.locator('.actions [data-act="pass"], .actions [data-act="dismiss"]');
    if (await pass.first().isVisible().catch(() => false)) { await pass.first().click({ timeout: 1000 }).catch(() => {}); await page.waitForTimeout(100); continue; }
    if ((await st(page)).myTurn && await page.locator('.hand .t.can').count()) return true;
    await page.waitForTimeout(80);
  }
  throw new Error('等不到自己的回合');
}

// 触屏笔记本在桌面仿真中仍可能报告 10 个触点。按当前窗口的主指针选择输入。
export const isTouch = (page: Page) => page.evaluate(() => matchMedia('(pointer: coarse)').matches);

export async function center(page: Page, sel: string) {
  const b = await page.locator(sel).boundingBox();
  if (!b) throw new Error('找不到 ' + sel);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, h: b.height };
}

/** 双击（触屏：快速点两下） */
export async function doubleTap(page: Page, sel: string) {
  const c = await center(page, sel);
  if (await isTouch(page)) {
    await page.touchscreen.tap(c.x, c.y);
    await page.waitForTimeout(90);
    await page.touchscreen.tap(c.x, c.y);
  } else {
    await page.mouse.dblclick(c.x, c.y);
  }
}
export async function tap(page: Page, sel: string) {
  const c = await center(page, sel);
  if (await isTouch(page)) await page.touchscreen.tap(c.x, c.y);
  else await page.mouse.click(c.x, c.y);
}

/** 拖动：触屏走 CDP 触摸事件，鼠标走 mouse；mid 是中途回调（看拖动反馈） */
export async function dragTo(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, mid?: () => Promise<void>) {
  const steps = 10;
  if (await isTouch(page)) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y }] });
    for (let i = 1; i <= steps; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }] });
      await page.waitForTimeout(16);
    }
    if (mid) await mid();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps });
    if (mid) await mid();
    await page.mouse.up();
  }
}

/** 页面上看得到的文字和无障碍文字里，去掉允许的部分（牌面、风字、图例、语言切换）后还有没有汉字 */
export async function cjkLeft(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const CJK = /[㐀-鿿豈-﫿　-〿！-｠]/;
    const root = document.body.cloneNode(true) as HTMLElement;
    root.querySelectorAll('.legend, .seal, .console .w, .deind > span, .ib.lang span, [data-act="homeLang"] span, script').forEach((e) => e.remove());
    const bad: string[] = [];
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = walk.nextNode())) {
      const tx = (n.textContent || '').trim();
      if (tx && CJK.test(tx.replace(/[东南西北]/g, ''))) bad.push('text: ' + tx.slice(0, 60));
    }
    root.querySelectorAll('[aria-label],[title],[alt],[placeholder]').forEach((e) => {
      if (e.closest('.ib.lang')) return;
      for (const a of ['aria-label', 'title', 'alt', 'placeholder']) {
        const v = e.getAttribute(a);
        if (v && CJK.test(v.replace(/[东南西北]/g, ''))) bad.push(`${a}: ${v.slice(0, 60)}`);
      }
    });
    if (CJK.test(document.title)) bad.push('title: ' + document.title);
    return bad;
  });
}

/** 线上默认电脑每家约 5 秒：跑线上整局测试时房主先切到「快」 */
export async function fastIfRemote(page: Page) {
  if (!process.env.E2E_URL) return;
  await page.click('[data-act="pace"][data-v="fast"]');
  await expect(page.locator('.seg.on[data-v="fast"]')).toBeVisible();
}
