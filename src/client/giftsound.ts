// 扔道具的命中音效：全部现场合成（振荡器 + 噪声），不打包音频、不用机器朗读；跟「音效」开关走（audio.ts 的 sfxOut 静音时给 null）。
// at = 命中后多少秒响（和 giftfx.ts 的动画节点对齐）。
import { sfxOut } from './audio';
import type { GiftId } from './giftfx';

/** t0：从哪个时刻开始排（不给就是现在）；离线渲染演示视频的声轨时用 */
type Out = { c: BaseAudioContext; out: AudioNode; t0?: number };
let nb: AudioBuffer | null = null;
const now = (o: Out) => o.t0 ?? o.c.currentTime;
const noise = (c: BaseAudioContext) => {
  if (nb && nb.sampleRate === c.sampleRate) return nb;
  const b = c.createBuffer(1, Math.ceil(c.sampleRate * 1.5), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return (nb = b);
};
const env = (g: GainNode, t: number, peak: number, atk: number, dec: number) => {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t + atk + dec);
};
/** 一段滤过的噪声：type 滤波类型，f0→f1 滤波频率扫过去 */
function hiss(o: Out, at: number, dur: number, peak: number, type: BiquadFilterType, f0: number, f1 = f0, q = 1, atk = 0.005) {
  const { c, out } = o, t = now(o) + at;
  const n = c.createBufferSource(); n.buffer = noise(c);
  const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = c.createGain(); env(g, t, peak, atk, dur);
  n.connect(f).connect(g).connect(out);
  n.start(t, Math.random() * 0.4, dur + atk + 0.05);
}
/** 一个音：波形、频率 f0→f1、包络 */
function tone(o: Out, at: number, dur: number, peak: number, f0: number, f1 = f0, type: OscillatorType = 'sine', atk = 0.004) {
  const { c, out } = o, t = now(o) + at;
  const osc = c.createOscillator(); osc.type = type;
  osc.frequency.setValueAtTime(f0, t); osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = c.createGain(); env(g, t, peak, atk, dur);
  osc.connect(g).connect(out);
  osc.start(t); osc.stop(t + atk + dur + 0.05);
}
const pop = (o: Out, at: number, f = 520, v = 0.35) => { tone(o, at, 0.12, v, f * 1.6, f, 'sine', 0.003); hiss(o, at, 0.04, v * 0.4, 'bandpass', 3000, 3000, 1.2); };
const twinkle = (o: Out, at: number, notes: number[], gap = 0.07, v = 0.09) => notes.forEach((f, i) => tone(o, at + i * gap, 0.35, v, f, f, 'sine', 0.006));
const bang = (o: Out, at: number, v = 0.7) => { hiss(o, at, 0.16, v, 'lowpass', 5200, 900, 0.7, 0.002); tone(o, at, 0.14, v * 0.8, 160, 55, 'sine', 0.002); };
const splat = (o: Out, at: number, v = 0.6, low = 1) => { hiss(o, at, 0.28, v, 'lowpass', 1800 * low, 220, 2.5, 0.004); tone(o, at, 0.12, v * 0.5, 140 * low, 60, 'sine', 0.003); };

const SOUND: Record<GiftId, (o: Out) => void> = {
  like: (o) => { pop(o, 0, 620); twinkle(o, 0.12, [1568, 2093, 2637]); },
  flower: (o) => { hiss(o, 0, 0.5, 0.12, 'bandpass', 900, 2600, 0.8, 0.12); twinkle(o, 0.15, [1319, 1568, 1976, 2349], 0.09, 0.07); },
  laugh: (o) => { for (let i = 0; i < 4; i++) tone(o, i * 0.17, 0.13, 0.2, 520 - i * 30, 300 - i * 20, 'triangle', 0.01); },
  facepalm: (o) => { hiss(o, 0, 0.09, 0.5, 'lowpass', 2600, 700, 0.8, 0.002); tone(o, 0.15, 0.6, 0.14, 392, 262, 'triangle', 0.03); },
  cappuccino: (o) => {
    hiss(o, 0.45, 0.9, 0.16, 'bandpass', 700, 420, 3, 0.08);
    for (let i = 0; i < 6; i++) tone(o, 0.55 + i * 0.12 + Math.random() * 0.05, 0.06, 0.08, 500 + Math.random() * 400, 900, 'sine', 0.004);
    tone(o, 1.45, 0.5, 0.1, 2349, 2349, 'sine', 0.003); tone(o, 1.45, 0.4, 0.05, 3520, 3520, 'sine', 0.003);
  },
  firecracker: (o) => {
    hiss(o, 0, 0.55, 0.14, 'highpass', 4000, 6000, 0.7, 0.02);
    [0.6, 0.73, 0.84, 0.97, 1.07, 1.18].forEach((at, i) => bang(o, at, i % 2 ? 0.55 : 0.75));
  },
  egg: (o) => { hiss(o, 0, 0.03, 0.6, 'highpass', 3500, 3500, 1, 0.001); hiss(o, 0.02, 0.025, 0.4, 'highpass', 2500, 2500, 1, 0.001); splat(o, 0.04, 0.45, 1.3); },
  tomato: (o) => { splat(o, 0, 0.75, 1); hiss(o, 0.05, 0.35, 0.25, 'bandpass', 1200, 400, 4, 0.01); },
  thunder: (o) => {
    hiss(o, 0.55, 0.12, 0.8, 'highpass', 1500, 600, 0.6, 0.002);
    hiss(o, 0.6, 1.1, 0.5, 'lowpass', 420, 90, 1.2, 0.03);
    tone(o, 0.58, 0.9, 0.35, 70, 38, 'sine', 0.01);
  },
  heart: (o) => { tone(o, 0, 0.12, 0.35, 90, 60); tone(o, 0.2, 0.12, 0.3, 90, 60); tone(o, 0.42, 0.12, 0.35, 90, 60); pop(o, 0.68, 700, 0.25); twinkle(o, 0.72, [1047, 1319, 1568, 2093], 0.06, 0.08); },
};

/** 命中时放对应的音效；静音或还没解锁时什么都不做，返回有没有出声 */
export function giftSound(id: GiftId): boolean {
  const o = sfxOut();
  if (!o) return false;
  SOUND[id](o);
  return true;
}
/** 把某个道具的音效排进给定的（离线）AudioContext 的 t0 秒处：录演示视频配声轨用 */
export function giftSoundInto(c: BaseAudioContext, out: AudioNode, id: GiftId, t0: number) { SOUND[id]({ c, out, t0 }); }
