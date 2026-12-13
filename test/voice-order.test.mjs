import { afterEach, beforeEach, expect, test, vi } from 'vitest';

// 让每段真人录音按测试指定的顺序完成加载，复现切后台、静音和慢网时的抢播。
const waiting = new Map();
let audio, time;
beforeEach(async () => {
  vi.resetModules();
  waiting.clear();
  time = 0;
  vi.spyOn(Date, 'now').mockImplementation(() => time);
  const node = () => ({ gain: { setTargetAtTime() {} }, connect() { return this; }, start() {}, stop() {} });
  class Context {
    state = 'running';
    get currentTime() { return time / 1000; }
    createGain = node;
    createBufferSource = node;
    createBuffer = node;
    resume = async () => {};
    decodeAudioData(_, done) { done({ duration: .3 }); }
  }
  vi.stubGlobal('window', { AudioContext: Context });
  vi.stubGlobal('document', { addEventListener() {} });
  vi.stubGlobal('localStorage', { getItem: k => k === 'mj-music' ? '0' : null, setItem() {} });
  vi.stubGlobal('fetch', url => new Promise(resolve => {
    waiting.set(url.split('/').at(-1).replace('.mp3',''), () => resolve({ ok: true, arrayBuffer: () => new ArrayBuffer(1) }));
  }));
  audio = await import('../src/client/audio.ts');
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const say = key => audio.say('zh', 'm1', key, key);
const release = key => waiting.get(key)?.();
const tick = () => new Promise(resolve => setImmediate(resolve));

test('慢网下载超过四秒，解锁时不再补播旧闲聊', async () => {
  const old = say('p14');
  time = 5000;
  release('p14');
  await old;
  audio.unlock();
  await tick();
  expect(audio.voiceLog.played).toEqual([]);
});
test('先收到胡再解锁，旧闲聊不会顶掉加载中的胡', async () => {
  const old = say('p14');
  release('p14');
  await old;
  const hu = say('hu');
  audio.unlock();
  await tick();
  release('hu');
  await hu;
  expect(audio.voiceLog.played).toEqual(['hu']);
});
test('关声音后重开，关之前排队的配音作废', async () => {
  audio.unlock();
  const old = say('p14');
  audio.setSound(false);
  audio.setSound(true);
  release('p14');
  await old;
  expect(audio.voiceLog.played).toEqual([]);
});
test('闲聊下载中被碰取代，后面的报牌名正常播放', async () => {
  audio.unlock();
  const old = say('p14');
  const peng = say('peng');
  release('peng');
  await peng;
  time = 10000;
  const tile = say('t-p3');
  release('t-p3');
  await tile;
  release('p14');
  await old;
  expect(audio.voiceLog.played).toEqual(['peng','t-p3']);
});
