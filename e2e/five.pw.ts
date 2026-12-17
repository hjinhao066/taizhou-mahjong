// 好友五局小赛（赛制开关、结算成绩单、再赛五局）的浏览器流程：真实 Room.handle、真人托管连打 5 局（只替换传输层和时钟），页面里真点。
// 房主开「五局赛」→ 局号 x/5 → 第 1–4 局紧凑赛况（本人排名、展开榜）→ 第 5 局成绩单（分享/复制/看原结算、主按钮「再赛五局」）→ 原桌重赛清零。
import { expect, test, type Page } from '@playwright/test';
import { Room } from '../src/server/room';
import { fakeIO } from '../test/helpers';

const CJK = /[㐀-鿿]/;
test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone-portrait', '尺寸在用例里自己设，只跑一遍'));

async function open(page: Page, w: number, h: number, lang: 'zh' | 'en') {
  await page.setViewportSize({ width: w, height: h });
  const errors: string[] = [], downloads: string[] = [];
  let tick!: (ms: number) => void;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('download', (d) => downloads.push(d.suggestedFilename()));
  await page.routeWebSocket(/\/ws\?/, (ws) => {
    const { io, run } = fakeIO(1);
    tick = run;
    io.watchers = () => 0;
    io.send = (id, msg) => { if (id === 'qa') ws.send(msg); };
    const room = Room.create('66621', io);
    room.d.picked = ['qa'];
    ws.onMessage((raw) => {
      if (raw === 'ping') return ws.send('pong');
      const m = JSON.parse(String(raw));
      const err = room.handle('qa', m);
      if (err && m.t !== 'next') errors.push(m.t + ':' + String(err));
      // 点「开始」「下一局」会取消托管；这里每次开局后马上替真人挂上，一局靠时钟自己打完
      if (m.t === 'start' || m.t === 'next') room.handle('qa', { t: 'auto' });
    });
    room.connect('qa', 'Ix');
  });
  await page.addInitScript(() => {
    for (const k of ['mj-tut-off', 'mj-hint-off', 'mj-legend-off']) localStorage.setItem(k, '1');
    localStorage.setItem('mj-name', 'Ix');
    const w = window as any;
    w.__shared = []; w.__copied = []; w.__cancel = false;
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d: any) => {
      if (w.__cancel) throw new DOMException('cancel', 'AbortError');
      w.__shared.push(d.files ? 'file' : 'text');
    } });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (s: string) => { w.__copied.push(s); } } });
  });
  await page.goto('/?lang=' + lang);
  await page.click('[data-act=quick]');
  return { tick: (ms: number) => tick(ms), errors, downloads };
}

/** 时钟往前推，直到这局的结算页出来 */
async function playOut(page: Page, tick: (ms: number) => void) {
  const settle = page.locator('.sheet.settle');
  await expect(settle).toBeHidden(); // 上一局的结算页必须已关，不然会把它当成这局打完了
  for (let i = 0; i < 800; i++) {
    if (await settle.isVisible()) return;
    // 托管遇到胡牌会交还本人。模拟真人点击确认，不能让虚拟时钟直接走到超时。
    const win = page.locator('.actions [data-act=hu]');
    if (await win.isVisible()) await win.click();
    tick(2500);
    await page.waitForTimeout(12);
  }
  throw new Error('一局没打完');
}
/** 点「下一局/再赛五局」并等结算页关掉。客户端对 next 有 400ms 防抖（lastNextAt），被吞了就隔 450ms 再点 */
async function nextHand(page: Page) {
  const settle = page.locator('.sheet.settle');
  for (let i = 0; i < 6 && (await settle.isVisible()); i++) {
    const b = page.locator('.settle [data-act=next]');
    if (await b.count()) await b.click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(450);
  }
  await expect(settle).toBeHidden();
}
/** 屏上还看得见的聊天气泡：至多一条，字不溢出气泡，且不压在内容和操作上。
 *  内容区只认 .st-body 自己的可见框（滚动容器里被裁掉的部分看不见，不能拿子元素的完整 rect 算）。 */
const bubbleClash = (page: Page) => page.evaluate(() => {
  const vis = [...document.querySelectorAll<HTMLElement>('.bubble')].filter((b) => getComputedStyle(b).display !== 'none' && !b.classList.contains('out'));
  const hit = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const things = [...document.querySelectorAll('.settle .st-body, .settle .sh-head, .settle .sh-foot button, .settle .five-skip-hint, .settle .sh-foot .wait')]
    .map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);
  return {
    n: vis.length,
    over: vis.some((b) => b.scrollWidth > b.clientWidth),
    clash: vis.some((b) => things.some((r) => hit(b.getBoundingClientRect(), r))),
  };
});
const inView = (page: Page, sel: string) => page.locator(sel).first().evaluate((el) => {
  const r = el.getBoundingClientRect();
  return r.top >= 0 && r.bottom <= innerHeight + 0.5 && r.left >= 0 && r.right <= innerWidth + 0.5 && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
});
const noHScroll = (page: Page) => page.locator('.st-body').evaluate((e) => e.scrollWidth - e.clientWidth);
const toastText = (page: Page) => page.locator('#toast.on').innerText();

