import { expect, test } from '@playwright/test';
import { roomWithBots } from './helpers';

for (const lang of ['zh','en'] as const) test('系统关闭声音后，点开关恢复，不重载牌局 ' + lang, async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('mj-tut-off','1');
    localStorage.setItem('mj-legend-off','1');
    localStorage.setItem('mj-music','0');
    const w = window as any;
    w.AudioContext = class extends AudioContext {
      constructor() { super(); w.lastAudio = this; }
    };
  });
  await roomWithBots(page, lang);
  const sound = page.locator('[data-act=sound]');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed','false');
  await page.evaluate(async () => {
    const w = window as any;
    w.beforeRecovery = w.__mj.view.code;
    await w.lastAudio.close();
  });
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed','true');
  await expect.poll(() => page.evaluate(() => {
    const w = window as any;
    const a = w.__mjAudio();
    return w.beforeRecovery === w.__mj.view.code && a.unlocked && a.state === 'running'
      && !a.prefs.music && a.prefs.sound && w.lastAudio.currentTime > .05;
  })).toBe(true);
});
