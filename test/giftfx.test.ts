// 扔道具动效（老大 12-13）：每个道具都有命中动画和音效；时长 1.2–2 秒；图标都在、单个 ≤30KB；英文名没有汉字；
// 电脑玩家会扔的表情编号都有效；音效跟「音效」开关走（静音时一个节点都不建）。
import { existsSync, statSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

let out: any = null;
vi.mock('../src/client/audio', () => ({ sfxOut: () => out }));
const { EMOTES } = await import('../src/engine/chat');
const { AIM, HIT_MS, REDUCED_MS, aimDy, fxSize } = await import('../src/client/giftfx');
const { giftSound } = await import('../src/client/giftsound');

/** 假的 AudioContext：记下建了多少节点、排了哪些时间点 */
function fakeCtx() {
  const log = { osc: 0, src: 0, starts: [] as number[] };
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} });
  const node = () => ({ connect(n: any) { return n; }, gain: param(), frequency: param(), Q: param(), type: '' });
  const c: any = {
    currentTime: 10, sampleRate: 48000, state: 'running',
    createGain: node, createBiquadFilter: node,
    createOscillator: () => { log.osc++; return { ...node(), start(t: number) { log.starts.push(t); }, stop() {} }; },
    createBufferSource: () => { log.src++; return { ...node(), buffer: null, start(t: number) { log.starts.push(t); } }; },
    createBuffer: (_ch: number, n: number) => ({ sampleRate: 48000, getChannelData: () => new Float32Array(n) }),
  };
  return { c, log };
}

describe('扔道具', () => {
  it('10 个道具：每个都有落点设置和命中时长，时长 1.2–2 秒；减少动态效果 1.2 秒', () => {
    expect(EMOTES).toHaveLength(10);
    for (const e of EMOTES) {
      expect(AIM[e.id as keyof typeof AIM], e.id).toBeTruthy();
      const ms = HIT_MS[e.id as keyof typeof HIT_MS];
      expect(ms, e.id).toBeGreaterThanOrEqual(1200); expect(ms, e.id).toBeLessThanOrEqual(2000);
    }
    expect(REDUCED_MS).toBeLessThanOrEqual(1500);
    expect(EMOTES[4].id).toBe('cappuccino'); // 原来「喝茶等你」的位置，电脑玩家的编号照用
  });

  it('图标都在、单个 ≤30KB；英文名都是英文', () => {
    for (const e of EMOTES) {
      const f = `design/assets/emote-${e.id}.webp`;
      expect(existsSync(f), f).toBe(true);
      expect(statSync(f).size, f).toBeLessThanOrEqual(30 * 1024);
      expect(e.en).not.toMatch(/[㐀-鿿]/);
      expect(e.label).toMatch(/[㐀-鿿]/);
    }
  });

  it('电脑玩家会扔的表情编号都在范围里', async () => {
    const src = (await import('node:fs')).readFileSync('src/server/banter.ts', 'utf8');
    const ids = [...src.matchAll(/emotes: \[([\d, ]+)\]/g)].flatMap((m) => m[1].split(',').map(Number));
    expect(ids.length).toBeGreaterThan(5);
    for (const i of ids) { expect(i).toBeGreaterThanOrEqual(0); expect(i).toBeLessThan(EMOTES.length); }
  });

  it('落点：上面没地方（坐在最上面那家）就往下挪，道具上沿不出屏；动效尺寸 56–110px', () => {
    expect(fxSize(30)).toBe(56); expect(fxSize(200)).toBe(110); expect(fxSize(60)).toBe(75);
    for (const id of ['cappuccino', 'thunder'] as const) {
      const s = 70;
      expect(aimDy(id, 400, s)).toBeCloseTo(AIM[id].dy * s); // 地方够：照原样在头像上方
      const dy = aimDy(id, 30, s);
      expect(30 + dy - s * 0.6).toBeGreaterThanOrEqual(3.99);
      expect(dy).toBeLessThanOrEqual(s * 0.7);
    }
  });

  it('音效：每个道具都排了声音（命中后 0–1.6 秒内）；静音时什么都不建', () => {
    for (const e of EMOTES) {
      const { c, log } = fakeCtx();
      out = { c, out: { connect() {} } };
      expect(giftSound(e.id as any), e.id).toBe(true);
      expect(log.osc + log.src, e.id).toBeGreaterThan(0);
      for (const t of log.starts) { expect(t).toBeGreaterThanOrEqual(10); expect(t).toBeLessThan(10 + 1.6); }
    }
    out = null;
    expect(giftSound('egg')).toBe(false);
  });
});
