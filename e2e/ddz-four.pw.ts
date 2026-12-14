// 四人两副斗地主（老大 12-13 同意开四人）：首页、大厅选 3/4 人（默认 3）；四人桌在 320、390 竖屏、568×320、844×390 横屏和桌面
// 整局每 300ms 量一次：不出界、名牌和出的牌互相不压、手牌不钻到名牌下；结算 4 行；英文零汉字；规则页四人一节；观战、刷新重连。
import { expect, test, type Page } from '@playwright/test';
import { contrastIssues } from './contrast';

const ddz = (page: Page) => page.evaluate(() => (window as any).__ddz());

async function openFour(page: Page, lang: 'zh' | 'en' = 'zh', name = 'Four') {
  await page.goto(`/ddz?lang=${lang}`);
  await page.evaluate((n) => localStorage.setItem('mj-name', n), name);
  await page.click('[data-act="homeMode"][data-v="four"]');
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list')).toBeVisible();
  await page.click('[data-act="pace"][data-v="fast"]');
}

/** 桌面上的块：出界、互相压住都记下来（同一种只记第一次，带坐标） */
function geometry() {
  const W = innerWidth, H = innerHeight, out: string[] = [];
  if (document.documentElement.scrollWidth > W + 1) out.push(`hscroll ${document.documentElement.scrollWidth}>${W}`);
  const box = (e: Element | null) => { if (!e) return null; const r = e.getBoundingClientRect(); return r.width && r.height ? r : null; };
  const name = (e: HTMLElement) => (e.dataset.pos ? e.className.split(' ')[0] + ':' + e.dataset.pos : e.dataset.act ? 'btn:' + e.dataset.act : e.className.split(' ')[0]);
  const xy = (r: DOMRect) => [r.left, r.top, r.right, r.bottom].map(Math.round).join(',');
  for (const e of document.querySelectorAll<HTMLElement>('.tbar > *, .plate, .spot > *, .mine .acts button, #hand .cd, .kitty')) {
    const r = box(e);
    if (r && (r.left < -0.5 || r.top < -0.5 || r.right > W + 0.5 || r.bottom > H + 0.5)) out.push(`out ${name(e)} ${xy(r)}`);
  }
  const groups: [string, Element][] = [
    ...[...document.querySelectorAll<HTMLElement>('.plate')].map((e): [string, Element] => [name(e), e]),
    ...[...document.querySelectorAll<HTMLElement>('.spot')].filter((e) => e.firstElementChild).map((e): [string, Element] => ['spot:' + e.dataset.pos, e.firstElementChild!]),
    ['hand', document.querySelector('#hand')!], ['acts', document.querySelector('.mine .acts')!], ['tbar', document.querySelector('.tbar')!],
  ].filter(([, e]) => box(e)) as [string, Element][];
  for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
    const [na, ea] = groups[i], [nb, eb] = groups[j];
    if (ea.contains(eb) || eb.contains(ea)) continue;
    const a = box(ea)!, c = box(eb)!;
    const ov = Math.max(0, Math.min(a.right, c.right) - Math.max(a.left, c.left)) * Math.max(0, Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top));
    if (ov > 6) out.push(`overlap ${na}×${nb} ${Math.round(ov)}px² [${xy(a)} / ${xy(c)}]`);
  }
  // 手牌第一排选起来的牌不能钻到自己名牌下面：选起高度 .18 张牌
  // 名牌不能被挤扁（矮横屏规则误伤过自己的名牌：高只剩 8px）；电脑的名字不被省略
  for (const p of document.querySelectorAll<HTMLElement>('.plate:not(.empty)')) {
    const r = box(p);
    if (r && r.height < 36) out.push(`flat ${name(p)} h=${Math.round(r.height)}`);
    const nm = p.querySelector<HTMLElement>('.nm');
    if (nm && /^(阿|小|老|Ah |Xiao |Lao )/.test(nm.textContent || '') && nm.scrollWidth > nm.clientWidth + 1) out.push(`trunc ${name(p)} ${nm.textContent}`);
  }
  // 用第一排的位置算（牌本身可能已经选起来了）：排顶 + .2 张牌的留白是牌没选时的顶，再往上 .18 张是选起后的顶
  const me = box(document.querySelector('.mine .plate')), row = document.querySelector('#hand .hrow'), first = document.querySelector('#hand .hrow .cd');
  if (me && row && first) {
    const r = first.getBoundingClientRect(), ch = r.height, top = row.getBoundingClientRect().top + ch * 0.2 - ch * 0.18;
    if (top < me.bottom - 0.5 && r.left < me.right && r.right > me.left) out.push(`raise-under-plate ${Math.round(top)}<${Math.round(me.bottom)}`);
  }
  return out;
}

