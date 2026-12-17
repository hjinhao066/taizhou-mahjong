// 老大 12-13：牌河「写实」模式（牌随手扔在桌子中间，乱而不杂）。在真实牌局里冻住推送，自己造四家牌河，量：
// 切换存本地；第二版环形：每家只在自己扇区、贴着圆盘不压圆盘、不出桌不压手牌按钮、叠压 ≤1/3；重画坐标不变；只有最后一张醒目；读屏顺序按出牌先后。
// 截图（整齐 vs 写实，iPad 横屏、手机横屏）存到 RIVER_SHOTS 指定的目录。
import { expect, test, type Page } from '@playwright/test';
import { roomWithBots, waitMyTurn } from './helpers';
import { area, overlap } from '../src/client/river-core';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('mj-tut-off', '1');
    localStorage.setItem('mj-hint-off', '1');
    localStorage.setItem('mj-wildtip-off', '1'); // 得的提示卡会盖住上面的牌河（截图用）
    const w = window as any;
    w.__hold = false; w.__fake = false;
    const send0 = WebSocket.prototype.send;
    WebSocket.prototype.send = function (this: WebSocket, d: any) { if (w.__hold && typeof d === 'string' && d.includes('"act"')) return; return send0.call(this, d); };
    const Orig = WebSocket;
    class W extends Orig {
      constructor(u: string | URL, p?: string | string[]) {
        super(u, p); w.__ws = this;
        this.addEventListener('message', (e) => { try { const m = JSON.parse(String(e.data)); if (m.t === 'state' && !w.__fake) w.__last = m; } catch { /* ping */ } });
      }
      set onmessage(fn: any) { super.onmessage = (e: MessageEvent) => { if (w.__hold && !w.__fake) return; fn(e); }; }
      get onmessage() { return super.onmessage; }
    }
    (window as any).WebSocket = W;
  });
});

const POS = ['bottom', 'right', 'top', 'left'] as const; // 座位 me+0..3
/** 冻住推送，四家各 n 张牌河（上家刚打了最后一张），手牌不动；返回每家的牌河 id（按出牌先后） */
async function push(page: Page, n: number): Promise<Record<string, number[]>> {
  return page.evaluate((n) => {
    const w = window as any;
    w.__hold = true;
    const m = structuredClone(w.__last), g = m.game, me = m.me;
    const used = new Set<number>(g.players[me].hand);
    const pool = Array.from({ length: 136 }, (_, i) => i).filter((i) => !used.has(i));
    const out: Record<string, number[]> = {};
    ['bottom', 'right', 'top', 'left'].forEach((p, k) => {
      const seat = (me + k) % 4, d = pool.splice(0, n);
      g.players[seat].discards = d; g.players[seat].melds = []; out[p] = d;
    });
    const left = (me + 3) % 4;
    g.phase = 'play'; g.turn = me; g.drawn = -1; g.legal = null; g.rob = null; g.waiting = [];
    g.discard = { seat: left, tile: out.left[out.left.length - 1] };
    g.deadline = 15000; g.seq = (w.__seq = (w.__seq ?? g.seq) + 1);
    w.__fake = true; w.__ws.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(m) })); w.__fake = false;
    return out;
  }, n);
}
async function rerender(page: Page) {
  await page.click('[data-act="settings"]'); // 打开设置再关上：整页重画两次
  await page.locator('.set-panel [data-act="closeOverlay"]').click();
}
/** 等牌河换档的过渡（位置、角度、大小）走完再量 */
const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().every((a) => !(a instanceof CSSTransition) || a.playState !== 'running'));
const rects = (page: Page) => page.locator('.river .t').evaluateAll((els) => Object.fromEntries(els.map((e) => { const r = e.getBoundingClientRect(); return [(e as HTMLElement).dataset.id, [r.left, r.top, r.width, r.height]]; })));

async function setNat(page: Page, on: boolean) {
  await page.click('[data-act="settings"]');
  await page.click(`.set-panel [data-act="setRiver"][data-v="${on ? 'nat' : 'tidy'}"]`);
  await expect(page.locator('html')).toHaveAttribute('data-river', on ? 'nat' : 'tidy');
  await page.locator('.set-panel [data-act="closeOverlay"]').click();
}

