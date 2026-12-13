// 老大 12-12：结算页胡家的牌按组摆。真引擎很难凑出「带得胡」的局，这里在打完一局后，
// 从真实 WebSocket 推一条造好的结算（拆法里有得），看页面怎么摆
import { expect, test, type Page } from '@playwright/test';
import { doubleTap, roomWithBots, waitMyTurn } from './helpers';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name === 'phone-portrait', '竖屏先提示横过来；横屏和桌面跑');
  await page.addInitScript(() => {
    localStorage.setItem('mj-tut-off', '1');
    const w = window as any;
    const Orig = WebSocket;
    class W extends Orig {
      constructor(u: string | URL, p?: string | string[]) {
        super(u, p);
        w.__ws = this;
        this.addEventListener('message', (e) => { try { const m = JSON.parse(String(e.data)); if (m.t === 'state') w.__last = m; } catch { /* ping */ } });
      }
    }
    (window as any).WebSocket = W;
  });
});

async function toSettle(page: Page, lang: 'zh' | 'en') {
  await roomWithBots(page, lang);
  // 流局的结果没有 players（下面要往里塞胡家的牌）：碰上流局就再打一局
  for (let hand = 0; hand < 4; hand++) {
    for (;;) {
      const mine = await waitMyTurn(page, true, 180_000);
      if (!mine) break;
      await doubleTap(page, '.hand .t.can >> nth=-1');
      await page.waitForTimeout(150);
    }
    await expect(page.locator('.sheet .pay')).toBeVisible();
    if (await page.evaluate(() => !!(window as any).__last?.game?.result?.players)) return;
    test.setTimeout(test.info().timeout + 180_000); // 多打一局要多给时间
    await page.evaluate(() => (window as any).__ws.send(JSON.stringify({ t: 'next' }))); // 结算弹层还在动，按钮点不稳
    await expect(page.locator('.hand .t').first()).toBeVisible();
  }
}

/** 东家自摸：碰东风亮在外面；手里 34m+得(当 5m)、567m、456s、789s、将 22z（南风） */
async function pushWildWin(page: Page) {
  await page.evaluate(() => {
    const w = window as any;
    const m = structuredClone(w.__last);
    const g = m.game;
    const id = (k: number, i = 0) => k * 4 + i;
    const hand = [id(2), id(3), id(16), id(4), id(5), id(6), id(21), id(22), id(23), id(24), id(25), id(26), id(28), id(28, 1)];
    g.deKind = 16;
    const r = g.result;
    r.type = 'win'; r.winner = m.me; r.how = 'zimo'; r.from = null; r.winTile = id(16);
    const P = r.players[m.me];
    P.hand = hand;
    P.melds = [{ type: 'peng', kind: 27, tiles: [id(27), id(27, 1), id(27, 2)], from: (m.me + 1) % 4 }];
    P.flowers = [id(31), id(31, 1)];
    P.groups = [
      { kind: 'pair', tiles: [id(28), id(28, 1)], wild: [] },
      { kind: 'chi', tiles: [id(2), id(3), id(16)], wild: [{ idx: 2, as: 4 }] },
      { kind: 'chi', tiles: [id(4), id(5), id(6)], wild: [] },
      { kind: 'chi', tiles: [id(21), id(22), id(23)], wild: [] },
      { kind: 'chi', tiles: [id(24), id(25), id(26)], wild: [] },
    ];
    w.__ws.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(m) }));
  });
}

for (const lang of ['zh', 'en'] as const) {
  test(`结算按组摆：亮出的组在前带标签、得放在它顶替的位置标「当 X」、将在最后、花另一组（${lang}）`, async ({ page }) => {
    await toSettle(page, lang);
    await pushWildWin(page);
    const title = page.locator('.sh-head .self-draw');
    await expect(title).toHaveText(lang === 'zh' ? '自摸' : 'Self-draw');
    if (lang === 'zh') await title.locator('.zimo-art').evaluate((img: HTMLImageElement) => img.decode());
    if (process.env.MJ_SCREENSHOTS) await page.screenshot({path: process.env.MJ_SCREENSHOTS+'/zimo-'+lang+'.png',animations:'disabled'});
    const hand = page.locator('.sh-hand.grouped');
    await expect(hand).toBeVisible();
    const labels = await hand.locator('.grp.lab .gl').allInnerTexts();
    expect(labels).toEqual(lang === 'zh'
      ? ['碰', '顺子', '顺子', '顺子', '顺子', '将', '花 ×2']
      : ['Pung', 'Chow', 'Chow', 'Chow', 'Chow', 'Pair', 'Flowers ×2']);
    // 得在 34m 那组的第三个位置，标「当 五万」，还带得的角标；自摸的那张（就是这张得）金框
    const g34 = hand.locator('.grp.lab').nth(1).locator('.t');
    await expect(g34.nth(2).locator('.as')).toHaveText(lang === 'zh' ? '当 五万' : 'as 5C');
    await expect(g34.nth(2).locator('.de')).toHaveCount(1);
    await expect(g34.nth(2)).toHaveClass(/win/);
    await expect(hand.locator('.as')).toHaveCount(1);
    // 不换行、不出框：所有组在同一行，整组在结算框里
    const box = await hand.evaluate((el) => {
      const tops = [...el.querySelectorAll('.grp.lab')].map((x) => Math.round(x.getBoundingClientRect().top));
      const r = el.getBoundingClientRect();
      const sheet = el.closest('.sheet')!.getBoundingClientRect();
      return { rows: new Set(tops).size, overflow: el.scrollWidth > el.clientWidth + 1, inside: r.left >= sheet.left - 1 && r.right <= sheet.right + 1 };
    });
    expect(box).toEqual({ rows: 1, overflow: false, inside: true });
    await page.screenshot({ path: test.info().outputPath(`settle-groups-${lang}.png`) });
  });
}
