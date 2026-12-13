// 扔道具命中动效（老大 12-13「Make this better」）：每个道具飞到对方头像后有自己的命中动画，1.2–2 秒，带音效。
// - 全用内联 SVG + 少量小元素，只动 transform / opacity（WAAPI），手机上走合成层，保持 60fps；不用大图。
// - 开了「减少动态效果」：不飞、不炸粒子、不震头像，只在头像上淡入淡出道具图。
// - 动画层 .gfx 定在目标头像中心，大小按头像算，四个座位、横竖屏都一样；结束后自己删掉。
// - 声音在 giftsound.ts（现场合成，跟「音效」开关走）。

export type GiftId = 'like' | 'flower' | 'laugh' | 'facepalm' | 'cappuccino' | 'firecracker' | 'egg' | 'tomato' | 'thunder' | 'heart';

/** 飞行：落点相对头像中心偏多少（按头像边长算），飞的时候转不转 */
export const AIM: Record<GiftId, { dy: number; spin: boolean }> = {
  like: { dy: 0, spin: true }, flower: { dy: 0, spin: true }, laugh: { dy: 0, spin: true }, facepalm: { dy: 0, spin: true },
  cappuccino: { dy: -0.95, spin: false }, firecracker: { dy: -0.2, spin: true }, egg: { dy: 0, spin: true },
  tomato: { dy: 0, spin: true }, thunder: { dy: -1.05, spin: false }, heart: { dy: 0, spin: false },
};
/** 每个道具命中后多久整个层删掉（毫秒），e2e 按这个等 */
export const HIT_MS: Record<GiftId, number> = {
  like: 1300, flower: 1800, laugh: 1400, facepalm: 1400, cappuccino: 2000, firecracker: 1900, egg: 2000, tomato: 1800, thunder: 1700, heart: 1600,
};
export const REDUCED_MS = 1200;

const EASE_OUT = 'cubic-bezier(.2,.8,.3,1)';
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

// ---------- 小零件（SVG） ----------
const svg = (vb: string, body: string, w: number, h = w) => `<svg viewBox="${vb}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" aria-hidden="true">${body}</svg>`;
const SPARK = (c = '#FFE07A') => `<path d="M0-10C1.2-3 3-1.2 10 0 3 1.2 1.2 3 0 10-1.2 3-3 1.2-10 0-3-1.2-1.2-3 0-10Z" fill="${c}"/>`;
const HEART = (c: string, stroke = '') => `<path d="M0 7C-9 1-11-5-7-8.6-4-11 0-9 0-5.6 0-9 4-11 7-8.6 11-5 9 1 0 7Z" fill="${c}"${stroke ? ` stroke="${stroke}" stroke-width="1.4" stroke-linejoin="round"` : ''}/>`;
const PETAL = (c: string) => `<path d="M0-9C5-6 6 2 0 9-6 2-5-6 0-9Z" fill="${c}"/><path d="M0-6V6" stroke="rgba(120,0,20,.35)" stroke-width="1"/>`;