/** 几何检查（第二版，环形）：在牌桌自己的坐标里（offsetLeft/Top + 行内 rotate，不受 3D 倾斜影响）算每张牌转过后的四个角：
 *  不出牌桌、不压中间圆盘、每家只在自己那一侧的扇区（按牌桌对角线分）；任意一张被后打的牌盖住的面积 ≤ 1/3；屏幕上不压手牌和按钮。 */
async function geometry(page: Page) {
  const g = await page.evaluate(() => {
    const board = document.querySelector('.board') as HTMLElement, dial = document.querySelector('.dial') as HTMLElement;
    const hit = (a: DOMRect, b: DOMRect, pad = 0) => a.left < b.right - pad && b.left < a.right - pad && a.top < b.bottom - pad && b.top < a.bottom - pad;
    const avoid = ['.me .hand', '.actions'].map((s) => document.querySelector(s)?.getBoundingClientRect()).filter((r) => r && r.width) as DOMRect[];
    const rivers = [...document.querySelectorAll('.river')].map((r) => ({
      cls: r.className,
      tiles: [...r.querySelectorAll<HTMLElement>('.t')].map((t) => {
        const w = t.offsetWidth, h = t.offsetHeight, cx = t.offsetLeft + w / 2, cy = t.offsetTop + h / 2, a = ((parseFloat(t.style.rotate) || 0) * Math.PI) / 180;
        const c = Math.cos(a), s = Math.sin(a);
        const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [cx + (u * w / 2) * c - (v * h / 2) * s, cy + (u * w / 2) * s + (v * h / 2) * c]);
        const sr = t.getBoundingClientRect();
        return { id: t.dataset.id, pts, onUi: avoid.some((o) => hit(sr, o, 3)) };
      }),
    }));
    return { W: board.offsetWidth, H: board.offsetHeight, dr: dial.offsetWidth / 2, rivers };
  });
  const bad: string[] = [];
  const C: Record<string, number> = { 'r-r': 0, 'r-b': Math.PI / 2, 'r-l': Math.PI, 'r-t': -Math.PI / 2 };
  for (const rv of g.rivers) {
    const side = Object.keys(C).find((k) => rv.cls.includes(k))!;
    for (const t of rv.tiles) {
      if (t.onUi) bad.push(`${side} 牌 ${t.id} 压到手牌或按钮`);
      for (const [x, y] of t.pts) {
        if (x < -1 || y < -1 || x > g.W + 1 || y > g.H + 1) { bad.push(`${side} 牌 ${t.id} 出了牌桌`); break; }
        const dx = x - g.W / 2, dy = y - g.H / 2;
        if (Math.hypot(dx, dy) < g.dr - 0.5) { bad.push(`${side} 牌 ${t.id} 压到圆盘`); break; }
        if (Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - C[side]), Math.cos(Math.atan2(dy, dx) - C[side]))) > (side === 'r-l' || side === 'r-r' ? Math.atan2(g.H, g.W) : Math.PI / 2 - Math.atan2(g.H, g.W)) + 0.02) { bad.push(`${side} 牌 ${t.id} 越过扇区`); break; }
      }
    }
    const P = rv.tiles.map((t) => t.pts as [number, number][]);
    for (let i = 0; i < P.length; i++) {
      let cov = 0;
      for (let j = i + 1; j < P.length; j++) cov += overlap(P[i], P[j]);
      if (cov / area(P[i]) > 1 / 3 + 0.01) bad.push(`${side} 第 ${i} 张被盖住 ${(cov / area(P[i]) * 100).toFixed(0)}%`);
    }
  }
  return bad;
}

test('设置里切「写实」：存在本地、刷新还在；切回「整齐」恢复原来的排法', async ({ page }) => {
  await roomWithBots(page);
  expect(await waitMyTurn(page)).toBe(true);
  await expect(page.locator('html')).toHaveAttribute('data-river', 'tidy');
  await setNat(page, true);
  expect(await page.evaluate(() => localStorage.getItem('mj-river'))).toBe('nat');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-river', 'nat');
  const vp = page.viewportSize()!;
  if (vp.height > vp.width && vp.width < 600) await page.click('[data-act="keepPortrait"]'); // 竖屏刷新后又会提示横过来
  expect(await waitMyTurn(page)).toBe(true);
  await push(page, 6);
  await expect(page.locator('.river .t[style*="rotate"]')).toHaveCount(24);
  await setNat(page, false);
  expect(await page.evaluate(() => localStorage.getItem('mj-river'))).toBe('tidy');
  expect(await page.locator('.river .t[style*="rotate"]').count()).toBe(0);
});

