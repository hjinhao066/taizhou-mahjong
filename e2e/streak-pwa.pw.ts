// 连庄界面、主屏幕应用、自动更新、二维码（包 A 界面 + 包 B）
// 连庄要庄家真胡才出现，靠随机牌等不来：在真实的服务器状态上改几个字段，从客户端真正的收消息入口灌进去（同一条渲染、事件、特效路径）
import { expect, test, type Page } from '@playwright/test';
import jsQR from 'jsqr';
import { roomWithBots } from './helpers';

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
        w.__ws = this;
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
/** 停住真实消息，拿最新一份状态改了再灌进去 */
async function inject(page: Page, edit: string) {
  await page.evaluate((src) => {
    const w = window as any;
    w.__freeze = true;
    const m = JSON.parse(JSON.stringify(w.__last));
    // eslint-disable-next-line no-new-func
    new Function('m', src)(m);
    w.__inject(m);
  }, edit);
}
/** 一份「胡了」的结算（四家牌点、付款、扔弹都填上） */
const RESULT = (winner: number, dealer: number, before: number, after: number, rd: number) => `
  const g = m.game; const me = m.me;
  g.dealer = ${dealer}; m.dealer = ${dealer};
  g.phase = 'over'; g.legal = null; g.waiting = [];
  const top = (g.evs.at(-1)?.n ?? 0) + 1;
  g.evs = [...g.evs, { type: 'hu', seat: ${winner}, n: top }]; g.last = g.evs.at(-1);
  const sc = (p) => ({ hu: 20, fan: 1, items: [{ label: '底胡', k: 'base', hu: 10 }], raw: p, points: p, liezi: false });
  const losers = [0,1,2,3].filter((s) => s !== ${winner});
  const tr = losers.map((s) => ({ from: s, to: ${winner}, base: 40, half: s !== ${dealer} && ${winner} !== ${dealer}, liezi: false, money: 4 + ${rd}, kind: 'win', ...(${rd} ? { rengDan: ${rd} } : {}) }));
  const money = [0,0,0,0]; for (const t of tr) { money[t.from] -= t.money; money[t.to] += t.money; }
  g.result = { type: 'win', winner: ${winner}, how: 'zimo', from: null, winTile: -1,
    players: [0,1,2,3].map((s) => ({ score: sc(s === ${winner} ? 40 : 0), hand: [], melds: [], flowers: [] })),
    transfers: tr, money, nextDealer: ${winner === dealer ? dealer : (dealer + 1) % 4}, rengDan: ${rd} || undefined,
    streak: { before: ${before}, after: ${after}, dealer: ${dealer}, broken: ${winner !== dealer && before > 0}, rengDan: ${rd} } };
  m.stage = 'result'; m.ready = [false, true, true, true];
  m.streak = ${after}; m.rengDan = ${after * 5};
  void me;`;

