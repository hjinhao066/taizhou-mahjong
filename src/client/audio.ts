// 声音：一个 AudioContext 管全部（iPad/iPhone 要在第一次点屏幕时解锁，之前一律静音）。
// - 打牌声音（音效 + 真人配音）和背景音乐两个开关，各自记在 localStorage，默认都开。
// - 配音是付费 TTS 预先录好的 mp3（static/voice/{zh|en}/{m1|m2|f1|f2}/{key}.mp3），找不到才退回浏览器朗读。
// - 背景音乐是原创的五声音阶小曲，浏览器现场合成，不打包音频、不用版权曲。

type Lang = 'zh' | 'en';
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let sfxBus: GainNode | null = null;
let musicBus: GainNode | null = null;
let unlocked = false;
const store = (k: string, v?: string) => {
  try {
    if (v !== undefined) localStorage.setItem(k, v);
    return localStorage.getItem(k);
  } catch { return null; }
};
export const prefs = {
  sound: store('mj-sound2') !== '0',
  music: store('mj-music') !== '0',
};

function ensure(): AudioContext | null {
  if (ctx) return ctx;
  const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC() as AudioContext;
  master = ctx.createGain();
  master.gain.value = 1;
  master.connect(ctx.destination);
  sfxBus = ctx.createGain();
  sfxBus.gain.value = prefs.sound ? 1 : 0;
  sfxBus.connect(master);
  musicBus = ctx.createGain();
  musicBus.gain.value = 0;
  musicBus.connect(master);
  return ctx;
}

/** 一段 0.1 秒的静音 wav：用 <audio> 循环放着，iOS 才把网页声音当「播放」，静音模式也照样响 */
function silentWav(): string {
  const n = 2205, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 22050, true); v.setUint32(28, 44100, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
let keepAlive: HTMLAudioElement | null = null;
/** 静音循环只在声音或音乐开着、页面在前台时放：不然会打断别的 App 的音乐，后台也一直占着 */
function syncKeepAlive() {
  const want = (prefs.sound || prefs.music) && !document.hidden;
  try {
    if (want) {
      if (!keepAlive) { keepAlive = new Audio(silentWav()); keepAlive.loop = true; keepAlive.setAttribute('playsinline', ''); keepAlive.volume = 0.01; }
      keepAlive.play().catch(() => {});
    } else keepAlive?.pause();
  } catch { /* 忽略 */ }
}

/**
 * 每次点屏幕/按键都调一次（不是只调第一次）：声音没开起来就再试。
 * iPad/iPhone 的 Safari 只认手指抬起（touchend/click）才算点击，按下那一刻开不了声音；
 * 切到后台、来电话以后声音也会被挂起，要下一次点击再叫醒。
 */
export function unlock() {
  const c = ensure();
  if (!c) return;
  if (c.state === 'running' && unlocked) return;
  try { (navigator as any).audioSession && ((navigator as any).audioSession.type = 'playback'); } catch { /* 老系统没有 */ }
  syncKeepAlive();
  // 放一段静音，iOS 才算真解锁
  try {
    const b = c.createBuffer(1, 1, 22050);
    const s = c.createBufferSource();
    s.buffer = b;
    s.connect(c.destination);
    s.start(0);
  } catch { /* 忽略 */ }
  if (!unlocked && 'speechSynthesis' in window) { try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch { /* 忽略 */ } }
  const done = () => {
    if (c.state !== 'running') return;
    if (!unlocked) { unlocked = true; if (prefs.music) startMusic(); }
  };
  c.resume().then(done, () => {});
  done();
}
/** 现在声音的状态（调试和测试用） */
export const state = () => ctx?.state ?? 'none';
export const isUnlocked = () => unlocked;

export function setSound(on: boolean) {
  prefs.sound = on;
  syncKeepAlive();
  store('mj-sound2', on ? '1' : '0');
  if (sfxBus && ctx) sfxBus.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.02);
  if (!on && 'speechSynthesis' in window) speechSynthesis.cancel();
}
export function setMusic(on: boolean) {
  prefs.music = on;
  syncKeepAlive();
  store('mj-music', on ? '1' : '0');
  if (on) { if (unlocked) startMusic(); } else stopMusic();
}