/** 在层的中心放一个零件；x、y 是相对头像中心的偏移（px） */
let gid = 0;
function part(layer: HTMLElement, html: string, x = 0, y = 0, cls = ''): HTMLElement {
  // SVG 渐变 id 每次加编号：几个道具同时飞时 id 不重名（老 Safari 会取第一个同名的，前一个层删了就没颜色）
  if (html.includes(' id="')) { const u = ++gid; html = html.replace(/ id="(\w+)"/g, ` id="$1-${u}"`).replace(/url\(#(\w+)\)/g, `url(#$1-${u})`); }
  const d = document.createElement('div');
  d.className = 'gfx-p' + (cls ? ' ' + cls : '');
  d.innerHTML = html;
  d.style.left = `calc(50% + ${x.toFixed(1)}px)`;
  d.style.top = `calc(50% + ${y.toFixed(1)}px)`;
  layer.appendChild(d);
  return d;
}
const anim = (el: Element, k: Keyframe[], o: KeyframeAnimationOptions) => el.animate(k, { fill: 'both', ...o });
const T = (x: number, y: number, r = 0, s = 1) => `translate(-50%,-50%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${r.toFixed(1)}deg) scale(${s.toFixed(3)})`;

/** 一圈粒子往外飞（带重力），html 是每颗的 SVG */
function burst(layer: HTMLElement, n: number, html: (i: number) => string, o: { r: [number, number]; dur: number; delay?: number; grav?: number; spin?: number; up?: number; x?: number; y?: number; arc?: [number, number] }) {
  for (let i = 0; i < n; i++) {
    const [a0, a1] = o.arc ?? [0, 360];
    const a = ((a0 + (a1 - a0) * (i + rnd(0.1, 0.9)) / n) * Math.PI) / 180;
    const d = rnd(o.r[0], o.r[1]), x0 = o.x ?? 0, y0 = o.y ?? 0;
    const ex = Math.cos(a) * d, ey = Math.sin(a) * d - (o.up ?? 0), g = o.grav ?? 0, sp = (o.spin ?? 0) * rnd(-1, 1);
    const p = part(layer, html(i), x0, y0);
    anim(p, [
      { transform: T(0, 0, 0, 0.4), opacity: 0 },
      { transform: T(ex * 0.55, ey * 0.55, sp * 0.4, 1), opacity: 1, offset: 0.25 },
      { transform: T(ex * 0.85, ey * 0.85 + g * 0.45, sp * 0.75, 0.95), opacity: 1, offset: 0.6 },
      { transform: T(ex, ey + g, sp, 0.8), opacity: 0 },
    ], { duration: o.dur * rnd(0.85, 1.1), delay: o.delay ?? 0, easing: 'cubic-bezier(.15,.7,.4,1)' });
  }
}
/** 往下淌的一道：细的一条 + 底下一颗圆滴，从 y0（在那一摊里面）开始往下长，和那一摊一起淡出 */
function drip(layer: HTMLElement, s: number, x: number, y0: number, h: number, w: number, fill: string, delay: number, dur: number) {
  const H = s * h, W = s * w, vbH = (H / W) * 10;
  const p = part(layer, svg(`0 0 10 ${vbH.toFixed(1)}`, `<path d="M3.2 0H6.8V${(vbH - 8).toFixed(1)}C9.6 ${(vbH - 6).toFixed(1)} 10 ${(vbH - 3.5).toFixed(1)} 8.4 ${(vbH - 1.6).toFixed(1)}A4.7 4.7 0 0 1 1.6 ${(vbH - 1.6).toFixed(1)}C0 ${(vbH - 3.5).toFixed(1)} .4 ${(vbH - 6).toFixed(1)} 3.2 ${(vbH - 8).toFixed(1)}Z" fill="${fill}"/>`, W, H), x, y0 + H / 2, 'gfx-top');
  anim(p, [
    { transform: T(0, 0, 0, 1) + ' scaleY(0)', opacity: 1 }, { transform: T(0, 0, 0, 1) + ' scaleY(0)', opacity: 1, offset: 0.12 },
    { transform: T(0, 0, 0, 1) + ' scaleY(1)', opacity: 1, offset: 0.55 }, { transform: T(0, s * 0.05, 0, 1) + ' scaleY(1.06)', opacity: 1, offset: 0.78 },
    { transform: T(0, s * 0.08, 0, 1) + ' scaleY(1.08)', opacity: 0 },
  ], { duration: dur, delay, easing: 'ease-in' });
}
/** 头像震一下（用独立的 translate 属性，不碰原来的 transform） */
function shake(av: HTMLElement | null, s: number, delay = 0, amp = 0.06) {
  if (!av) return;
  const a = s * amp;
  av.animate([{ translate: '0 0' }, { translate: `${-a}px ${a * 0.3}px` }, { translate: `${a}px ${-a * 0.3}px` }, { translate: `${-a * 0.6}px 0` }, { translate: `${a * 0.4}px 0` }, { translate: '0 0' }],
    { duration: 260, delay, easing: 'linear' });
}

/** x、y 头像中心；s 动效尺寸；dy 道具落点相对头像中心的实际偏移（px，上面没地方时 throwEmote 已经往下挪过） */
export interface Target { x: number; y: number; s: number; dy: number; av: HTMLElement | null; to: number }

/** 动效尺寸：按头像大小，但不小于 56px（桌面头像小，动效太小没冲击力）、不大于 110px */
export const fxSize = (avW: number) => Math.max(56, Math.min(110, avW * 1.25));
/** 道具落点的纵向偏移：想放在头像上方，但上面没地方（坐在顶上那家）就往下挪，保证整个道具在屏内 */
export function aimDy(id: GiftId, y: number, s: number): number {
  let dy = AIM[id].dy * s;
  const top = y + dy - s * 0.6;
  if (top < 4) dy += 4 - top; // 顶上那家：挪到头像上甚至略低，整个道具留在屏内
  return dy;
}

/** 命中：fly 是飞过来的道具图（已经停在落点上），交给这里管，结束时一起删掉 */
export function hit(id: GiftId, fly: HTMLElement, t: Target, reduce: boolean): number {
  const layer = document.createElement('div');
  layer.className = 'gfx';
  layer.dataset.gift = id;
  layer.dataset.to = String(t.to);
  layer.style.left = `${t.x}px`;
  layer.style.top = `${t.y}px`;
  layer.style.width = layer.style.height = `${t.s}px`;
  document.body.appendChild(layer);
  const end = reduce ? REDUCED_MS : HIT_MS[id];
  const done = () => { layer.remove(); fly.remove(); };
  if (reduce) {
    // 减少动态效果：道具图在头像上淡入、停一下、淡出
    fly.getAnimations().forEach((a) => a.cancel());
    fly.style.transform = `translate(${t.x}px, ${t.y + t.dy}px) translate(-50%,-50%)`; // 和飞过来的落点一致，不跳
    anim(fly, [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], { duration: end });
    setTimeout(done, end);
    return end;
  }
  const s = t.s, base = `translate(${t.x}px, ${t.y + t.dy}px) translate(-50%,-50%)`;
  const flyTo = (k: { r?: number; sc?: number; dx?: number; dy?: number; o?: number; offset?: number }[], o: KeyframeAnimationOptions) => {
    fly.getAnimations().forEach((a) => a.cancel());
    return anim(fly, k.map((f) => ({ transform: `${base} translate(${(f.dx ?? 0).toFixed(1)}px, ${(f.dy ?? 0).toFixed(1)}px) rotate(${f.r ?? 0}deg) scale(${f.sc ?? 1})`, opacity: f.o ?? 1, ...(f.offset !== undefined ? { offset: f.offset } : {}) })), o);
  };
  setTimeout(done, end); // 先排好收尾：动效里万一出错，层和飞的图也会按时删掉
  FX[id](layer, t, flyTo);
  return end;
}

type FlyTo = (k: { r?: number; sc?: number; dx?: number; dy?: number; o?: number; offset?: number }[], o: KeyframeAnimationOptions) => Animation;
type Fx = (layer: HTMLElement, t: Target, fly: FlyTo) => void;

const FX: Record<GiftId, Fx> = {
  // 点赞：大拇指弹一下 + 金色星光
  like(layer, t, fly) {
    const s = t.s;
    fly([{ sc: 1.5, r: -12 }, { sc: 0.9, r: 6, offset: 0.2 }, { sc: 1.25, r: -4, offset: 0.38 }, { sc: 1.1, r: 0, offset: 0.55 }, { sc: 1.1, offset: 0.8 }, { sc: 0.8, o: 0 }], { duration: 1300, easing: EASE_OUT });
    burst(layer, 9, (i) => svg('-10 -10 20 20', SPARK(i % 3 ? '#FFE07A' : '#FFFFFF'), s * rnd(0.22, 0.36)), { r: [s * 0.7, s * 1.15], dur: 900, delay: 120, spin: 160 });
    for (let i = 0; i < 4; i++) {
      const p = part(layer, svg('-10 -10 20 20', SPARK('#FFF4C2'), s * 0.3), rnd(-0.6, 0.6) * s, rnd(-0.7, 0.3) * s);
      anim(p, [{ transform: T(0, 0, 0, 0), opacity: 0 }, { transform: T(0, 0, 45, 1.2), opacity: 1, offset: 0.5 }, { transform: T(0, 0, 90, 0), opacity: 0 }], { duration: 520, delay: 300 + i * 160 });
    }
  },
  // 送花：花束弹一下，花瓣飘落
  flower(layer, t, fly) {
    const s = t.s;
    fly([{ sc: 1.3 }, { sc: 1.05, offset: 0.15 }, { sc: 1.1, r: -6, offset: 0.4 }, { sc: 1.05, r: 4, offset: 0.65 }, { sc: 0.8, o: 0 }], { duration: 1500, easing: EASE_OUT });
    const cs = ['#E23B4E', '#F06A7A', '#FF9DB0', '#C8281E', '#FFC2CF'];
    for (let i = 0; i < 16; i++) {
      const x0 = rnd(-0.5, 0.5) * s, sw = rnd(0.25, 0.5) * s * (Math.random() < 0.5 ? -1 : 1), fall = rnd(0.9, 1.5) * s, r0 = rnd(0, 360);
      const p = part(layer, svg('-8 -10 16 20', PETAL(cs[i % cs.length]), s * rnd(0.16, 0.24)), x0, -s * rnd(0.1, 0.5));
      anim(p, [
        { transform: T(0, 0, r0, 0.3), opacity: 0 },
        { transform: T(sw * 0.6, -s * 0.25, r0 + 90, 1), opacity: 1, offset: 0.2 },
        { transform: T(-sw * 0.4, fall * 0.45, r0 + 200, 1), opacity: 1, offset: 0.55 },
        { transform: T(sw * 0.5, fall, r0 + 320, 0.9), opacity: 0 },
      ], { duration: rnd(1300, 1700), delay: rnd(0, 250), easing: 'ease-in-out' });
    }
  },
  // 大笑：放大弹跳、左右晃
  laugh(layer, t, fly) {
    const s = t.s;
    fly([{ sc: 1.6, dy: 0 }, { sc: 1.2, dy: -s * 0.25, r: -8, offset: 0.16 }, { sc: 1.35, dy: 0, r: 6, offset: 0.3 }, { sc: 1.2, dy: -s * 0.18, r: -6, offset: 0.44 }, { sc: 1.3, dy: 0, r: 5, offset: 0.58 }, { sc: 1.2, dy: -s * 0.08, r: 0, offset: 0.72 }, { sc: 0.9, o: 0 }], { duration: 1400, easing: 'ease-in-out' });
    // 笑出的泪滴
    for (const k of [-1, 1]) {
      const p = part(layer, svg('-6 -9 12 16', '<path d="M0-8C3-3 5 0 5 3A5 5 0 0 1-5 3C-5 0-3-3 0-8Z" fill="#6EC3F2"/>', s * 0.2), k * s * 0.45, -s * 0.05);
      anim(p, [{ transform: T(0, 0, 0, 0), opacity: 0 }, { transform: T(k * s * 0.25, -s * 0.1, k * 20, 1), opacity: 1, offset: 0.4 }, { transform: T(k * s * 0.55, s * 0.5, k * 40, 0.8), opacity: 0 }], { duration: 700, delay: 250, easing: 'ease-in' });
    }
  },
  // 捂脸：弹一下 + 无奈地左右摇 + 一滴汗
  facepalm(layer, t, fly) {
    const s = t.s;
    fly([{ sc: 1.5 }, { sc: 1.15, offset: 0.15 }, { sc: 1.25, r: -10, offset: 0.32 }, { sc: 1.2, r: 8, offset: 0.48 }, { sc: 1.22, r: -5, offset: 0.62 }, { sc: 1.2, r: 0, offset: 0.78 }, { sc: 0.9, o: 0 }], { duration: 1400, easing: 'ease-in-out' });
    const p = part(layer, svg('-6 -9 12 16', '<path d="M0-8C3-3 5 0 5 3A5 5 0 0 1-5 3C-5 0-3-3 0-8Z" fill="#9FD8F7" stroke="#fff" stroke-width="1"/>', s * 0.24), s * 0.55, -s * 0.45);
    anim(p, [{ transform: T(0, 0, 0, 0), opacity: 0 }, { transform: T(0, 0, 0, 1), opacity: 1, offset: 0.3 }, { transform: T(0, s * 0.35, 0, 1), opacity: 1, offset: 0.8 }, { transform: T(0, s * 0.45, 0, 0.9), opacity: 0 }], { duration: 900, delay: 300, easing: 'ease-in' });
    shake(t.av, s, 200, 0.03);
  },
  // 卡布奇诺：杯子停在头像上方、倾倒，咖啡流下来，奶泡拉出心形，冒热气
  cappuccino(layer, t, fly) {
    const s = t.s;
    fly([{ r: 0, sc: 1.1 }, { r: -20, sc: 1.1, offset: 0.12 }, { r: -100, sc: 1.1, dx: s * 0.25, offset: 0.3 }, { r: -100, sc: 1.1, dx: s * 0.25, offset: 0.62 }, { r: -10, sc: 1, dx: 0, offset: 0.78 }, { r: 0, sc: 0.9, o: 0 }], { duration: 2000, easing: 'ease-in-out' });
    // 咖啡流：从杯口到头像，按 scaleY 从上往下长出来，再从上面断开
    const top = t.dy + s * 0.2, len = Math.max(s * 0.15, -top);
    const st = part(layer, svg(`0 0 10 ${len.toFixed(0)}`, `<rect x="2.5" y="0" width="5" height="${len.toFixed(0)}" rx="2.5" fill="#7A4A26"/><rect x="3.6" y="0" width="1.4" height="${len.toFixed(0)}" fill="#A8703F" opacity=".7"/>`, s * 0.12, len), -s * 0.05, top + len / 2, 'gfx-top');
    anim(st, [{ transform: T(0, 0, 0, 1) + ' scaleY(0)', opacity: 1 }, { transform: T(0, 0, 0, 1) + ' scaleY(1)', opacity: 1, offset: 0.35 }, { transform: T(0, 0, 0, 1) + ' scaleY(1)', opacity: 1, offset: 0.7 }, { transform: T(0, len * 0.5, 0, 1) + ' scaleY(0)', opacity: 1 }], { duration: 1100, delay: 450, easing: 'ease-in' });
    // 头像上一摊咖啡 + 奶泡心形
    const pool = part(layer, svg('-20 -12 40 24', '<ellipse cx="0" cy="0" rx="19" ry="11" fill="#8B5A32"/><ellipse cx="0" cy="-1" rx="17" ry="9" fill="#A8703F"/>', s * 0.95, s * 0.57), 0, s * 0.08);
    anim(pool, [{ transform: T(0, 0, 0, 0), opacity: 0 }, { transform: T(0, 0, 0, 1), opacity: 0.95, offset: 0.25 }, { transform: T(0, 0, 0, 1), opacity: 0.95, offset: 0.8 }, { transform: T(0, 0, 0, 1.02), opacity: 0 }], { duration: 1400, delay: 650 });
    const heart = part(layer, svg('-12 -12 24 22', HEART('#FFF6E4', '#E8D4B4'), s * 0.62), 0, s * 0.06);
    anim(heart, [{ transform: T(0, 0, 0, 0), opacity: 0 }, { transform: T(0, 0, 0, 0), opacity: 0, offset: 0.2 }, { transform: T(0, 0, 0, 1.15), opacity: 1, offset: 0.45 }, { transform: T(0, 0, 0, 1), opacity: 1, offset: 0.8 }, { transform: T(0, -s * 0.05, 0, 1), opacity: 0 }], { duration: 1300, delay: 700, easing: EASE_OUT });
    // 热气
    for (let i = 0; i < 3; i++) {
      const p = part(layer, svg('-6 -20 12 40', '<path d="M0 18C-5 10 5 4 0-4S-4-14 0-18" fill="none" stroke="rgba(255,255,255,.85)" stroke-width="2.6" stroke-linecap="round"/>', s * 0.2, s * 0.62), (i - 1) * s * 0.22, -s * 0.15);
      anim(p, [{ transform: T(0, 0, 0, 0.6), opacity: 0 }, { transform: T(0, -s * 0.25, 0, 1), opacity: 0.85, offset: 0.4 }, { transform: T((i - 1) * 4, -s * 0.6, 0, 1.1), opacity: 0 }], { duration: 900, delay: 1000 + i * 160, easing: 'ease-out' });
    }
  },
  // 鞭炮：引信冒火星，啪啪连炸，红纸屑四散，头像震
  firecracker(layer, t, fly) {
    const s = t.s;
    fly([{ r: -8 }, { r: 8, offset: 0.1 }, { r: -8, offset: 0.2 }, { r: 6, offset: 0.27, sc: 1 }, { r: 0, sc: 1.15, offset: 0.32, o: 1 }, { sc: 0.3, o: 0, offset: 0.4 }, { sc: 0.3, o: 0 }], { duration: 1900 });
    // 引信火星
    burst(layer, 8, () => svg('-10 -10 20 20', SPARK('#FFD25A'), s * 0.16), { r: [s * 0.15, s * 0.35], dur: 380, y: -s * 0.65, x: s * 0.1, arc: [200, 340], grav: s * 0.1 });
    burst(layer, 6, () => svg('-10 -10 20 20', SPARK('#FFF2B0'), s * 0.12), { r: [s * 0.15, s * 0.3], dur: 350, delay: 200, y: -s * 0.65, x: s * 0.1, arc: [200, 340] });
    const bangs = [0, 0.13, 0.24, 0.37, 0.47, 0.58];
    bangs.forEach((at, i) => {
      const d = 600 + at * 1000, x = rnd(-0.45, 0.45) * s, y = rnd(-0.45, 0.25) * s;
      const f = part(layer, svg('-20 -20 40 40', '<defs><radialGradient id="gfb"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".4" stop-color="#FFE58A"/><stop offset=".75" stop-color="#FF8A2A" stop-opacity=".6"/><stop offset="1" stop-color="#FF5A1A" stop-opacity="0"/></radialGradient></defs><circle r="20" fill="url(#gfb)"/>', s * 0.8), x, y);
      anim(f, [{ transform: T(0, 0, 0, 0.2), opacity: 1 }, { transform: T(0, 0, 0, 1), opacity: 0.9, offset: 0.35 }, { transform: T(0, 0, 0, 1.3), opacity: 0 }], { duration: 220, delay: d, easing: 'ease-out' });
      const cs = ['#D42A1E', '#E2AE48', '#B5161B', '#F4C04E'];
      burst(layer, 7, (k) => svg('0 0 6 4', `<rect width="6" height="4" rx=".6" fill="${cs[(k + i) % cs.length]}"/>`, s * rnd(0.1, 0.16), s * 0.08), { r: [s * 0.35, s * 0.8], dur: 650, delay: d, x, y, grav: s * 0.55, spin: 540 });
      shake(t.av, s, d, i % 2 ? 0.05 : 0.07);
    });
    // 一缕烟
    const smoke = part(layer, svg('-20 -20 40 40', '<circle cx="-6" cy="4" r="10" fill="rgba(90,90,90,.45)"/><circle cx="7" cy="0" r="12" fill="rgba(120,120,120,.4)"/><circle cx="0" cy="-8" r="9" fill="rgba(150,150,150,.35)"/>', s * 0.9), 0, -s * 0.1);
    anim(smoke, [{ transform: T(0, 0, 0, 0.4), opacity: 0 }, { transform: T(0, -s * 0.15, 0, 1), opacity: 0.8, offset: 0.3 }, { transform: T(0, -s * 0.55, 20, 1.4), opacity: 0 }], { duration: 900, delay: 1150, easing: 'ease-out' });
  },
  // 鸡蛋：砸中、蛋壳裂开飞走，蛋清蛋黄顺着头像往下流，停 1 秒再淡出
  egg(layer, t, fly) {
    const s = t.s;
    fly([{ sc: 1, r: 0 }, { sc: 1.25, r: 0, dy: s * 0.05, offset: 0.4 }, { sc: 0.5, o: 0 }], { duration: 120, easing: 'ease-in' });
    // 两半蛋壳
    for (const k of [-1, 1]) {
      const shell = part(layer, svg('-12 -10 24 14', `<path d="M-11 2C-10-8 10-8 11 2L7-1 4 3 0-2-4 3-7-1Z" fill="#F7E7CF" stroke="#D9BE96" stroke-width="1"${k > 0 ? ' transform="scale(-1,-1)"' : ''}/>`, s * 0.5, s * 0.3), k * s * 0.05, -s * 0.05);
      anim(shell, [{ transform: T(0, 0, 0, 1), opacity: 1 }, { transform: T(k * s * 0.55, -s * 0.45, k * 70, 1), opacity: 1, offset: 0.4 }, { transform: T(k * s * 0.85, s * 0.35, k * 160, 0.9), opacity: 0 }], { duration: 750, easing: 'cubic-bezier(.2,.6,.5,1)' });
    }
    // 蛋清 + 蛋黄 + 往下淌的几道
    const goo = part(layer, svg('-30 -26 60 80', `
      <path d="M-22-6C-26-18-10-26 0-22 12-27 27-16 23-4 30 6 20 16 10 14 4 20-8 20-12 13-24 15-30 4-22-6Z" fill="rgba(255,253,240,.93)" stroke="rgba(230,222,195,.9)" stroke-width="1"/>
      <circle cx="2" cy="-4" r="10" fill="#F6B21B"/><circle cx="2" cy="-4" r="10" fill="url(#gy)"/><ellipse cx="-1" cy="-8" rx="3.6" ry="2.4" fill="#FFF3C4" opacity=".9"/>
      <defs><radialGradient id="gy" cx=".35" cy=".35" r=".8"><stop offset="0" stop-color="#FFD54A"/><stop offset="1" stop-color="#E08A00"/></radialGradient></defs>`, s * 1.15, s * 1.53), 0, s * 0.05);
    anim(goo, [{ transform: T(0, 0, 0, 0.2), opacity: 0 }, { transform: T(0, 0, 0, 1.12), opacity: 1, offset: 0.06 }, { transform: T(0, 0, 0, 1), opacity: 1, offset: 0.12 }, { transform: T(0, s * 0.06, 0, 1), opacity: 1, offset: 0.78 }, { transform: T(0, s * 0.1, 0, 1), opacity: 0 }], { duration: 2000, easing: 'ease-out' });
    [[-0.3, 0.5, 0.13], [0.06, 0.66, 0.16], [0.34, 0.44, 0.12]].forEach(([dx, h, w], i) => drip(layer, s, dx * s, s * 0.1, h, w, 'rgba(255,253,240,.93)', i * 70, 2000));
    burst(layer, 7, () => svg('-5 -5 10 10', '<circle r="4" fill="rgba(255,253,240,.95)"/>', s * rnd(0.08, 0.14)), { r: [s * 0.45, s * 0.75], dur: 500, grav: s * 0.3 });
    shake(t.av, s, 0, 0.05);
  },
  // 番茄：砸扁、炸成一摊红，籽和汁四溅，往下淌
  tomato(layer, t, fly) {
    const s = t.s;
    fly([{ sc: 1 }, { sc: 1, dy: 0, offset: 0.3 }, { sc: 1.1, offset: 0.55 }, { sc: 0.4, o: 0 }], { duration: 160, easing: 'ease-in' });
    const squash = part(layer, svg('-20 -20 40 40', '<circle r="17" fill="#D9261C"/><ellipse cx="-5" cy="-6" rx="5" ry="3" fill="#FF8A73" opacity=".7"/>', s * 0.9), 0, 0);
    anim(squash, [{ transform: T(0, 0, 0, 1) + ' scale(1,1)', opacity: 1 }, { transform: T(0, s * 0.1, 0, 1) + ' scale(1.5,.45)', opacity: 1, offset: 0.5 }, { transform: T(0, s * 0.1, 0, 1) + ' scale(1.7,.3)', opacity: 0 }], { duration: 220, easing: 'ease-out' });
    const splat = part(layer, svg('-32 -30 64 80', `
      <path d="M-20-8C-30-14-24-26-12-20-10-30 4-30 6-20 16-28 30-20 22-8 32-2 26 12 16 10 16 20 2 22-2 14-12 22-24 16-18 6-30 4-30-6-20-8Z" fill="#D9261C"/>
      <path d="M-14-6C-18-12-10-18-4-14 0-20 10-18 10-12 18-14 20-4 12 0 16 8 6 12 0 8-8 12-14 6-10 2-18 0-14-6Z" fill="#F0433A"/>
      <g fill="#FFE3A8">${[[-6, -4], [4, -8], [8, 2], [-2, 6], [-10, 2]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="1.6" ry="2.4"/>`).join('')}</g>`, s * 1.25, s * 1.56), 0, s * 0.05);
    anim(splat, [{ transform: T(0, 0, 0, 0.3), opacity: 0 }, { transform: T(0, 0, 0, 1.12), opacity: 1, offset: 0.08 }, { transform: T(0, 0, 0, 1), opacity: 1, offset: 0.15 }, { transform: T(0, s * 0.06, 0, 1), opacity: 1, offset: 0.78 }, { transform: T(0, s * 0.1, 0, 1), opacity: 0 }], { duration: 1800, easing: 'ease-out' });
    [[-0.28, 0.48, 0.14], [0.1, 0.62, 0.17], [0.34, 0.4, 0.13]].forEach(([dx, h, w], i) => drip(layer, s, dx * s, s * 0.12, h, w, '#C81F16', i * 80, 1800));
    burst(layer, 10, (k) => svg('-5 -5 10 10', k % 3 ? '<circle r="4" fill="#E0332A"/>' : '<ellipse rx="2" ry="3" fill="#FFE3A8"/>', s * rnd(0.1, 0.17)), { r: [s * 0.55, s * 1.0], dur: 600, grav: s * 0.45 });
    shake(t.av, s, 0, 0.08);
  },
  // 雷劈：乌云停在头上，一道闪电劈下来，闪白、头像发黑冒烟、震一下
  thunder(layer, t, fly) {
    const s = t.s;
    fly([{ sc: 1, dx: 0 }, { sc: 1.05, dx: -3, offset: 0.1 }, { sc: 1.05, dx: 3, offset: 0.2 }, { sc: 1.08, dx: -2, offset: 0.3 }, { sc: 1.05, dx: 0, offset: 0.72 }, { sc: 1, dy: -s * 0.2, o: 0 }], { duration: 1700, easing: 'ease-in-out' });
    const b0 = t.dy + s * 0.15, bl = Math.max(s * 0.6, s * 0.3 - b0); // 从乌云底下劈到头像中间偏下
    const bolt = part(layer, svg('-14 -40 28 80', '<path d="M4-40-10 2H0L-6 40 12-8H2L8-40Z" fill="#FFE24A" stroke="#FFF8D2" stroke-width="2" stroke-linejoin="round"/>', s * 0.5, bl), 0, b0 + bl / 2, 'gfx-top');
    anim(bolt, [{ transform: T(0, 0, 0, 1) + ' scaleY(0)', opacity: 1 }, { transform: T(0, 0, 0, 1) + ' scaleY(0)', opacity: 1, offset: 0.25 }, { transform: T(0, 0, 0, 1) + ' scaleY(1)', opacity: 1, offset: 0.33 }, { transform: T(0, 0, 0, 1) + ' scaleY(1)', opacity: 0.2, offset: 0.4 }, { transform: T(0, 0, 0, 1) + ' scaleY(1)', opacity: 1, offset: 0.46 }, { transform: T(0, 0, 0, 1) + ' scaleY(1)', opacity: 0, offset: 0.6 }, { transform: T(0, 0, 0, 1) + ' scaleY(1)', opacity: 0 }], { duration: 1700 });
    const flash = part(layer, svg('-20 -20 40 40', '<defs><radialGradient id="gfl"><stop offset="0" stop-color="#FFFDF0"/><stop offset=".45" stop-color="#FFF6C8" stop-opacity=".8"/><stop offset="1" stop-color="#FFF6C8" stop-opacity="0"/></radialGradient></defs><circle r="20" fill="url(#gfl)"/>', s * 2.6), 0, 0);
    anim(flash, [{ transform: T(0, 0, 0, 0.6), opacity: 0 }, { transform: T(0, 0, 0, 0.6), opacity: 0, offset: 0.3 }, { transform: T(0, 0, 0, 1), opacity: 0.75, offset: 0.34 }, { transform: T(0, 0, 0, 1.1), opacity: 0, offset: 0.5 }, { opacity: 0, transform: T(0, 0, 0, 1.1) }], { duration: 1700 });
    // 头像被劈黑：盖一层半透明黑（只动 opacity）
    const soot = part(layer, svg('-20 -20 40 40', '<circle r="19" fill="#1B1B1B"/><circle cx="-6" cy="-5" r="2.4" fill="#fff"/><circle cx="6" cy="-5" r="2.4" fill="#fff"/>', s * 1.02), 0, 0);
    anim(soot, [{ opacity: 0, transform: T(0, 0) }, { opacity: 0, offset: 0.33, transform: T(0, 0) }, { opacity: 0.72, offset: 0.38, transform: T(0, 0) }, { opacity: 0.72, offset: 0.78, transform: T(0, 0) }, { opacity: 0, transform: T(0, 0) }], { duration: 1700 });
    for (let i = 0; i < 3; i++) {
      const p = part(layer, svg('-10 -10 20 20', '<circle r="9" fill="rgba(70,70,70,.55)"/>', s * rnd(0.28, 0.4)), (i - 1) * s * 0.28, -s * 0.3);
      anim(p, [{ transform: T(0, 0, 0, 0.4), opacity: 0 }, { transform: T(0, -s * 0.2, 0, 1), opacity: 0.8, offset: 0.35 }, { transform: T((i - 1) * 6, -s * 0.7, 0, 1.5), opacity: 0 }], { duration: 900, delay: 700 + i * 120, easing: 'ease-out' });
    }
    burst(layer, 8, () => svg('-10 -10 20 20', SPARK('#FFE24A'), s * 0.2), { r: [s * 0.5, s * 0.9], dur: 450, delay: 560 });
    shake(t.av, s, 560, 0.09);
  },
  // 比心：爱心跳两下，炸开成一圈小爱心 + 星光
  heart(layer, t, fly) {
    const s = t.s;
    fly([{ sc: 1 }, { sc: 1.35, offset: 0.12 }, { sc: 1.05, offset: 0.22 }, { sc: 1.45, offset: 0.34 }, { sc: 1.6, o: 1, offset: 0.42 }, { sc: 2.1, o: 0, offset: 0.5 }, { sc: 2.1, o: 0 }], { duration: 1600, easing: 'ease-in-out' });
    const cs = ['#E8344A', '#FF6B81', '#FF9DB0', '#D81B3C'];
    burst(layer, 12, (i) => svg('-12 -12 24 22', HEART(cs[i % cs.length]), s * rnd(0.22, 0.34)), { r: [s * 0.7, s * 1.2], dur: 950, delay: 680, up: s * 0.2, spin: 50 });
    burst(layer, 6, () => svg('-10 -10 20 20', SPARK('#FFF4C2'), s * 0.22), { r: [s * 0.4, s * 0.8], dur: 700, delay: 720, spin: 120 });
  },
};