test.describe('连庄（界面）', () => {
  test('庄家名牌「连庄 ×3」、顶栏扔弹 15；英文版 Streak ×3 / Bonus 15', async ({ page }) => {
    await hookWs(page);
    await roomWithBots(page, 'zh');
    await inject(page, 'm.streak = 3; m.rengDan = 15;');
    const dealerPlate = page.locator('.plate .tag.streak');
    await expect(dealerPlate).toHaveCount(1);
    await expect(dealerPlate).toHaveText('连庄 ×3');
    await expect(page.locator('.room .vtag.rd')).toHaveText('扔弹 15');
    // 名牌上的标就在庄家那块（带「庄」字的那块）
    await expect(page.locator('.plate:has(.dlr) .tag.streak')).toHaveCount(1);
    // n = 0：都不显示
    await inject(page, 'm.streak = 0; m.rengDan = 0;');
    await expect(page.locator('.tag.streak, .vtag.rd')).toHaveCount(0);
    // 英文
    await page.evaluate(() => { (window as any).__freeze = false; });
    await page.goto(page.url().replace(/lang=zh/, 'lang=en'));
    await expect(page.locator('.hand .t').first()).toBeVisible();
    await inject(page, 'm.streak = 3; m.rengDan = 15;');
    await expect(page.locator('.plate .tag.streak')).toHaveText('Streak ×3');
    await expect(page.locator('.room .vtag.rd')).toHaveText('Bonus 15');
    expect(await page.locator('.room').innerText()).not.toMatch(/[一-鿿]/);
  });

  test('庄家胡成三连庄：「三连庄！」特效、震屏，结算页单列扔弹', async ({ page }) => {
    await hookWs(page);
    await roomWithBots(page, 'zh');
    const me = await page.evaluate(() => (window as any).__mj.view.me);
    await inject(page, RESULT(me, me, 2, 3, 10));
    const fx = page.locator('.streakfx.k-streak.l3');
    await expect(fx).toBeVisible({ timeout: 4000 });
    await expect(fx.locator('.sf-word')).toHaveText('三连庄！');
    expect(await page.evaluate((lv) => (document.querySelector('.scene') as HTMLElement).getAnimations().filter((a) => a.id.startsWith('sk-shake') && (lv ? a.id === 'sk-shake' + lv : true)).length, 1)).toBe(1); // 震屏用 Web Animations 播，增量重画不打断
    // 结算页：标题旁「每家 +10 扔弹」「三连庄」，付款明细每笔「+ 扔弹 10」
    await expect(page.locator('.sheet .pay')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('.sk-head .rdchip').first()).toHaveText('每家 +10 扔弹');
    await expect(page.locator('.sk-head .rdchip.sk')).toHaveText('三连庄');
    const lines = page.locator('.xfer li');
    await expect(lines).toHaveCount(3);
    for (const t of await lines.allInnerTexts()) expect(t).toContain('+ 扔弹 10'); // 结算页 settle.ts 的写法：胡家牌点 40 ÷ 10 = 4，+ 扔弹 10 = 14
  });

  test('级别越高越隆重：一连不震屏，五连起最大一档', async ({ page }) => {
    await hookWs(page);
    await roomWithBots(page, 'zh');
    const sizes: number[] = [];
    for (const n of [1, 3, 5]) {
      const d = await page.evaluate((k) => (window as any).__mjStreakFx(k), n);
      expect(d).toBeGreaterThan(0);
      const fx = page.locator(`.streakfx.l${n}`);
      await expect(fx).toBeVisible({ timeout: 3000 });
      // 震屏只有 0.7 秒：一出字就看
      if (n === 1) expect(await page.evaluate((lv) => (document.querySelector('.scene') as HTMLElement).getAnimations().filter((a) => a.id.startsWith('sk-shake') && (lv ? a.id === 'sk-shake' + lv : true)).length, 0)).toBe(0);
      if (n === 5) expect(await page.evaluate((lv) => (document.querySelector('.scene') as HTMLElement).getAnimations().filter((a) => a.id.startsWith('sk-shake') && (lv ? a.id === 'sk-shake' + lv : true)).length, 3)).toBe(1);
      await page.waitForTimeout(700);
      sizes.push(await fx.locator('.sf-word').evaluate((el) => el.getBoundingClientRect().height));
      await page.waitForTimeout(2600);
    }
    expect(sizes[1]).toBeGreaterThan(sizes[0]);
    expect(sizes[2]).toBeGreaterThan(sizes[1]);
  });

  test('减少动态效果：照样出字，不震屏、不缩放', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await hookWs(page);
    await roomWithBots(page, 'zh');
    await page.evaluate(() => (window as any).__mjStreakFx(5));
    await expect(page.locator('.streakfx.l5 .sf-word')).toHaveText('五连庄！', { timeout: 3000 });
    expect(await page.evaluate((lv) => (document.querySelector('.scene') as HTMLElement).getAnimations().filter((a) => a.id.startsWith('sk-shake') && (lv ? a.id === 'sk-shake' + lv : true)).length, 0)).toBe(0);
    const anim = await page.locator('.streakfx .sf-word').evaluate((el) => getComputedStyle(el).animationName);
    expect(anim).toBe('none');
  });

  test('闲家胡、断了 3 连庄：「破庄！」，记在胡牌那家头上', async ({ page }) => {
    await hookWs(page);
    await roomWithBots(page, 'zh');
    const me = await page.evaluate(() => (window as any).__mj.view.me);
    const dealer = (me + 3) % 4;
    await inject(page, RESULT(me, dealer, 3, 0, 15));
    const fx = page.locator('.streakfx.k-break');
    await expect(fx).toBeVisible({ timeout: 4000 });
    await expect(fx.locator('.sf-word')).toHaveText('破庄！');
    const myName = await page.evaluate(() => (window as any).__mj.view.seats[(window as any).__mj.view.me].name);
    await expect(fx.locator('.sf-who')).toContainText(myName);
    await expect(fx.locator('.sf-who')).toContainText('3 连庄');
    await expect(page.locator('.sheet .pay')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('.sk-head .rdchip.brk')).toContainText(myName);
  });

  test('中途进来（刷新页面）：不重放上一把的连庄特效', async ({ page }) => {
    await hookWs(page);
    await roomWithBots(page, 'zh');
    const me = await page.evaluate(() => (window as any).__mj.view.me);
    await inject(page, RESULT(me, me, 2, 3, 10));
    await expect(page.locator('.streakfx')).toBeVisible({ timeout: 4000 });
    // 新页面第一条消息就是已经结束的这一把
    const last = await page.evaluate(() => (window as any).__last);
    await page.evaluate(() => { const w = window as any; w.__freeze = true; });
    await page.reload();
    await page.waitForFunction(() => !!(window as any).__inject);
    await page.waitForFunction(() => !!(window as any).__last);
    await page.evaluate((m) => { const w = window as any; w.__freeze = true; w.__inject(m); }, last);
    await page.waitForTimeout(2500);
    await expect(page.locator('.streakfx')).toHaveCount(0);
  });
});

