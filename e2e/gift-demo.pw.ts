// 演示视频（给老大看、之后宣传片也用）：四个道具连续命中，约 10 秒。只在给了 GIFT_DEMO（输出目录）时跑：
// 用 Chrome 自己的录屏（CDP screencast，960×540 两倍像素 → 1920×1080 原样清晰），每帧带时间戳；声轨用同一套合成音效离线渲染成 WAV，
// 0 秒对准页面里记下的开拍时刻；合成 mp4 用 scripts/make-gift-demo.sh <目录>（ffmpeg）。
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { roomWithBots } from './helpers';

const OUT = process.env.GIFT_DEMO;
// 960×540 两倍像素：界面相对画面更大，道具看得清，成片 1920×1080
test.use({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('mj-tut-off', '1'); localStorage.setItem('mj-wildtip-off', '1'); });
});

// [道具编号, 扔的人（相对我）, 目标（相对我）, 第几秒扔]
const PLAN: [number, number, number, number][] = [[4, 0, 1, 0.6], [5, 3, 2, 3.1], [6, 2, 0, 5.6], [8, 1, 3, 8.1]];
const FLY = 0.7, LEN = 10.6;

test('演示视频：四个道具连续命中', async ({ page }, info) => {
  test.skip(!OUT || info.project.name !== 'desktop', '只在 desktop 项目、给了 GIFT_DEMO 时录');
  test.setTimeout(120_000);
  await roomWithBots(page);
  await expect(page.locator('.plate .av')).toHaveCount(4);
  await page.locator('.callout').waitFor({ state: 'detached', timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(800);
  mkdirSync(`${OUT}/frames`, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames: { f: string; t: number }[] = [];
  cdp.on('Page.screencastFrame', (e: any) => {
    const f = `frames/${String(frames.length).padStart(5, '0')}.jpg`;
    writeFileSync(`${OUT}/${f}`, Buffer.from(e.data, 'base64'));
    frames.push({ f, t: e.metadata.timestamp });
    void cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 });
  await page.waitForTimeout(400);
  // 开拍时刻（墙钟毫秒）= 声轨 0 秒；之后按计划扔
  const t0 = await page.evaluate(({ plan }) => {
    const me = (window as any).__mj.view.me as number;
    for (const [i, from, to, at] of plan) setTimeout(() => (window as any).__mjEmote((me + from) % 4, (me + to) % 4, i), 300 + at * 1000);
    return Date.now() + 300;
  }, { plan: PLAN });
  await page.waitForTimeout(LEN * 1000 + 600);
  // 声轨：离线渲染，0 秒 = 品红标记亮起的那一刻
  const wav = await page.evaluate(async ({ plan, fly, len }) => {
    const sr = 48000, c = new OfflineAudioContext(2, Math.ceil(sr * len), sr);
    const g = c.createGain(); g.gain.value = 0.9; g.connect(c.destination);
    for (const [i, , , at] of plan) (window as any).__mjGiftSfx(c, g, i, at + fly);
    const buf = await c.startRendering();
    const n = buf.length, ch = [buf.getChannelData(0), buf.getChannelData(1)];
    const dv = new DataView(new ArrayBuffer(44 + n * 4));
    const w = (o: number, s: string) => [...s].forEach((x, k) => dv.setUint8(o + k, x.charCodeAt(0)));
    w(0, 'RIFF'); dv.setUint32(4, 36 + n * 4, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * 4, true);
    for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) dv.setInt16(44 + k * 4 + j * 2, Math.max(-1, Math.min(1, ch[j][k])) * 32767, true);
    let s = ''; const u = new Uint8Array(dv.buffer);
    for (let k = 0; k < u.length; k += 0x8000) s += String.fromCharCode(...u.subarray(k, k + 0x8000));
    return btoa(s);
  }, { plan: PLAN, fly: FLY, len: LEN });
  await cdp.send('Page.stopScreencast');
  writeFileSync(`${OUT}/demo-audio.wav`, Buffer.from(wav, 'base64'));
  // 帧清单：相对开拍时刻的秒数（ffmpeg concat 用）
  writeFileSync(`${OUT}/frames.json`, JSON.stringify(frames.map((x) => ({ f: x.f, t: +(x.t - t0 / 1000).toFixed(4) }))));
});
