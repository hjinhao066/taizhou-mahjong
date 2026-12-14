// 横屏左右两家（老大 12-14 第二、三张截图）：副露、暗牌挪到名牌内侧（左家放名牌右边、右家放名牌左边，竖排，顶跟名牌对齐），
// 名牌下面空出来，不再压到我的头像；牌打多了（第 7 局、每家 2～4 组副露含杠、牌河长、连庄、牌面）四家名牌、副露、头像、
// 聊天按钮、牌河两两不重叠；名牌里的连庄、分数、牌面整行可见；写实牌河也一样。安全区用 CDP 模拟。
import { expect, test, type Browser, type Page } from '@playwright/test';
import { installFreeze } from './freeze';
import { roomWithBots } from './helpers';

// [宽, 高, 左右安全区]：874×300 ≈ iPhone Safari 横屏带地址栏和标签栏；874×340 主屏幕被让掉顶部；874×402 全屏
export const SIZES = [[874, 300, 62], [874, 340, 62], [874, 402, 62], [844, 390, 47], [568, 320, 0]] as const;

export async function lateTable(browser: Browser, [w, h, safe]: readonly number[], lang: string, river: 'tidy' | 'nat') {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride' as any, { insets: { left: safe, right: safe, top: 0, bottom: safe ? 20 : 0 } });
  await installFreeze(page);
  await page.addInitScript(([lang, river]) => { localStorage.setItem('mj-wildtip-off', '1'); localStorage.setItem('mj-lang', lang); localStorage.setItem('mj-river', river); }, [lang, river] as const);
  await roomWithBots(page);
  await page.locator('.hand .t').first().waitFor();
  await page.evaluate(() => {
    const w = window as any;
    w.__hold = true;
    w.__push = (v: any) => { w.__fake = true; w.__ws.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(v) })); w.__fake = false; };
  });
  return { ctx, page };
}

/** 打到后半局：每家 melds 组副露（含杠），牌河 rv 张，左家坐庄连庄 2，名牌带牌面 */
export async function pushLate(page: Page, melds: number, rv: number) {
  await page.evaluate(([melds, rv]) => {
    const w = window as any, v = structuredClone(w.__last), g = v.game;
    v.streak = 2; // 局号不改：改了会当成新开一局、放掷骰动画
    const left = (v.me + 3) % 4;
    g.dealer = left;
    const M = [
      { type: 'peng', tiles: [36, 37, 38] }, { type: 'gang', tiles: [40, 41, 42, 43] }, { type: 'chi', tiles: [44, 48, 52], claimed: 48 },
      { type: 'gang', tiles: [56, 57, 58, 59] },
    ];
    let id = 60;
    for (let s = 0; s < 4; s++) {
      const p = g.players[s];
      const n = s === v.me ? Math.min(2, melds) : melds;
      p.melds = M.slice(0, n).map((m) => ({ ...m, tiles: m.tiles.map((t) => t + s * 0) }));
      p.discards = Array.from({ length: rv }, () => (id++ % 136));
      p.flowers = s === left ? [132, 133] : [];
      if (s === v.me) p.hand = p.hand.slice(0, 16 - 3 * n + (p.hand.length % 3 === 2 ? 1 : 0));
      else p.handCount = 16 - 3 * n;
      v.seats[s].score = [35, -14, -12, -9][s];
    }
    g.pub = [10, 40, 40, 40];
    w.__push(v);
  }, [melds, rv] as const);
  await page.waitForTimeout(250);
}