// ---------- 音效（合成） ----------
function noiseBuf(c: AudioContext, sec: number) {
  const b = c.createBuffer(1, Math.ceil(c.sampleRate * sec), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
let nb: AudioBuffer | null = null;
/** 牌拍在桌上的「啪」 */
export function clack(strength = 1) {
  const c = ctx;
  if (!c || !unlocked || !prefs.sound || !sfxBus) return;
  const t = c.currentTime + 0.005;
  nb ??= noiseBuf(c, 0.3);
  // 高频的磕碰
  const n = c.createBufferSource();
  n.buffer = nb;
  const hp = c.createBiquadFilter();
  hp.type = 'bandpass'; hp.frequency.value = 2600; hp.Q.value = 1.4;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.9 * strength, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  n.connect(hp).connect(g).connect(sfxBus);
  n.start(t, Math.random() * 0.2, 0.09);
  // 牌身的木头声
  const o = c.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(1150, t);
  o.frequency.exponentialRampToValueAtTime(700, t + 0.05);
  const g2 = c.createGain();
  g2.gain.setValueAtTime(0.0001, t);
  g2.gain.exponentialRampToValueAtTime(0.35 * strength, t + 0.002);
  g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
  o.connect(g2).connect(sfxBus);
  o.start(t); o.stop(t + 0.08);
  // 桌面的闷响
  const o2 = c.createOscillator();
  o2.type = 'sine';
  o2.frequency.setValueAtTime(170, t);
  o2.frequency.exponentialRampToValueAtTime(90, t + 0.08);
  const g3 = c.createGain();
  g3.gain.setValueAtTime(0.0001, t);
  g3.gain.exponentialRampToValueAtTime(0.5 * strength, t + 0.004);
  g3.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o2.connect(g3).connect(sfxBus);
  o2.start(t); o2.stop(t + 0.14);
}
/** 轮到你了：很轻的两声「叮」（n=2 吃碰杠胡时再快一点、高一点）。跟打牌声音开关走，响了返回 true */
export function chime(n: 1 | 2 = 1): boolean {
  const c = ctx;
  if (!c || !unlocked || !prefs.sound || !sfxBus || c.state !== 'running') return false; // 后台被挂起时不算响过
  const t0 = c.currentTime + 0.01;
  const notes = n === 2 ? [[1046.5, 0], [1396.9, 0.09]] : [[784, 0], [1174.7, 0.13]];
  for (const [f, at] of notes) {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    const g = c.createGain();
    const t = t0 + at;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    o.connect(g).connect(sfxBus);
    o.start(t); o.stop(t + 0.5);
  }
  return true;
}
/** 胡牌：一声锣 + 亮的钟 */
export function gong() {
  const c = ctx;
  if (!c || !unlocked || !prefs.sound || !sfxBus) return;
  const t = c.currentTime + 0.01;
  for (const [f, a, d] of [[196, 0.5, 2.4], [392.5, 0.25, 1.8], [587, 0.18, 1.4], [1175, 0.08, 0.9], [784, 0.2, 1.2]] as const) {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f * 1.01, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.3);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(a, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(sfxBus);
    o.start(t); o.stop(t + d + 0.05);
  }
}

// ---------- 真人配音 ----------
const cache = new Map<string, Promise<AudioBuffer | null>>();
function load(url: string): Promise<AudioBuffer | null> {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((ab) => new Promise<AudioBuffer>((res, rej) => ensure()!.decodeAudioData(ab, res, rej)))
      // 断网、服务器出错没拉下来：从缓存里拿掉，下次再拉（dir3 15）；404 是本来就没录，记着不再拉
      .catch((e) => { if (e !== 404) cache.delete(url); return null; });
    cache.set(url, p);
  }
  return p;
}
/** voice: m1 m2 f1 f2；key: p0..p21 / chi peng gang hu zimo / t-<牌>。录音找不到时用 fallbackText 让浏览器读 */
export function say(lang: Lang, voice: string, key: string, fallbackText: string, female: boolean) {
  return sayMany(lang, voice, [{ key, text: fallbackText }], female);
}
/** 正在放的人声（一句可能是几段排好的）；新的一句开始前全部停掉，绝不叠着放 */
let voiceSrcs: AudioBufferSourceNode[] = [];
let voiceGen = 0;
/** 快捷语放到什么时候：这期间报牌名让一让（吃碰杠胡照样打断，那是牌局信息） */
let phraseUntil = 0;
let phrasePending = 0;
function stopVoice() {
  for (const x of voiceSrcs) { try { x.stop(); } catch { /* 已经停了 */ } }
  voiceSrcs = [];
}
/** 连着念几段（比如「碰！」+「三万」），中间停一小下；有一段没录音就整句交给浏览器念 */
export async function sayMany(lang: Lang, voice: string, parts: { key: string; text: string }[], female: boolean) {
  if (!prefs.sound || !parts.length) return;
  const c = ensure();
  const tileOnly = parts.length === 1 && parts[0].key.startsWith('t-');
  // 快捷语正在放或者正在加载：报牌名让路，也不去顶掉它
  if (tileOnly && ((c && phraseUntil > c.currentTime) || phrasePending)) return;
  const isPhrase = parts.some((p) => /^p\d/.test(p.key));
  if (isPhrase) phrasePending++;
  // 文件加载有快有慢：后发起的一句为准，先发起但晚加载完的那句作废（不去掐断新的）
  const gen = ++voiceGen;
  let bufs: (AudioBuffer | null)[] = [];
  try { bufs = c ? await Promise.all(parts.map((p) => load(`voice/${lang}/${voice}/${p.key}.mp3`))) : []; } finally { if (isPhrase) phrasePending--; }
  if (!prefs.sound || gen !== voiceGen) return;
  if (c && unlocked && sfxBus && bufs.length && bufs.every(Boolean)) {
    if (tileOnly && (phraseUntil > c.currentTime || phrasePending)) return;
    stopVoice();
    let at = c.currentTime + 0.02;
    for (const b of bufs as AudioBuffer[]) {
      const s = c.createBufferSource();
      s.buffer = b;
      const g = c.createGain();
      g.gain.value = 1.15;
      s.connect(g).connect(sfxBus);
      s.start(at);
      at += b.duration + 0.06;
      voiceSrcs.push(s);
    }
    phraseUntil = parts.some((p) => /^p\d/.test(p.key)) ? at : 0;
    return;
  }
  browserSay(lang, parts.map((p) => p.text).join(lang === 'zh' ? '，' : ', '), female);
}
const MALE_VOICE = /li-mu|yu-shu|kangkang|yunxi|yunyang|daniel|alex|fred|aaron|arthur|eddy|reed|rocko|ralph|tom|male|男/i;
function browserSay(lang: Lang, text: string, female: boolean) {
  if (!('speechSynthesis' in window)) return;
  try {
    const tag = lang === 'zh' ? 'zh-CN' : 'en-US';
    const voices = speechSynthesis.getVoices().filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith(tag.toLowerCase().slice(0, lang === 'zh' ? 5 : 2)));
    const v = voices.find((x) => MALE_VOICE.test(x.name) === !female) ?? voices[0];
    const u = new SpeechSynthesisUtterance(text);
    u.lang = tag;
    if (v) u.voice = v;
    u.pitch = v && MALE_VOICE.test(v.name) === !female ? 1 : female ? 1.2 : 0.75;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch { /* 忽略 */ }
}
/** 提前把这一桌会用到的配音拉下来，播的时候不卡 */
export function preload(lang: Lang, voices: string[], keys: string[]) {
  // 打牌声音关着就不拉配音（每个声音近 40 个文件），重新打开时再拉（dir3 14）
  if (!prefs.sound || !ensure()) return;
  for (const v of voices) for (const k of keys) load(`voice/${lang}/${v}/${k}.mp3`);
}

// ---------- 背景音乐：原创五声音阶小曲（D 宫），筝 + 低音 + 木鱼，循环约 40 秒 ----------
// 旋律：[midi, 八分音符个数]，每小节 8 个八分音符
const MEL: [number, number][][] = [
  [[69, 2], [71, 1], [69, 1], [66, 2], [64, 2]],
  [[62, 2], [64, 1], [66, 1], [69, 4]],
  [[71, 2], [74, 1], [71, 1], [69, 2], [66, 2]],
  [[64, 2], [66, 1], [64, 1], [62, 4]],
  [[66, 1], [69, 1], [71, 2], [74, 2], [71, 2]],
  [[69, 1], [71, 1], [69, 1], [66, 1], [64, 4]],
  [[62, 1], [64, 1], [66, 2], [69, 1], [71, 1], [69, 2]],
  [[66, 2], [64, 2], [62, 4]],
  [[74, 2], [76, 1], [74, 1], [71, 2], [69, 2]],
  [[71, 2], [74, 1], [76, 1], [78, 4]],
  [[76, 2], [74, 1], [71, 1], [69, 2], [71, 2]],
  [[74, 1], [71, 1], [69, 2], [66, 4]],
  [[69, 1], [71, 1], [74, 2], [76, 1], [74, 1], [71, 2]],
  [[69, 2], [66, 1], [69, 1], [71, 4]],
  [[74, 1], [71, 1], [69, 1], [66, 1], [64, 2], [66, 2]],
  [[64, 2], [62, 2], [62, 4]],
];
const BASS = [50, 50, 47, 45, 50, 45, 47, 50, 50, 47, 45, 50, 47, 45, 47, 50];
const STEP = 60 / 96 / 2; // 96 拍每分钟的八分音符
let musicTimer: number | undefined;
let nextT = 0;
let bar = 0;
let zheng: PeriodicWave | null = null;
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

function pluck(c: AudioContext, m: number, t: number, len: number, vol: number) {
  // 筝：谐波逐级变弱的波形，起音快、衰减长，再加一点颤音
  zheng ??= c.createPeriodicWave(new Float32Array([0, 1, 0.55, 0.32, 0.22, 0.12, 0.08, 0.05, 0.03]), new Float32Array(9));
  const o = c.createOscillator();
  o.setPeriodicWave(zheng);
  o.frequency.value = hz(m);
  const vib = c.createOscillator();
  vib.frequency.value = 5.2;
  const vg = c.createGain();
  vg.gain.setValueAtTime(0, t);
  vg.gain.linearRampToValueAtTime(hz(m) * 0.006, t + 0.25);
  vib.connect(vg).connect(o.frequency);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(4200, t);
  lp.frequency.exponentialRampToValueAtTime(1200, t + 0.6);
  const g = c.createGain();
  const dur = Math.max(0.5, len * STEP * 1.6);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(vol * 0.35, t + 0.18);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(lp).connect(g).connect(musicBus!);
  o.start(t); vib.start(t);
  o.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
}
function bass(c: AudioContext, m: number, t: number) {
  const o = c.createOscillator();
  o.type = 'sine';
  o.frequency.value = hz(m - 12);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.28, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + STEP * 3.5);
  o.connect(g).connect(musicBus!);
  o.start(t); o.stop(t + STEP * 4);
}
function wood(c: AudioContext, t: number, f: number, vol: number) {
  const o = c.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f * 0.8, t + 0.05);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  o.connect(g).connect(musicBus!);
  o.start(t); o.stop(t + 0.09);
}
function shaker(c: AudioContext, t: number, vol: number) {
  nb ??= noiseBuf(c, 0.3);
  const n = c.createBufferSource();
  n.buffer = nb;
  const hp = c.createBiquadFilter();
  hp.type = 'highpass'; hp.frequency.value = 6000;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  n.connect(hp).connect(g).connect(musicBus!);
  n.start(t, Math.random() * 0.2, 0.06);
}
function scheduleBar(c: AudioContext, t0: number, b: number) {
  let s = 0;
  for (const [m, len] of MEL[b]) {
    const hum = (Math.random() - 0.5) * 0.012;
    pluck(c, m, t0 + s * STEP + hum, len, 0.32);
    // 第二遍高八度点缀
    if (b >= 8 && len >= 4) pluck(c, m + 12, t0 + (s + 2) * STEP, 2, 0.1);
    s += len;
  }
  bass(c, BASS[b], t0);
  bass(c, BASS[b] + 7, t0 + 4 * STEP);
  for (let i = 0; i < 8; i++) {
    if (i === 2 || i === 6) wood(c, t0 + i * STEP, 1250, 0.22);
    if (i === 0) wood(c, t0, 520, 0.3);
    if (i % 2 === 1) shaker(c, t0 + i * STEP, 0.05);
  }
}
function startMusic() {
  const c = ensure();
  if (!c || musicTimer !== undefined || !musicBus) return;
  musicBus.gain.cancelScheduledValues(c.currentTime);
  musicBus.gain.setTargetAtTime(0.16, c.currentTime, 0.4);
  nextT = c.currentTime + 0.1;
  musicTimer = window.setInterval(() => {
    while (nextT < c.currentTime + 0.6) {
      scheduleBar(c, nextT, bar);
      nextT += 8 * STEP;
      bar = (bar + 1) % MEL.length;
    }
  }, 150);
}
function stopMusic() {
  if (musicTimer !== undefined) { clearInterval(musicTimer); musicTimer = undefined; }
  if (ctx && musicBus) { musicBus.gain.cancelScheduledValues(ctx.currentTime); musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.15); }
}
// 切到后台停音乐，回来再接着放
document.addEventListener('visibilitychange', () => {
  if (keepAlive || !document.hidden) { if (document.hidden) keepAlive?.pause(); else if (unlocked) syncKeepAlive(); }
  if (document.hidden) stopMusic();
  else if (prefs.music && unlocked) startMusic();
});
