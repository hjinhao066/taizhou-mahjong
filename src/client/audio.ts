// 声音：一个 AudioContext 管全部（iPad/iPhone 要在第一次点屏幕时解锁，之前一律静音）。
// - 打牌声音（音效 + 真人配音）和背景音乐两个开关，各自记在 localStorage，默认都开。
// - 配音是付费 TTS 预先录好的 mp3（static/voice/{zh|en}/{m1|m2|f1|f2}/{key}.mp3）。找不到就不出声：
//   绝不退回浏览器自带的机器朗读（老大 12-13：宁可不出声，也不能放机器音）。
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

// 单击关音乐保留最后一个非零档位。80% 对应旧版音量，给偏轻的设备留一点余量。
const savedLevel = Number(store('mj-music-volume'));
let level = Number.isInteger(savedLevel) && savedLevel >= 1 && savedLevel <= 100 ? savedLevel : 80;
export const musicVolume = () => prefs.music ? level : 0;
const musicGain = () => level * 0.002;
export function setMusicVolume(value: number) {
  if (!Number.isFinite(value)) return;
  const next = Math.max(0, Math.min(100, Math.round(value)));
  if (next === 0) { if (prefs.music) setMusic(false); return; }
  level = next;
  store('mj-music-volume', String(level));
  if (!prefs.music) setMusic(true);
  else if (musicBus && ctx && musicTimer !== undefined) {
    musicBus.gain.cancelScheduledValues(ctx.currentTime);
    musicBus.gain.setTargetAtTime(musicGain(), ctx.currentTime, 0.025);
  }
}

function ensure(): AudioContext | null {
  if (ctx) return ctx;
  const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!AC) return null;
  try { ctx = new AC() as AudioContext; } catch { return null; }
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
  wake(true);
}

// Safari 中断后可能一直不完成 resume，或仍显示 running 而播放时钟已停。
// 只在真实点按里替换坏掉的输出，连续 touchend / click 复用同一套节点。
let clock = -1, observedAt = 0;
function resetOutput() {
  const old = ctx;
  if (!old) return;
  stopMusic();
  stopVoice();
  phraseUntil = 0;
  ctx = master = musicBus = sfxBus = nb = null;
  clock = -1;
  unlocked = false;
  if (old.state !== 'closed') void old.close().catch(() => {});
}
function wake(gesture: boolean) {
  if (document.hidden || !(prefs.sound || prefs.music)) return;
  const now = performance.now();
  if (gesture && ctx && (ctx.state === 'closed' ||
      (now - observedAt > 500 && ctx.currentTime === clock))) resetOutput();
  const c = ensure();
  if (!c) return;
  if (c.currentTime !== clock) {
    clock = c.currentTime;
    observedAt = now;
  }
  if (c.state === 'running' && unlocked) {
    if (!gesture || keepAlive?.paused) syncKeepAlive();
    if (prefs.music) startMusic();
    flushPending();
    return;
  }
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
  const done = () => {
    if (ctx !== c || document.hidden || c.state !== 'running' || !(prefs.sound || prefs.music)) return;
    unlocked = true;
    if (prefs.music) startMusic();
    flushPending();
  };
  c.resume().then(done, () => {});
  done();
}
/** 现在声音的状态（调试和测试用） */
export const state = () => ctx?.state ?? 'none';
export const isUnlocked = () => unlocked;

// 苹果设备可能连时钟也正常但输出已无声，手动重开作为强制恢复入口。
function reenable() {
  if (typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)) {
    resetOutput();
    keepAlive?.pause();
  }
  unlock();
}

export function setSound(on: boolean) {
  const enabling = on && !prefs.sound;
  prefs.sound = on;
  if (enabling) reenable(); else syncKeepAlive();
  store('mj-sound2', on ? '1' : '0');
  if (sfxBus && ctx) sfxBus.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.02);
  if (!on) cancelVoice();
}

/** 离桌时也取消正在加载和等待解锁的配音，保留音乐和声音偏好。 */
export function cancelVoice() {
  ++voiceGen;
  pending = null;
  phraseUntil = phraseLoadingUntil = 0;
  stopVoice();
}
export function setMusic(on: boolean) {
  const enabling = on && !prefs.music;
  prefs.music = on;
  if (enabling && !prefs.sound) reenable();
  else if (enabling) unlock();
  else syncKeepAlive();
  store('mj-music', on ? '1' : '0');
  if (!on) stopMusic();
}

// ---------- 音效（合成） ----------
/** 给别的模块（扔道具音效 giftsound.ts）用：能出声就给 AudioContext 和音效总线，静音、没解锁、后台挂起时给 null */
export function sfxOut(): { c: AudioContext; out: GainNode } | null {
  const c = ctx;
  if (!c || !unlocked || !prefs.sound || !sfxBus || c.state !== 'running') return null;
  return { c, out: sfxBus };
}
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
/** 四个录好的声音；别的值（自定义头像、旧数据、undefined）一律当 m1，不去拉不存在的文件 */
export const VOICES = ['m1', 'm2', 'f1', 'f2'] as const;
export const voiceId = (v: unknown): string => (VOICES as readonly unknown[]).includes(v) ? (v as string) : 'm1';
/** voice: m1 m2 f1 f2；key: p0..p21 / chi peng gang hu zimo / t-<牌> / streak-1..10 / streak-break。text 只给日志和测试看，不朗读 */
export function say(lang: Lang, voice: string, key: string, text: string, _female?: boolean) {
  return sayMany(lang, voice, [{ key, text }]);
}
/** 测试用：最近要求放的句子（key 用 + 连起来）和实际排进播放的句子 */
export const voiceLog = { asked: [] as string[], played: [] as string[] };
const logPush = (a: string[], x: string) => { a.push(x); if (a.length > 50) a.shift(); };
/**
 * 声音还没解锁（重载、自动更新以后还没点过屏幕）或者被系统挂起（iPad 切后台回来）时要说的那一句：
 * 记下最近一句，点屏幕解锁、或者切回前台恢复以后补播；放了 4 秒以上就算过时，不补
 */
