// 规则深链接（RULES v2）：/?rules=score 打开规则滚到算分；关掉以后刷新不再自己弹（找虫 12-13）
import { expect, test } from '@playwright/test';

test('深链接打开一次：关掉再刷新不会又弹规则，地址里不留 rules', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '桌面跑一次就够');
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  await page.goto('/?rules=score&lang=zh');
  await expect(page.locator('.rules-body')).toBeVisible();
  await expect(page.locator('.rules-body')).toContainText('算分');
  expect(new URL(page.url()).searchParams.get('rules')).toBeNull();
  expect(new URL(page.url()).searchParams.get('lang')).toBe('zh');
  await page.click('[data-act="closeOverlay"]');
  await page.reload();
  await expect(page.locator('.home')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.locator('.rules-body')).toHaveCount(0);
});

test('#rules-score 也一样：打开一次，哈希被清掉', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '桌面跑一次就够');
  await page.addInitScript(() => localStorage.setItem('mj-tut-off', '1'));
  await page.goto('/#rules-score');
  await expect(page.locator('.rules-body')).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
});