/** 两两重叠：名牌（含头像）、副露、暗牌、聊天按钮、牌河的牌、方位盘 */
export async function clashes(page: Page) {
  return page.evaluate(() => {
    const R = (e: Element) => e.getBoundingClientRect();
    const groups: [string, DOMRect][] = [];
    const add = (name: string, sel: string) => document.querySelectorAll(sel).forEach((e) => { const r = R(e); if (r.width && r.height) groups.push([name, r]); });
    for (const p of ['left', 'right']) { add(p + '.plate', `.opp-${p} .plate`); add(p + '.meld', `.opp-${p} .melds .t`); add(p + '.back', `.opp-${p} .backs .t`); }
    add('top.plate', '.opp-top .plate'); add('top.meld', '.opp-top .melds .t'); add('top.back', '.opp-top .backs .t');
    add('me.plate', '.me > .plate'); add('me.chat', '.me [data-act="chatOpen"], .me .chatb'); add('me.fl', '.me > .fl'); add('me.meld', '.me .melds .t, .me .ml .t'); add('me.hand', '.me .hand .t');
    add('river', '.board .river .t'); add('dial', '.board .dial');
    const owner = (n: string) => n.split('.')[0];
    const out: string[] = [];
    for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
      const [a, ra] = groups[i], [b, rb] = groups[j];
      if (owner(a) === owner(b) && a !== 'river' && !(a.endsWith('plate') !== b.endsWith('plate') && (a.endsWith('meld') || b.endsWith('meld') || a.endsWith('back') || b.endsWith('back')))) continue; // 同一家自己的牌之间不算，名牌和自己的牌要算
      if (a === 'river' && b === 'river') continue;
      const ov = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), oh = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (ov > 1 && oh > 1) out.push(`${a}×${b}`);
    }
    return [...new Set(out)];
  });
}

/** 名牌里每一行（名字、花、连庄、分数、牌面）都整行看得见：没被裁、没出屏、没被别的东西盖住 */
async function plateRows(page: Page) {
  return page.evaluate(() => {
    const bad: string[] = [];
    for (const pi of document.querySelectorAll('.opp-side .pi, .opp-top .pi, .me > .plate .pi')) {
      for (const el of pi.querySelectorAll(':scope > *, .tag')) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) { bad.push('off:' + el.className); continue; }
        for (const [x, y] of [[r.left + r.width / 2, r.top + 2], [r.left + r.width / 2, r.bottom - 2]]) {
          const hit = document.elementFromPoint(x, y);
          if (hit && !pi.contains(hit) && !hit.contains(pi)) bad.push(`${el.className || el.tagName}<-${hit.className || hit.tagName}`);
        }
      }
    }
    return bad;
  });
}

test('横屏左右两家：副露在名牌内侧，牌越打越多也和名牌、头像、聊天、牌河两两不重叠', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', '自己设视口和安全区');
  test.setTimeout(240_000);
  for (const size of SIZES) for (const lang of ['zh', 'en']) for (const river of ['tidy', 'nat'] as const) {
    const { ctx, page } = await lateTable(browser, size, lang, river);
    for (const [melds, rv] of [[2, 10], [4, 20]] as const) {
      await pushLate(page, melds, rv);
      const tag = `${size[0]}×${size[1]} ${lang} ${river} 副露${melds}`;
      expect(await clashes(page), tag).toEqual([]);
      expect(await plateRows(page), tag).toEqual([]);
      const g = await page.evaluate(() => {
        const R = (s: string) => document.querySelector(s)!.getBoundingClientRect();
        const lp = R('.opp-left .plate'), lc = R('.opp-left .cols'), rp = R('.opp-right .plate'), rc = R('.opp-right .cols');
        return { lIn: lc.left >= lp.right - 1, rIn: rc.right <= rp.left + 1, lTop: Math.abs(lc.top - lp.top), rTop: Math.abs(rc.top - rp.top),
          melds: document.querySelectorAll('.opp-left .melds .meld').length, backsH: R('.opp-left .backs').height };
      });
      expect(g.lIn && g.rIn, tag + ' 副露在名牌内侧').toBe(true);
      expect(Math.max(g.lTop, g.rTop), tag + ' 顶跟名牌对齐').toBeLessThan(12);
      expect(g.melds, tag).toBe(melds);
      expect(g.backsH, tag + ' 左家暗牌还看得见').toBeGreaterThan(20);
    }
    await ctx.close();
  }
});

test('竖屏左右两家照旧：副露、暗牌还在名牌下面', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', '自己设视口');
  const { ctx, page } = await lateTable(browser, [390, 844, 0], 'zh', 'tidy');
  await pushLate(page, 3, 12);
  const g = await page.evaluate(() => {
    const c = document.querySelector('.opp-left .cols') as HTMLElement, p = document.querySelector('.opp-left .plate')!.getBoundingClientRect();
    return { pos: getComputedStyle(c).position, below: c.getBoundingClientRect().top >= p.bottom - 1, cb: c.style.getPropertyValue('--cb') };
  });
  expect(g).toEqual({ pos: 'static', below: true, cb: '' });
  await ctx.close();
});