for (const n of [5, 14, 24]) {
  test(`写实 ${n} 张：都在自家扇区、不压圆盘、不出桌、叠压 ≤1/3；只有最后一张醒目；重画坐标不变；最后一张标记在、在最上面；读屏顺序按出牌先后`, async ({ page }, info) => {
    await roomWithBots(page);
    expect(await waitMyTurn(page)).toBe(true);
    await setNat(page, true);
    const d = await push(page, n);
    await expect(page.locator('.river .t')).toHaveCount(4 * n);
    await settled(page);
    expect(await geometry(page), info.project.name).toEqual([]);
    // 重画前后坐标一样
    const a = await rects(page);
    await rerender(page);
    await settled(page);
    const b = await rects(page);
    for (const k of Object.keys(a)) for (let i = 0; i < 4; i++) expect(Math.abs(a[k][i] - b[k][i]), `牌 ${k}`).toBeLessThan(0.6);
    // 最后一张：只有一张、在上家牌河、z 序最高、橙红标记
    const last = page.locator('.river .t.last');
    await expect(last).toHaveCount(1);
    expect(await last.getAttribute('data-id')).toBe(String(d.left[n - 1]));
    expect(await last.evaluate((e) => getComputedStyle(e, '::after').backgroundColor)).toBe('rgb(255, 89, 0)');
    // 别家各自刚打的那张同样标橙点，只有全桌最后一张加亮框
    const rec = page.locator('.river .t.recent');
    expect(await rec.count()).toBeGreaterThan(0);
    for (const bg of await rec.evaluateAll((els) => els.map((e) => getComputedStyle(e, '::after').backgroundColor))) expect(bg).toBe('rgb(255, 89, 0)');
    expect(await last.evaluate((e) => { const z = (x: Element) => Number(getComputedStyle(x).zIndex) || 0; return [...e.parentElement!.children].every((s) => s === e || z(s) < z(e)); })).toBe(true);
    // 牌多了换档（缩小、换格子）时滑过去，不一下跳：位置、角度、--k 都有过渡；层级不比听牌条（29）高
    const tr = await last.evaluate((e) => ({ t: getComputedStyle(e).transitionProperty, r: getComputedStyle(e.parentElement!).transitionProperty, z: Number(getComputedStyle(e).zIndex) }));
    expect(tr.t).toContain('left'); expect(tr.t).toContain('rotate'); expect(tr.r).toContain('--k'); expect(tr.z).toBeLessThan(28);
    // 读屏顺序（DOM 顺序）= 出牌先后
    for (const [p, cls] of [['top', 'r-t'], ['left', 'r-l'], ['right', 'r-r'], ['bottom', 'r-b']] as const)
      expect(await page.locator(`.river.${cls} .t`).evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.id)))).toEqual(d[p]);
  });
}

test('截图：整齐 vs 写实（iPad 横屏、手机横屏）', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop' || !process.env.RIVER_SHOTS, '只在 desktop 项目、给了 RIVER_SHOTS 时出图');
  await roomWithBots(page);
  expect(await waitMyTurn(page)).toBe(true);
  for (const [name, w, h] of [['ipad-landscape', 1180, 820], ['phone-landscape', 844, 390]] as const) {
    await page.setViewportSize({ width: w, height: h });
    for (const mode of ['tidy', 'nat'] as const) {
      await setNat(page, mode === 'nat');
      await push(page, 14);
      await settled(page);
      await expect(page.locator('.callout')).toHaveCount(0, { timeout: 4000 }); // 开局骰子提示过去了再拍
      if (mode === 'nat') expect(await geometry(page), name).toEqual([]); // 整齐模式 14 张时左右两家本来就会多出一列，不在这次改动范围
      await page.screenshot({ path: `${process.env.RIVER_SHOTS}/${mode === 'nat' ? 'natural' : 'tidy'}-${name}.png` });
    }
  }
});

