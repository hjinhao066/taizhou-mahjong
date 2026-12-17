import { afterEach, beforeEach, expect, test, vi } from 'vitest';

let audio, contexts, doc, win, media, stallNext;
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  contexts = []; stallNext = false;
  const node = () => ({ gain: { setTargetAtTime() {}, cancelScheduledValues() {} }, connect() { return this; }, start() {}, stop() {} });
  class Context {
    state = 'running';
    currentTime = 0;
    constructor() {
      contexts.push(this);
      if (stallNext) {
        stallNext = false;
        this.state = 'suspended';
        this.resume.mockImplementation(() => new Promise(() => {}));
      }
    }
    decodeAudioData(_, done) { done({ duration: .3 }); }
    createGain = node;
    createBufferSource = node;
    createBuffer = node;
    resume = vi.fn(async () => {});
    close = vi.fn(async () => { this.state = 'closed'; });
  }
  media = { paused: true, play: vi.fn(async () => { media.paused = false; }), pause() { media.paused = true; }, setAttribute() {} };
  win = Object.assign(new EventTarget(), { AudioContext: Context, setInterval });
  doc = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('navigator', { userAgent: 'iPhone', vendor: 'Apple Computer, Inc.' });
  vi.stubGlobal('Audio', class { constructor() { return media; } });
  vi.stubGlobal('localStorage', { getItem: k => k === 'mj-music' ? '0' : null, setItem() {} });
  audio = await import('../src/client/audio.ts');
  audio.unlock();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test('苹果重开音效即使旧输出仍显示 running 也能换新，平常点击不重复建', () => {
  audio.setSound(false);
  audio.unlock();
  audio.setSound(true);
  audio.unlock();
  expect(contexts).toHaveLength(2);
  expect(contexts[0].close).toHaveBeenCalledOnce();
  expect(audio.sfxOut().c).toBe(contexts[1]);
  expect(audio.prefs.music).toBe(false);
});
test('系统关掉音频后一次触摸重新解锁', () => {
  contexts[0].state = 'closed';
  audio.unlock();
  expect(audio.sfxOut()?.c).toBeTruthy();
  expect(audio.sfxOut().c).not.toBe(contexts[0]);
});
test('网页返回时被中断且 resume 不完成，下一次点按恢复', () => {
  contexts[0].state = 'interrupted';
  contexts[0].resume.mockImplementation(() => new Promise(() => {}));
  win.dispatchEvent(new Event('pageshow'));
  vi.advanceTimersByTime(900);
  audio.unlock();
  expect(audio.sfxOut()?.c).toBeTruthy();
  expect(audio.sfxOut().c).not.toBe(contexts[0]);
});
test('系统暂停了静音通道，普通点击恢复。全关不重启', () => {
  media.pause();
  audio.unlock();
  expect(media.paused).toBe(false);
  audio.setSound(false);
  win.dispatchEvent(new Event('focus'));
  audio.unlock();
  expect(media.paused).toBe(true);
  expect(audio.sfxOut()).toBeNull();
});
test('从后台恢复时钟卡住，点击可恢复。正常走时不重建', () => {
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  doc.hidden = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  vi.advanceTimersByTime(900);
  contexts[0].currentTime = .9;
  audio.unlock();
  expect(contexts).toHaveLength(1);
  vi.advanceTimersByTime(900);
  audio.unlock();
  expect(contexts).toHaveLength(2);
});
test('后台停止音乐，回前台异步恢复后只有一条音乐定时器', async () => {
  audio.setMusic(true);
  expect(vi.getTimerCount()).toBe(1);
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  expect(vi.getTimerCount()).toBe(0);
  const c = contexts.at(-1);
  c.state = 'suspended';
  c.resume.mockImplementation(async () => { await Promise.resolve(); c.state = 'running'; });
  doc.hidden = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(1);
  win.dispatchEvent(new Event('focus'));
  expect(vi.getTimerCount()).toBe(1);
  audio.setMusic(false);
  expect(vi.getTimerCount()).toBe(0);
});
test('已弃用的恢复回调不会在双关后再次启动音乐', async () => {
  audio.setMusic(true);
  const c = contexts.at(-1);
  c.state = 'suspended';
  let finish;
  c.resume.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  audio.unlock();
  audio.setSound(false);
  audio.setSound(true);
  audio.setSound(false);
  audio.setMusic(false);
  c.state = 'running';
  finish();
  await Promise.resolve();
  expect(vi.getTimerCount()).toBe(0);
  expect(audio.sfxOut()).toBeNull();
});
test('新通道本身也卡住，下次点按可再恢复，音乐继续', () => {
  audio.setMusic(true);
  audio.setSound(false);
  stallNext = true;
  audio.setSound(true);
  expect(audio.isUnlocked()).toBe(false);
  vi.advanceTimersByTime(900);
  audio.unlock();
  expect(audio.sfxOut()?.c).toBeTruthy();
  expect(vi.getTimerCount()).toBe(1);
});
test('恢复中下载完成的最新报牌使用新通道', async () => {
  let finish;
  vi.stubGlobal('fetch', () => new Promise(resolve => { finish = resolve; }));
  const phrase = audio.say('zh','m1','peng','碰');
  contexts[0].state = 'interrupted';
  vi.advanceTimersByTime(900);
  audio.unlock();
  finish({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) });
  await phrase;
  expect(contexts).toHaveLength(2);
  expect(audio.voiceLog.played).toEqual(['peng']);
});
test('背景音乐独立调节，零音量关掉，重新开启恢复上一次音量', () => {
  const output = audio.sfxOut();
  audio.setMusicVolume(35);
  expect(audio.prefs.music).toBe(true);
  expect(audio.musicVolume()).toBe(35);
  audio.setMusicVolume(0);
  expect(audio.prefs.music).toBe(false);
  expect(audio.musicVolume()).toBe(0);
  audio.setMusic(true);
  expect(audio.musicVolume()).toBe(35);
  audio.setMusicVolume(NaN);
  expect(audio.musicVolume()).toBe(35);
  expect(audio.sfxOut()).toEqual(output);
  expect(vi.getTimerCount()).toBe(1);
});
