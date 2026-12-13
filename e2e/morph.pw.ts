// 老大 12-12 iPad：点一下牌，对家牌背和别家的牌一起闪白。原因是每次重画都整页 innerHTML，<img> 全部重建。
// 改成增量更新：重画以后没变的牌还是同一个节点（打的标记还在）
import { expect, test, type Page } from '@playwright/test';
import { doubleTap, roomWithBots, tap, waitMyTurn } from './helpers';

const mark = (page: Page) => page.evaluate(() => {
  // last：最后一张；不然取第一张（牌背张数会变、河里最后一张可能被碰走，第一张最稳）
  const pick = (sel: string, last = false) => { const all = Array.from(document.querySelectorAll(sel)); const el = (last ? all.at(-1) : all[0]) as any; if (el) el.__keep = 1; return !!el; };
  return {
    top: pick('.opp-top .backs .t img'),
    river: pick('.river .t img'),
    hand: pick('.hand .t[data-id] img', true), // 最后一张（摸的那张）；手牌区最后一个孩子不一定是牌
    plate: pick('.plate[data-seat="top"]'),
  };
});
const kept = (page: Page) => page.evaluate(() => {
  const k = (sel: string) => Array.from(document.querySelectorAll(sel)).some((e: any) => e.__keep === 1);
  return { top: k('.opp-top .backs .t img'), river: k('.river .t img'), hand: k('.hand .t img'), plate: k('.plate[data-seat="top"]') };
});

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1')); });

test('点牌、双击打牌、开设置：对家牌背、河里的牌、没动的手牌都不重建', async ({ page }) => {
  await roomWithBots(page);
  expect(await waitMyTurn(page)).toBe(true);
  // 庄家开局就轮到：等掷骰子、发牌那几下画完（那时候手牌内容本来就在换）
  await page.waitForFunction(() => !document.querySelector('.callout') && !(window as any).__mj.overlay, null, { timeout: 10_000 });
  await page.waitForTimeout(1800);
  expect(await mark(page)).toMatchObject({ top: true, hand: true, plate: true });
  // 单击选中一张（会重画）
  await tap(page, '.hand .t.can >> nth=0');
  await expect(page.locator('.hand .t.sel')).toHaveCount(1);
  expect(await kept(page)).toMatchObject({ top: true, hand: true, plate: true });
  // 双击打出（重画好几次，状态也换了）
  await page.waitForTimeout(450);
  await doubleTap(page, '.hand .t.can >> nth=0');
  await expect(page.locator('.hand .t.can')).toHaveCount(0);
  const r = await kept(page);
  expect(r.top).toBe(true);
  expect(r.plate).toBe(true);
  // 等下一轮再标一次河里的牌，然后等对家出牌：河里的旧牌还在原节点
  expect(await waitMyTurn(page)).toBe(true);
  await mark(page);
  await tap(page, '.hand .t.can >> nth=0');
  await page.waitForTimeout(450);
  await doubleTap(page, '.hand .t.can >> nth=0');
  expect(await waitMyTurn(page)).toBe(true);
  expect(await kept(page)).toMatchObject({ top: true, river: true, plate: true });
  // 设置面板开关：桌面不重建
  await page.click('[data-act="settings"]');
  await expect(page.locator('.set-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.set-panel')).toHaveCount(0);
  expect(await kept(page)).toMatchObject({ top: true, river: true, plate: true });
});