async function checkMarkers(page: Page) {
  const marks = await page.locator('.river .t:is(.recent,.last)').evaluateAll(tiles => tiles.map(el => {
    const style = getComputedStyle(el, '::after');
    const n = (v: string) => parseFloat(v);
    const label = el.querySelector<HTMLElement>('.tl');
    return {
      orange: style.backgroundColor === 'rgb(255, 89, 0)',
      inside: n(style.right) >= 0 && n(style.top) >= 0 && n(style.top) + n(style.height) <= el.clientHeight,
      clear: n(style.left) > (label ? label.offsetLeft + label.offsetWidth : 0),
    };
  }));
  expect(marks).toEqual(Array(4).fill({orange:true, inside:true, clear:true}));
}

test('新手直接开局，单排和双排开局弃牌清晰，牌多后缩小', async ({page}, info) => {
  test.skip(info.project.name === 'phone-portrait');
  const phone = info.project.name === 'phone-landscape';
  if (phone) {
    await page.setViewportSize({width:956, height:440});
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {insets:{left:62, right:62, bottom:20, top:0}});
  }
  await page.goto('/?lang=en');
  await expect(page.locator('link[rel=icon][type="image/svg+xml"]')).toHaveAttribute('href','/mahjong.svg?v=trio');
  await expect.poll(() => page.locator('.brand-mark').evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({path:info.outputPath('home.png'),scale:'css'});
  await page.click('[data-act=quick]');
  const start = page.locator('[data-act=start]');
  await expect(start).toBeInViewport();
  await expect(start).toHaveText('Start game');
  await expect(page.locator('.fill-note')).toContainText('Bots fill open seats');
  await expect(page.locator('[data-act=five][data-v="1"]')).toHaveText('5 rounds');
  await page.screenshot({path:info.outputPath('lobby.png'), scale:'css'});
  await start.click();
  await page.locator('.hand .t').first().waitFor();
  await push(page, 3);
  await page.locator('.callout').first().waitFor({state:'hidden'});
  const width = () => page.locator('.r-b .t').first().evaluate(e => (e as HTMLElement).offsetWidth);
  await page.evaluate(async () => { await Promise.all([...document.querySelectorAll<HTMLImageElement>('.me img,.river img')].map(img => img.decode())); });
  const initial = await width();
  await checkMarkers(page);
  const clear = () => page.locator('.river .t').evaluateAll(tiles => {
    const avoid = [...document.querySelectorAll('.dial,.me .hand,.scene > .hint:not([hidden])')].map(e => e.getBoundingClientRect());
    return tiles.every(t => {
      const b = t.getBoundingClientRect();
      return avoid.every(a => b.right <= a.left || a.right <= b.left || b.bottom <= a.top || a.bottom <= b.top);
    });
  });
  expect(await clear()).toBe(true);
  await page.screenshot({path:info.outputPath('one.png'), scale:'css'});
  await page.click('.top [data-act=settings]');
  await page.click('[data-act=setHandSize][data-v=large]');
  await page.click('.set-panel [data-act=closeOverlay]');
  const big = await width();
  await checkMarkers(page);
  const label = await page.locator('.river .t .tl').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  console.log('size:', { initial, big, label });
  expect.soft(label).toBeGreaterThanOrEqual(phone ? 8 : 10);
  expect(await clear()).toBe(true);
  await page.screenshot({path:info.outputPath('two.png'), scale:'css'});
  expect.soft(initial).toBeGreaterThanOrEqual(phone ? 36 : 45);
  expect.soft(big).toBeGreaterThanOrEqual(phone ? 25 : 35);
  await push(page, 16);
  expect(await clear()).toBe(true);
  expect.soft(await width()).toBeLessThan(big);
  await push(page, 2);
  await setNat(page, true);
  await settled(page);
  await checkMarkers(page);
  await page.screenshot({path:info.outputPath('natural.png'), scale:'css'});
  expect.soft(await width()).toBeGreaterThanOrEqual(phone ? 17 : 27);
  expect(await geometry(page)).toEqual([]);
});