let pending: { lang: Lang; voice: string; parts: { key: string; text: string }[]; at: number } | null = null;
const PENDING_MS = 4000;
function flushPending() {
  const p = pending;
  pending = null;
  if (p && Date.now() - p.at < PENDING_MS) void sayMany(p.lang, p.voice, p.parts, undefined, p.at);
}
/** 正在放的人声（一句可能是几段排好的）；新的一句开始前全部停掉，绝不叠着放 */
let voiceSrcs: AudioBufferSourceNode[] = [];
let voiceGen = 0;
/** 快捷语放到什么时候：这期间报牌名让一让（吃碰杠胡照样打断，那是牌局信息） */
let phraseUntil = 0;
let phraseLoadingUntil = 0;
function stopVoice() {
  for (const x of voiceSrcs) { try { x.stop(); } catch { /* 已经停了 */ } }
  voiceSrcs = [];
}
/** 连着念几段（比如「碰！」+「三万」），中间停一小下；没录到的那段跳过，一段都没有就不出声 */
export async function sayMany(lang: Lang, voice: string, parts: { key: string; text: string }[], _female?: boolean, askedAt = Date.now()) {
  if (!prefs.sound || !parts.length) return;
  voice = voiceId(voice);
  logPush(voiceLog.asked, parts.map((p) => p.key).join('+'));
  const initial = ensure();
  if (!initial) return;
  const tileOnly = parts.length === 1 && parts[0].key.startsWith('t-');
  // 快捷语正在放或者正在加载：报牌名让路，也不去顶掉它
  if (tileOnly && (phraseUntil > initial.currentTime || Date.now() < phraseLoadingUntil)) return;
  const isPhrase = parts.some((p) => /^p\d/.test(p.key));
  // 新发言即刻取代解锁前的旧句。只有当前这句能让报牌名等待，慢网也至多等四秒。
  pending = null;
  phraseLoadingUntil = isPhrase ? askedAt + PENDING_MS : 0;
  // 文件加载有快有慢：后发起的一句为准，先发起但晚加载完的那句作废（不去掐断新的）
  const gen = ++voiceGen;
  let bufs: (AudioBuffer | null)[] = [];
  const url = (k: string) => `voice/${lang}/${voice}/${k}.mp3`;
  try {
    bufs = await Promise.all(parts.map((p) => load(url(p.key))));
    // 网络抖了一下没拉到（404 以外的失败不进缓存）：再拉一次
    if (gen === voiceGen && bufs.some((b) => !b)) bufs = await Promise.all(parts.map((p, i) => bufs[i] ?? load(url(p.key))));
  } finally { if (gen === voiceGen) phraseLoadingUntil = 0; }
  if (!prefs.sound || gen !== voiceGen || Date.now() - askedAt >= PENDING_MS) return;
  const have = bufs.filter((b): b is AudioBuffer => !!b);
  if (!have.length || !sfxBus) return;
  // 等待网络期间可能重建了输出，最新的有效录音交给当前通道。
  const c = ctx;
  if (!c) return;
  if (!unlocked || c.state !== 'running') {
    // 还没解锁或被挂起：记下这句，解锁 / 回到前台后补播（不再交给浏览器机器音）
    pending = { lang, voice, parts, at: askedAt }; // 过时按「要求说」的时刻算，不按文件拉完的时刻
    if (unlocked && !document.hidden) c.resume().then(() => { if (c === ctx && !document.hidden && c.state === 'running') flushPending(); }, () => {});
    return;
  }
  if (tileOnly && phraseUntil > c.currentTime) return;
  stopVoice();
  logPush(voiceLog.played, parts.map((p) => p.key).join('+'));
  let at = c.currentTime + 0.02;
  for (const b of have) {
    const s = c.createBufferSource();
    s.buffer = b;
    const g = c.createGain();
    g.gain.value = 1.15;
    s.connect(g).connect(sfxBus);
    s.start(at);
    at += b.duration + 0.06;
    voiceSrcs.push(s);
  }
  phraseUntil = isPhrase ? at : 0;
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
  musicBus.gain.setTargetAtTime(musicGain(), c.currentTime, 0.4);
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
// 页面缓存恢复不一定触发 visibilitychange。未点过屏幕时不主动开声音。
function foreground() {
  if (!document.hidden && unlocked) wake(false);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { keepAlive?.pause(); stopMusic(); }
  else foreground();
});
window.addEventListener?.('pageshow', foreground);
window.addEventListener?.('focus', foreground);