/** 打完一整局，边打边量；我的回合照提示出（没有就不要） */
async function playMeasured(page: Page, label: string) {
  const seen = new Map<string, string>();
  const note = (xs: string[]) => { for (const x of xs) { const k = x.split(' ').slice(0, 2).join(' '); if (!seen.has(k)) seen.set(k, x); } };
  const end = Date.now() + 200_000;
  let maxN = 0;
  while (Date.now() < end) {
    if (await page.locator('.sheet.result').isVisible().catch(() => false)) break;
    note(await page.evaluate(geometry));
    maxN = Math.max(maxN, await page.locator('#hand .cd').count());
    const bid = page.locator('.acts [data-act="bid"]');
    if (await bid.first().isVisible().catch(() => false)) { await bid.last().click({ timeout: 800 }).catch(() => {}); continue; }
    if (await page.locator('.acts [data-act="play"]').isVisible().catch(() => false)) {
      await page.click('.acts [data-act="hint"]', { timeout: 800 }).catch(() => {});
      note(await page.evaluate(geometry)); // 选起的牌
      await page.click('.acts [data-act="play"]', { timeout: 800 }).catch(() => {});
      continue;
    }
    const pass = page.locator('.acts [data-act="pass"]');
    if (await pass.isVisible().catch(() => false)) { await pass.click({ timeout: 800 }).catch(() => {}); continue; }
    await page.waitForTimeout(150);
  }
  await expect(page.locator('.sheet.result')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.sheet.result tbody tr')).toHaveCount(4);
  // 关掉结算看桌上亮出的剩牌
  await page.click('.sheet.result [data-act="dismiss"]');
  await page.waitForTimeout(300);
  note(await page.evaluate(geometry));
  expect([...seen.values()], `${label}（手牌最多 ${maxN} 张）`).toEqual([]);
  return maxN;
}

const SIZES: [number, number][] = [[320, 640], [390, 844], [568, 320], [844, 390], [1366, 820]];
for (const [w, h] of SIZES) {
  test(`四人桌 ${w}×${h}：整局不出界、不互相压，结算 4 行`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', '视口在测试里自己设');
    const mobile = w < 900;
    for (const lang of ['zh', 'en'] as const) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      await page.addInitScript(() => localStorage.setItem('mj-legend-off', '1'));
      await openFour(page, lang);
      expect(await page.evaluate(geometry)).toEqual([]);
      await page.click('[data-act="start"]');
      await expect(page.locator('#hand .cd').first()).toBeVisible();
      expect((await ddz(page)).view.g.counts).toEqual([25, 25, 25, 25]);
      await playMeasured(page, `${w}×${h} ${lang}`);
      if (lang === 'en') {
        const cjk = await page.evaluate(() => (document.querySelector('.table') as HTMLElement).innerText.match(/[　-鿿＀-￯]/g));
        expect(cjk).toBeNull();
      }
      await page.screenshot({ path: `test-results/ddz4-${w}x${h}-${lang}-end.png` });
      await ctx.close();
    }
  });
}

test('首页和大厅：3 人 / 4 人可选，默认 3 人；选了 4 人记住，大厅里房主能换回 3 人', async ({ page }) => {
  await page.goto('/ddz?lang=zh');
  await page.evaluate(() => { localStorage.removeItem('ddz-mode'); localStorage.setItem('mj-name', 'Four'); });
  await page.reload();
  await expect(page.locator('[data-act="homeMode"][data-v="classic"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-act="homeMode"][data-v="four"]')).toHaveAttribute('aria-checked', 'false');
  await page.click('[data-act="homeMode"][data-v="four"]');
  await page.reload();
  await expect(page.locator('[data-act="homeMode"][data-v="four"]')).toHaveAttribute('aria-checked', 'true');
  await page.click('[data-act="quick"]');
  await expect(page.locator('.seat-list > li')).toHaveCount(4);
  await page.click('[data-act="mode"][data-v="classic"]');
  await expect(page.locator('.seat-list > li')).toHaveCount(3);
  await page.click('[data-act="mode"][data-v="four"]');
  await expect(page.locator('.seat-list > li')).toHaveCount(4);
});

test('规则页：四人房间里四人一节在最前面、标本房间，对比度 AA；首页深链也有四人一节', async ({ page }) => {
  await openFour(page, 'zh');
  await page.click('.tbar [data-act="rules"]');
  const body = page.locator('.sheet.rules .rules-body');
  await expect(body.locator('h2').first()).toContainText('四人两副');
  await expect(body.locator('h2').first().locator('.cur')).toHaveText('本房间');
  await expect(body).toContainText('天王炸');
  await page.waitForTimeout(300);
  expect(await contrastIssues(page, '.sheet.rules')).toEqual([]);
  await page.goto('/ddz?rules=1&lang=en');
  const b2 = page.locator('.sheet.rules .rules-body');
  await expect(b2).toContainText('4 players, two decks');
  await expect(b2.locator('.cur')).toHaveCount(0);
  expect(await b2.evaluate((e) => (e as HTMLElement).innerText.match(/[　-鿿＀-￯]/g))).toBeNull();
});

test('新手卡片提四人局', async ({ page }) => {
  await page.goto('/ddz?lang=zh');
  await expect(page.locator('.howto')).toContainText('4 人局用两副牌');
});

test('四人局观战：4 个名牌、看不到手牌；打牌的人刷新后回到原座位、手牌张数不变', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'desktop', '和尺寸无关');
  await openFour(page, 'zh', 'Host');
  await page.click('[data-act="start"]');
  await expect(page.locator('#hand .cd').first()).toBeVisible();
  const code = (await ddz(page)).view.code;
  const ctx = await browser.newContext();
  const w = await ctx.newPage();
  await w.goto(`/ddz?room=${code}&watch=1&lang=zh`);
  await expect(w.locator('.table .plate')).toHaveCount(4);
  await expect(w.locator('#hand')).toHaveCount(0);
  const wv = await w.evaluate(() => (window as any).__ddz().view);
  expect(wv.me).toBe(-1);
  expect(wv.g.hand).toBeNull();
  await ctx.close();
  const before = (await ddz(page)).view;
  await page.reload();
  await expect(page.locator('#hand .cd').first()).toBeVisible();
  const after = (await ddz(page)).view;
  expect(after.me).toBe(before.me);
  expect(after.mode).toBe('four');
  expect(after.g.hand.length).toBe(after.g.counts[after.me]);
});
