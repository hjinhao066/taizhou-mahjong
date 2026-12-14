// 老大 12-13：快捷语放出来是浏览器自带的机器声音，非常难听。去掉兜底以后：整局打下来 speechSynthesis 一次都不许调；
// 重载以后还没点屏幕（自动更新、刷新）时别人说的话不走机器音，第一次点屏幕补播真人配音。
import { expect, test, type Page } from '@playwright/test';
import { roomWithBots } from './helpers';

async function countSpeech(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    w.__speak = 0;
    localStorage.setItem('mj-tut-off', '1');
    if ('speechSynthesis' in window) speechSynthesis.speak = () => { w.__speak++; };
  });
}
const speaks = (page: Page) => page.evaluate(() => (window as any).__speak as number);
const audio = (page: Page) => page.evaluate(() => (window as any).__mjAudio() as { asked: string[]; played: string[]; unlocked: boolean });

test.beforeEach(async ({}, info) => { test.skip(info.project.name !== 'desktop', '声音逻辑和尺寸无关，只在桌面跑'); });

test('整局托管打完：快捷语、吃碰杠胡、报牌名、连庄都放真人配音，speechSynthesis 调用 0 次', async ({ page }) => {
  test.setTimeout(240_000);
  await countSpeech(page);
  await roomWithBots(page, 'zh');
  // 有配音的 28 句（快捷语 22 + 电脑接话 3 + 赖子梗 3），四个座位各放一遍（头像不同声音不同），再喊一次碰、胡
  const n = await page.evaluate(() => {
    const w = window as any;
    let k = 0;
    for (let i = 0; i < 28; i++) for (let s = 0; s < 4; s++) { w.__mjSay(i, s); k++; }
    w.__mjCallout('peng', 1); w.__mjCallout('hu', 2);
    return k;
  });
  expect(n).toBe(112);
  // 吃碰杠胡只喊一个词，不连着念被拿走的那张（12-13）
  const calls = (await audio(page)).asked.filter((k) => /^(chi|peng|gang|hu|zimo)/.test(k));
  expect(calls).toEqual(['peng', 'hu']);
  await page.click('.icons [data-act="autoOn"]');
  await expect.poll(() => page.evaluate(() => { const v = (window as any).__mj.view; return v.stage === 'result' || v.game?.phase === 'over'; }), { timeout: 200_000, intervals: [1000] }).toBe(true);
  await page.waitForTimeout(2500); // 胡牌、连庄语音放完
  const a = await audio(page);
  expect(a.asked.length).toBeGreaterThan(0);
  expect(a.asked.some((k) => /^t-[a-z]+\d?$/.test(k))).toBe(true); // 打出牌照常报牌名
  expect(a.asked.filter((k) => k.includes('+'))).toEqual([]); // 没有「碰！+三万」这种连念
  expect(a.played.length).toBeGreaterThan(0); // 真的排进了播放（文件都在）
  expect(await speaks(page)).toBe(0);
});

test('重载以后还没点屏幕：别人说话不放机器音，第一次点屏幕补播真人配音；过时太久的不补', async ({ page }) => {
  test.setTimeout(120_000);
  await countSpeech(page);
  await roomWithBots(page, 'zh');
  await page.reload();
  await expect(page.locator('.hand .t').first()).toBeVisible();
  expect((await audio(page)).unlocked).toBe(false);
  await page.evaluate(() => (window as any).__mjSay(14, 1));
  await expect.poll(async () => (await audio(page)).asked).toContain('p14');
  await page.waitForTimeout(600); // 文件拉下来了也不放（还没解锁）
  expect((await audio(page)).played).not.toContain('p14');
  expect(await speaks(page)).toBe(0);
  // 第一次按键 / 点屏幕：解锁并补播
  await page.keyboard.press('Shift');
  await expect.poll(async () => (await audio(page)).played, { timeout: 5000 }).toContain('p14');
  expect(await speaks(page)).toBe(0);
  // 再重载：说完 5 秒才点屏幕，就不补了
  await page.reload();
  await expect(page.locator('.hand .t').first()).toBeVisible();
  await page.evaluate(() => (window as any).__mjSay(20, 2));
  await expect.poll(async () => (await audio(page)).asked).toContain('p20');
  await page.waitForTimeout(4600);
  await page.keyboard.press('Shift');
  await page.waitForTimeout(800);
  expect((await audio(page)).played).not.toContain('p20');
  expect(await speaks(page)).toBe(0);
});

test('自定义头像、旧数据里声音不是四种之一：一律用 m1 的文件，不去拉不存在的声音', async ({ page }) => {
  await countSpeech(page);
  const urls: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/voice/')) urls.push(r.url()); });
  await roomWithBots(page, 'zh');
  await page.evaluate(() => (window as any).__mjSay(5, 0));
  await expect.poll(() => urls.filter((u) => /\/p5\.mp3$/.test(u)).length).toBeGreaterThan(0);
  expect(urls.every((u) => /\/voice\/(zh|en)\/(m1|m2|f1|f2)\//.test(u))).toBe(true);
  expect(await speaks(page)).toBe(0);
});