for (const [w, h, lang] of [[390, 844, 'zh'], [844, 390, 'en']] as const) {
  test(`连打五局：局号、赛况、成绩单、分享复制、再赛清零 ${w}x${h} ${lang}`, async ({ page }) => {
    test.setTimeout(240_000);
    const z = lang === 'zh';
    const s = await open(page, w, h, lang);
    // 房主在大厅选「五局赛」，默认是散局
    await expect(page.locator('[data-act=five][data-v="0"]')).toHaveAttribute('aria-pressed', 'true');
    await page.click('[data-act=pace][data-v=fast]');
    await page.click('[data-act=five][data-v="1"]');
    await expect(page.locator('[data-act=five][data-v="1"]')).toHaveAttribute('aria-pressed', 'true');
    await page.click('[data-act=start]');
    if (w < 600 && h > w) await page.click('[data-act=keepPortrait]');
    await expect(page.locator('.hand .t').first()).toBeVisible();

    for (let n = 1; n <= 4; n++) {
      await expect(page.locator('.top .room b').first()).toHaveText(z ? `第 ${n}/5 局` : `Round ${n}/5`);
      await playOut(page, s.tick);
      // 第 1–4 局：紧凑赛况，不出成绩单；点开看榜；主按钮还是「下一局」且没被挡住
      const strip = page.locator('.five-strip .fs-tog');
      await expect(strip).toBeVisible();
      await expect(page.locator('.five-report')).toHaveCount(0);
      await expect(page.locator('.five-strip .fs-n')).toHaveText(`${n}/5`);
      await expect(strip).toContainText(z ? /你第 \d 名/ : /You: No\. \d/);
      expect(await inView(page, '.five-strip .fs-tog')).toBe(true);
      expect(await inView(page, '.settle [data-act=next]')).toBe(true);
      await expect(page.locator('.settle [data-act=next]')).toHaveText(z ? '下一局' : 'Next round');
      if (n === 2) {
        await strip.click();
        await expect(page.locator('#five-board .fr-row')).toHaveCount(4);
        await expect(page.locator('#five-board .fr-row.mine')).toHaveCount(1);
        expect(await noHScroll(page)).toBeLessThanOrEqual(1);
        await strip.click();
        await expect(page.locator('#five-board')).toHaveCount(0);
      }
      await nextHand(page);
    }

    // 第 5 局：成绩单
    await expect(page.locator('.top .room b').first()).toHaveText(z ? '第 5/5 局' : 'Round 5/5');
    await playOut(page, s.tick);
    const rep = page.locator('.five-report');
    await expect(rep).toBeVisible();
    await expect(page.locator('.five-strip')).toHaveCount(0);
    await expect(rep.locator('.fr-row')).toHaveCount(4);
    await expect(rep.locator('.fr-row.mine')).toHaveCount(1);
    await expect(rep.locator('.fr-row.mine .fr-sc .sc')).toHaveCount(5);
    await expect(rep.locator('.fr-seal')).toContainText(z ? /第 \d 名/ : /No\. \d/);
    await expect(rep.locator('.fr-note')).toContainText(z ? '不含房间累计分' : 'Only these five rounds count toward your match score.');
    await expect(rep.locator('.fr-note')).not.toContainText('not the room');
    await expect(page.locator('.settle [data-act=next]')).toHaveText(z ? '再赛五局' : 'Play 5 more');
    // 首屏：成绩单在 .st-body 最上面，分享和主按钮都看得到、够大
    expect(await page.evaluate(() => document.querySelector('.st-body')!.firstElementChild!.classList.contains('five-report'))).toBe(true);
    for (const sel of ['.five-report [data-act=shareFive]', '.five-report [data-act=copyFive]', '.settle [data-act=next]']) {
      expect(await inView(page, sel), sel).toBe(true);
      const b = (await page.locator(sel).boundingBox())!;
      expect(b.width, sel).toBeGreaterThanOrEqual(43.5);
      expect(b.height, sel).toBeGreaterThanOrEqual(43.5);
    }
    if (!z) expect(await rep.innerText()).not.toMatch(CJK);
    // 战报是主视觉：顶上没有这局的胡牌和单局分；气泡至多一条且不压内容
    await expect(page.locator('.settle .sh-head')).toHaveCount(0);
    const bc = await bubbleClash(page);
    expect(bc.n).toBeLessThanOrEqual(1);
    expect(bc.over).toBe(false);
    expect(bc.clash).toBe(false);

    // 各种屏宽：不横向溢出、分享和主按钮始终在视口里
    for (const [vw, vh] of [[320, 640], [360, 740], [440, 900], [768, 1024], [1280, 800], [667, 320]] as const) {
      await page.setViewportSize({ width: vw, height: vh });
      // 切到竖屏窄屏后战报还在、没有「请转横屏」弹窗盖住（成绩单不要求转横）
      await expect(page.locator('.st-body'), `${vw}x${vh} 结算`).toBeVisible();
      await expect(rep, `${vw}x${vh} 战报`).toBeVisible();
      await expect(page.locator('.rotate'), `${vw}x${vh} 转屏弹窗`).toHaveCount(0);
      await expect.poll(() => noHScroll(page), `${vw}x${vh} 横向溢出`).toBeLessThanOrEqual(1);
      // 英文标题最多两行（320 宽以前挤成三行）
      const h3 = await page.locator('.five-report .fr-top h3').evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));
      expect(h3, `${vw}x${vh} 标题行数`).toBeLessThanOrEqual(2);
      expect(await inView(page, '.five-report [data-act=shareFive]'), `${vw}x${vh} 分享`).toBe(true);
      expect(await inView(page, '.settle [data-act=next]'), `${vw}x${vh} 主按钮`).toBe(true);
    }
    await page.setViewportSize({ width: w, height: h });

    // 复制：点一下才复制，内容匿名（没有名字、房号）
    await page.click('.five-report [data-act=copyFive]');
    await expect.poll(() => page.evaluate(() => (window as any).__copied.length)).toBe(1);
    const copied: string = await page.evaluate(() => (window as any).__copied[0]);
    expect(copied).not.toContain('Ix');
    expect(copied).not.toContain('66621');
    await expect(page.locator('#toast.on')).toBeVisible();
    // 分享：取消不报错、不下载、不复制；再点一次成功
    await page.evaluate(() => { (window as any).__cancel = true; });
    await page.click('.five-report [data-act=shareFive]');
    await expect(page.locator('.five-report [data-act=shareFive]')).toBeEnabled();
    expect(await page.evaluate(() => (window as any).__shared.length)).toBe(0);
    expect(await page.evaluate(() => (window as any).__copied.length)).toBe(1);
    expect(s.downloads).toEqual([]);
    await page.evaluate(() => { (window as any).__cancel = false; document.getElementById('toast')?.classList.remove('on'); });
    await page.click('.five-report [data-act=shareFive]');
    await expect.poll(() => page.evaluate(() => (window as any).__shared.length)).toBe(1);
    await expect(page.locator('#toast.on')).toContainText(z ? '已分享' : 'shared');

    // 看原结算和复盘：展开在成绩单下面，成绩单还在；收起回来
    await expect(page.locator('.st-grid')).toHaveCount(0);
    await page.click('.five-report [data-act=fiveRaw]');
    await expect(page.locator('.st-grid')).toHaveCount(1);
    await expect(rep).toBeVisible();
    await expect(page.locator('[data-act=fiveRaw]')).toHaveAttribute('aria-expanded', 'true');
    // 展开后原结算的头（胡牌、这局分）出现，原结算第一行滚到可见
    await expect(page.locator('.settle .sh-head')).toHaveCount(1);
    expect(await page.evaluate(() => {
      const body = document.querySelector('.st-body')!, first = document.querySelector('.five-report + *')!;
      const b = body.getBoundingClientRect(), r = first.getBoundingClientRect();
      return r.top >= b.top - 1 && r.top < b.bottom - 20;
    })).toBe(true);
    await page.click('.five-report [data-act=fiveRaw]');
    await expect(page.locator('.st-grid')).toHaveCount(0);
    await expect(page.locator('.settle .sh-head')).toHaveCount(0);
    expect(await page.locator('.st-body').evaluate((e) => e.scrollTop)).toBe(0);

    // 再赛五局：原桌新赛，局号回到 1/5，赛况清零（第 1 局的五局分就是这局输赢）；不会自动开第六局
    await nextHand(page);
    await expect(page.locator('.top .room b').first()).toHaveText(z ? '第 1/5 局' : 'Round 1/5');
    await playOut(page, s.tick);
    await expect(page.locator('.five-strip .fs-n')).toHaveText('1/5');
    await expect(page.locator('.five-report')).toHaveCount(0);
    expect(await page.locator('.five-strip .fs-net').innerText()).toBe(await page.locator('.sh-head .big').innerText());
    expect(s.errors).toEqual([]);
  });
}

test('默认散局：局号照旧、结算没有赛况和成绩单、按钮还是「下一局」', async ({ page }) => {
  const s = await open(page, 844, 390, 'zh');
  await page.click('[data-act=start]');
  await expect(page.locator('.hand .t').first()).toBeVisible();
  await expect(page.locator('.top .room b').first()).toHaveText('第 1 局');
  await playOut(page, s.tick);
  await expect(page.locator('.five-strip, .five-report')).toHaveCount(0);
  await expect(page.locator('.settle [data-act=next]')).toHaveText('下一局');
  expect(s.errors).toEqual([]);
});