test.describe('加到主屏幕、二维码、自动更新', () => {
  test('页面带 manifest、apple meta、图标；manifest 是 standalone，图标都能取到', async ({ page, request }) => {
    await page.goto('/?lang=zh');
    expect(await page.locator('link[rel="manifest"]').getAttribute('href')).toBe('manifest.webmanifest');
    expect(await page.locator('meta[name="apple-mobile-web-app-capable"]').getAttribute('content')).toBe('yes');
    expect(await page.locator('meta[name="apple-mobile-web-app-status-bar-style"]').getAttribute('content')).toBe('black-translucent');
    const touch = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
    expect((await request.get('/' + touch)).status()).toBe(200);
    const man = await (await request.get('/manifest.webmanifest')).json();
    expect(man.display).toBe('standalone');
    for (const ic of man.icons) {
      const r = await request.get('/' + ic.src);
      expect(r.status()).toBe(200);
      expect(r.headers()['content-type']).toContain('image/png');
    }
    const h = await (await request.get('/api/health')).json();
    expect(h.build).toBe(await page.evaluate(() => (window as any).BUILD));
  });

  test('房间页二维码：和复制链接并排，扫出来就是邀请链接（中英）', async ({ page }) => {
    for (const lang of ['zh', 'en'] as const) {
      await page.goto(`/?lang=${lang}`);
      await page.evaluate(() => localStorage.setItem('mj-name', 'QR'));
      await page.click('[data-act="quick"]');
      await expect(page.locator('.seat-list')).toBeVisible();
      const btn = page.locator('.links [data-act="qrToggle"]');
      await expect(btn).toBeVisible();
      await expect(btn).toHaveText(lang === 'zh' ? '二维码' : 'QR code');
      // 和复制链接在同一行（手机竖屏三个按钮放不下一行，紧接着排在下一行开头）
      const a = await page.locator('.links [data-act="copyInvite"]').boundingBox();
      const b = await btn.boundingBox();
      const sameRow = Math.abs(a!.y - b!.y) < 4;
      if (page.viewportSize()!.width >= 600) expect(sameRow).toBe(true);
      else if (!sameRow) expect(b!.y - a!.y).toBeLessThan(a!.height * 2.5);
      expect(b!.height).toBeGreaterThanOrEqual(32);
      await btn.click();
      await expect(page.locator('.qrbox svg')).toBeVisible();
      const want = await page.evaluate(() => `${location.origin}/?room=${(window as any).__mj.view.code}&lang=${new URLSearchParams(location.search).get('lang') ?? 'zh'}`);
      // 真的把页面上的码画出来再解
      const img = await page.locator('.qr-img svg').evaluate(async (el) => {
        const xml = new XMLSerializer().serializeToString(el);
        const im = new Image();
        im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
        await im.decode();
        const c = document.createElement('canvas');
        c.width = c.height = 400;
        const x = c.getContext('2d')!;
        x.drawImage(im, 0, 0, 400, 400);
        return Array.from(x.getImageData(0, 0, 400, 400).data);
      });
      const got = jsQR(new Uint8ClampedArray(img), 400, 400)?.data;
      expect(got).toBe(want);
      // 文字中英分开：英文版没有汉字
      if (lang === 'en') expect(await page.locator('.qrbox').innerText()).not.toMatch(/[一-鿿]/);
      await btn.click();
      await expect(page.locator('.qrbox')).toHaveCount(0);
      await page.locator('.sheet [data-act="leave"]').click();
      await expect(page.locator('.seat-list')).toHaveCount(0);
    }
  });

  test('版本变了：准备页静默重载；牌局中只在顶部提示', async ({ page }) => {
    let fake: string | null = null;
    await page.route('**/api/health', async (route) => {
      if (!fake) return route.continue();
      await route.fulfill({ json: { ok: true, version: 'dev', build: fake } });
    });
    await page.goto('/?lang=zh');
    await page.evaluate(() => localStorage.setItem('mj-name', 'Up'));
    await page.click('[data-act="quick"]');
    await expect(page.locator('.seat-list')).toBeVisible();
    // 准备页（不在牌局中）：重载
    fake = '29991231235959';
    const nav = page.waitForEvent('framenavigated');
    await page.evaluate(() => (window as any).__mjUpdater.check());
    await nav;
    fake = null;
    await expect(page.locator('.seat-list')).toBeVisible();
    // 牌局中：提示条，不重载
    await page.click('[data-act="start"]');
    const vp = page.viewportSize();
    if (vp && vp.height > vp.width && vp.width < 600) await page.click('[data-act="keepPortrait"]');
    await expect(page.locator('.hand .t').first()).toBeVisible();
    await page.evaluate(() => { (window as any).__noReload = true; window.addEventListener('beforeunload', () => { (window as any).__noReload = false; }); });
    fake = '29991231235959';
    await page.evaluate(() => (window as any).__mjUpdater.check());
    const bar = page.locator('.upd');
    await expect(bar).toHaveText('有新版本，打完这局刷新');
    expect(await page.evaluate(() => (window as any).__noReload)).toBe(true);
    // 提示条在屏幕里、够大能点，不挡顶栏按钮
    const r = await bar.boundingBox();
    expect(r!.y).toBeGreaterThanOrEqual(0);
    expect(r!.height).toBeGreaterThanOrEqual(44);
    expect(r!.x + r!.width).toBeLessThanOrEqual(vp!.width);
  });

  test('刷新按钮：首页、房间、牌桌右上角都有（中英），点了会重载', async ({ page }) => {
    const btn = page.locator('[data-act="refresh"]:visible');
    await page.goto('/?lang=zh');
    const narrow = page.viewportSize()!.width < 500;
    // 首页：手机竖屏顶栏塞满了不放（首页有新版本会自己静默刷新），其余点了重载
    if (narrow) await expect(btn).toHaveCount(0);
    else {
      await expect(btn).toHaveCount(1);
      await expect(btn).toHaveAttribute('aria-label', '刷新');
      const nav = page.waitForEvent('framenavigated');
      await btn.click();
      await nav;
    }
    // 首页顶栏按钮不挤扁、不出屏
    const bad = await page.evaluate(() => [...document.querySelectorAll('.home .bar .ib')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.width < 40 || b.right > innerWidth + 0.5); }).length);
    expect(bad).toBe(0);
    await page.evaluate(() => localStorage.setItem('mj-name', 'Rf'));
    await page.click('[data-act="quick"]');
    await expect(page.locator('.seat-list')).toBeVisible();
    // 房间（准备页）：后面模糊的牌桌顶栏也画着一个（被遮罩挡住点不到），可点的是准备页自己的
    await expect(page.locator('.sheet.lobby [data-act="refresh"]:visible')).toHaveCount(1);
    await page.click('[data-act="start"]');
    const vp = page.viewportSize();
    if (vp && vp.height > vp.width && vp.width < 600) await page.click('[data-act="keepPortrait"]');
    await expect(page.locator('.hand .t').first()).toBeVisible();
    // 刷新不再多占顶栏：≤460px 收进设置（和 master 收「托管」同一个断点），其余在屏内
    const out = await page.evaluate(() => [...document.querySelectorAll('.top .icons .ib.refresh')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > innerWidth + 0.5 || b.left < -0.5); }).length);
    expect(out).toBe(0);
    if (page.viewportSize()!.width <= 460) {
      await expect(btn).toHaveCount(0);
      await page.locator('.top [data-act="settings"]').click();
      await expect(btn).toHaveCount(1);
      const r = (await btn.boundingBox())!;
      expect(r.height).toBeGreaterThanOrEqual(44);
    } else {
      await expect(btn).toHaveCount(1); // 牌桌
      // 右上角：在顶栏右半边、离顶边不远，点击区够大
      const r = (await btn.boundingBox())!;
      expect(r.x).toBeGreaterThan(vp!.width / 2);
      expect(r.y).toBeLessThan(80);
      expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(28);
    }
    // 英文
    await page.goto('/?lang=en');
    if (narrow) await page.click('[data-act="quick"]');
    await expect(page.locator('[data-act="refresh"]:visible').first()).toHaveAttribute('aria-label', 'Refresh');
  });

  test('牌局中点刷新：不弹确认框，刷完回到原座位、接着打这一局', async ({ page }) => {
    let dialogs = 0;
    page.on('dialog', (d) => { dialogs++; void d.dismiss(); });
    await roomWithBots(page, 'zh');
    const before = await page.evaluate(() => { const v = (window as any).__mj.view; return { me: v.me, code: v.code, hand: v.handNo, name: v.seats[v.me].name }; });
    const nav = page.waitForEvent('framenavigated');
    if (page.viewportSize()!.width <= 460) await page.locator('.top [data-act="settings"]').click();
    await page.locator('[data-act="refresh"]:visible').click();
    await nav;
    await page.waitForFunction(() => (window as any).__mj?.view?.game);
    const vp = page.viewportSize();
    if (vp && vp.height > vp.width && vp.width < 600) await page.locator('[data-act="keepPortrait"]').click({ timeout: 3000 }).catch(() => {});
    await expect(page.locator('.hand .t').first()).toBeVisible();
    const after = await page.evaluate(() => { const v = (window as any).__mj.view; return { me: v.me, code: v.code, hand: v.handNo, name: v.seats[v.me].name, stage: v.stage, watch: (window as any).__mj.watch }; });
    expect(after).toMatchObject({ me: before.me, code: before.code, hand: before.hand, name: before.name, stage: 'playing', watch: false });
    expect(dialogs).toBe(0);
  });

  test('有新版本（在牌局中）：刷新按钮亮小红点', async ({ page }) => {
    let fake: string | null = null;
    await page.route('**/api/health', async (route) => {
      if (!fake) return route.continue();
      await route.fulfill({ json: { ok: true, version: 'dev', build: fake } });
    });
    await roomWithBots(page, 'zh');
    await expect(page.locator('.ib.refresh .rdot')).toHaveCount(0);
    fake = '29991231235959';
    await page.evaluate(() => (window as any).__mjUpdater.check());
    if (page.viewportSize()!.width <= 460) {
      // 竖屏：齿轮亮红点，设置里的刷新也带红点
      const dot = await page.locator('.top [data-act="settings"]').evaluate((e) => getComputedStyle(e, '::after').backgroundColor);
      expect(dot).toBe('rgb(229, 67, 42)');
      await page.locator('.top [data-act="settings"]').click();
    }
    const b = page.locator('[data-act="refresh"]:visible');
    await expect(b.locator('.rdot')).toHaveCount(1);
    await expect(b).toHaveAttribute('aria-label', '刷新（有新版本）');
  });
});
