// 写实牌河（老大 12-13，第二版）：像真人把牌往桌子中间扔，四家的牌贴着中间方位盘外沿堆成一圈，乱而不杂。纯函数，不碰 DOM，单测在 test/river-core.test.ts。
// - 整个牌桌（board）按对角线分成四个扇区，每家只落在自己那一侧；方位盘留空不盖。
// - 方位盘 12-13 改成圆角方块（边长 4.55 张牌宽，见 finishes.css .board .dial），一圈圈落点顺着它的外沿走：
//   正前方贴着方块的平边，两边顺着圆角拐过去（每一排都是方位盘往外平移的圆角方块），排与排错开不对齐；按「先近方位盘、先正前方」排好；每张牌按顺序找第一个放得下的落点。
// - 每张牌按种子（「房间号:局号:座位」+ 牌 id）抖动位置、旋转 ±20°（到圆角那儿顺着拐弯偏一点）；
//   放得下 = 不出桌、不压方位盘、不越扇区、而且任何一张已经落下的牌被盖住的面积合计不超过 30%（牌面认得出）。
//   量叠压时每张牌四边各放宽 GROW：页面上牌的位置、大小按整像素落，小屏一张牌才二十来像素，差半个像素就多盖好几个百分点，不留余量会到 35% 以上。
// - 牌多放不下就整体缩小（≥0.6 倍）。前面的牌只看更前面的牌，所以多打一张前面的不动；同样的输入、同样的缩放永远同样的输出。
// - 缩放一变整圈都要重排（会滑动，玩家找不到刚才那几张），所以（12-13 找虫 P2）：
//   一局里每家的缩放只降不升（被吃碰杠拿走一张、张数回落也不放大回去）；要缩就一次缩到再多放 HEADROOM 张也放得下，
//   一局通常最多重排一次，而不是 16 张以后每一两张就重排一次。没缩以前牌照样是原大。

export type Side = 'top' | 'bottom' | 'left' | 'right';
export interface Spot { x: number; y: number; rot: number } // 牌左上角（没转时）占牌桌宽高的比例；旋转角度
export interface Pile { k: number; spots: Spot[] }
type Pt = [number, number];

/** FNV-1a + 混合 → 0..1 的伪随机 */
export function rnd(...parts: (string | number)[]): number {
  let h = 2166136261;
  for (const ch of parts.join('|')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; h = Math.imul(h, 3266489909); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const ROT = 20;          // 最大旋转角度
export const DIAL_HALF = 4.55 / 2;      // 方位盘半边长（单位：牌宽 tr；finishes.css 的 --c = 4.55tr）
export const DIAL_RC = 4.55 * 0.08;     // 方位盘圆角半径：各皮肤 8%–18%，按最尖的 8% 算（角最往外）
export const DIAL_R = DIAL_HALF;        // 内切圆半径：离圆心不到这么远一定压到方位盘
export const MAX_COVER = 0.3;   // 一张牌最多被后来的牌盖住这么多（牌面认得出）
const GROW = 0.04;              // 量叠压时每张牌四边各放宽这么多（牌宽的 4%，小屏约 1 像素），给整像素取整留余量（见文件头）
const PAD = 0.18;               // 牌离方位盘外沿至少留这么多（盖过它的描边、阴影和轮到谁的金条）
const EDGE = 0.04;              // 离牌桌边
const K_MIN = 0.6;
const HEADROOM = 5;             // 要缩的时候按「再打这么多张也放得下」来缩，免得过一两张又缩
const H = 4 / 3;                // 牌高 / 牌宽

const CENTER: Record<Side, number> = { right: 0, bottom: Math.PI / 2, left: Math.PI, top: -Math.PI / 2 };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** 牌在这家的占位（左右两家横放） */
export const tileOf = (side: Side) => (side === 'left' || side === 'right' ? { w: H, h: 1 } : { w: 1, h: H });

/** 扇区半宽：按牌桌对角线分 */
export function halfSpan(side: Side, board: { w: number; h: number }) {
  const a = Math.atan2(board.h, board.w);
  return side === 'left' || side === 'right' ? a : Math.PI / 2 - a;
}

/** 转过的牌的四个角（中心 cx,cy；宽高 w,h；角度 deg） */
export function corners(cx: number, cy: number, w: number, h: number, deg: number): Pt[] {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([u, v]) => [cx + (u * w / 2) * c - (v * h / 2) * s, cy + (u * w / 2) * s + (v * h / 2) * c] as Pt);
}

/** 点（相对牌桌中心）到方位盘外沿的距离：外面为正、里面为负 */
export function dialGap(x: number, y: number): number {
  const a = DIAL_HALF - DIAL_RC, qx = Math.abs(x) - a, qy = Math.abs(y) - a;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - DIAL_RC;
}

/** 多边形面积（有向） */
const sarea = (p: Pt[]) => p.reduce((a, [x, y], i) => { const [x2, y2] = p[(i + 1) % p.length]; return a + x * y2 - x2 * y; }, 0) / 2;
export const area = (p: Pt[]) => Math.abs(sarea(p));
/** 两个凸四边形的交集面积（Sutherland–Hodgman） */
export function overlap(a: Pt[], b: Pt[]): number {
  let out = a;
  const ccw = sarea(b) > 0;
  for (let i = 0; i < b.length && out.length; i++) {
    const A = b[i], B = b[(i + 1) % b.length];
    const side = (p: Pt) => { const c = (B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]); return ccw ? c >= 0 : c <= 0; };
    const cut = (P: Pt, Q: Pt): Pt => {
      const a1 = B[1] - A[1], b1 = A[0] - B[0], c1 = a1 * A[0] + b1 * A[1];
      const a2 = Q[1] - P[1], b2 = P[0] - Q[0], c2 = a2 * P[0] + b2 * P[1];
      const det = a1 * b2 - a2 * b1;
      return [(b2 * c1 - b1 * c2) / det, (a1 * c2 - a2 * c1) / det];
    };
    const inp = out; out = [];
    for (let j = 0; j < inp.length; j++) {
      const P = inp[j], Q = inp[(j + 1) % inp.length];
      if (side(Q)) { if (!side(P)) out.push(cut(P, Q)); out.push(Q); } else if (side(P)) out.push(cut(P, Q));
    }
  }
  return out.length > 2 ? area(out) : 0;
}

/** 这块地方合法吗：四个角和四条边中点都在桌内、在自己扇区内；四条边上每一点离方位盘都至少 PAD（方位盘的圆角会顶进牌的平边，所以边上多取几个点） */
function inside(side: Side, board: { w: number; h: number }, cs: Pt[]): boolean {
  const ox = board.w / 2, oy = board.h / 2, span = halfSpan(side, board);
  // 旋转后的包围框也要让开方位盘；小屏上圆角处的牌会碰到盘边和倒计时。
  const limit = DIAL_HALF + 0.10;
  if (!cs.every(([x]) => x < ox - limit) && !cs.every(([x]) => x > ox + limit) &&
      !cs.every(([, y]) => y < oy - limit) && !cs.every(([, y]) => y > oy + limit)) return false;
  const pts = cs.concat(cs.map((p, i) => [(p[0] + cs[(i + 1) % 4][0]) / 2, (p[1] + cs[(i + 1) % 4][1]) / 2] as Pt));
  for (const [x, y] of pts) {
    if (x < EDGE || y < EDGE || x > board.w - EDGE || y > board.h - EDGE) return false;
    const dx = x - ox, dy = y - oy;
    if (Math.abs(wrap(Math.atan2(dy, dx) - CENTER[side])) > span - 0.005) return false;
  }
  for (let i = 0; i < 4; i++) {
    const [x1, y1] = cs[i], [x2, y2] = cs[(i + 1) % 4];
    for (let q = 0; q <= 8; q++) if (dialGap(x1 + (x2 - x1) * q / 8 - ox, y1 + (y2 - y1) * q / 8 - oy) < PAD) return false;
  }
  return true;
}

/** 候选落点（中心、离正前方的角度、这一排在这儿的走向），按「先近方位盘、先正前方」排好；排与排错开不对齐。
 *  第 j 排是方位盘往外平移 t 的圆角方块：正前方一段平边，两头顺着圆角（半径 DIAL_RC + t）拐过去，落点沿着这条线等距排 */
function slots(side: Side, seed: string, board: { w: number; h: number }, k: number) {
  const radial = H * k, tang = k, gap = tang * 1.12;
  const ox = board.w / 2, oy = board.h / 2, span = halfSpan(side, board), rMax = Math.hypot(ox, oy);
  const c0 = CENTER[side], nx = Math.cos(c0), ny = Math.sin(c0), L = DIAL_HALF - DIAL_RC;
  const out: { cx: number; cy: number; da: number; tn: number; d: number }[] = [];
  for (let j = 0; ; j++) {
    const t = PAD + radial * 0.56 + j * radial * 0.82, R = DIAL_RC + t;
    if (DIAL_HALF + t - radial > rMax) break;
    const off = (j % 2 ? 0.5 : 0) + (rnd(seed, 'row', j) - 0.5) * 0.6;
    const m = Math.ceil((2 * L + R * Math.PI / 2) / gap) + 1;
    for (let i = -m; i <= m; i++) {
      const s = (i + off) * gap, as = Math.abs(s), sg = Math.sign(s);
      // 这一排上弧长 s 处：u 沿着这家的横向，v 朝外；tn 是这儿的走向偏了多少（平边 0，圆角上慢慢拐到 90°）
      let u: number, v: number, tn: number;
      if (as <= L) { u = as; v = L + R; tn = 0; }
      else if (as <= L + R * Math.PI / 2) { tn = (as - L) / R; u = L + R * Math.sin(tn); v = L + R * Math.cos(tn); }
      else { u = L + R; v = L - (as - L - R * Math.PI / 2); tn = Math.PI / 2; }
      const da = sg * Math.atan2(u, v);
      if (Math.abs(da) > span) continue;
      u *= sg;
      out.push({ cx: ox + v * nx - u * ny, cy: oy + v * ny + u * nx, da, tn: sg * tn, d: j + (as / gap) * 0.4 + rnd(seed, 'slot', j, i) * 1.1 });
    }
  }
  return out.sort((a, b) => a.d - b.d);
}

function place(ids: number[], seed: string, side: Side, board: { w: number; h: number }, k: number): Spot[] | null {
  const t = tileOf(side), tw = t.w * k, th = t.h * k, A = tw * th, near = Math.hypot(tw, th) + 2 * GROW;
  const S = slots(side, seed, board, k), used = new Uint8Array(S.length);
  const polys: Pt[][] = [], ctr: Pt[] = [], cov: number[] = [];
  const spots: Spot[] = [];
  for (const id of ids) {
    const jr = (rnd(seed, id, 'jr') - 0.5) * 0.42 * H * k, jt = (rnd(seed, id, 'jt') - 0.5) * 0.5 * k, jrot = (rnd(seed, id, 'r') - 0.5) * 2;
    let done = false;
    for (let si = 0; si < S.length && !done; si++) {
      if (used[si]) continue;
      const s = S[si], a = CENTER[side] + s.tn; // 抖动按这一排在这儿的走向：沿排、离排
      const rot0 = Math.max(-ROT, Math.min(ROT, (s.tn * 180 / Math.PI) * 0.4 + jrot * 16));
      for (const f of [1, 0.55, 0.2]) {
        const cx = s.cx + f * (jr * Math.cos(a) - jt * Math.sin(a)), cy = s.cy + f * (jr * Math.sin(a) + jt * Math.cos(a));
        const rot = Math.round(rot0 * (0.5 + f / 2) * 10) / 10;
        const cs = corners(cx, cy, tw, th, rot);
        if (!inside(side, board, cs)) continue;
        const big = corners(cx, cy, tw + 2 * GROW, th + 2 * GROW, rot); // 量叠压时每张牌四边各放宽 GROW
        const add: number[] = [];
        let ok = true;
        for (let p = 0; p < polys.length && ok; p++) {
          if (Math.hypot(ctr[p][0] - cx, ctr[p][1] - cy) >= near) { add.push(0); continue; }
          const o = overlap(polys[p], big) / A;
          if (o > 0.5 || cov[p] + o > MAX_COVER) ok = false; else add.push(o);
        }
        if (!ok) continue;
        add.forEach((o, p) => { cov[p] += o; });
        polys.push(big); ctr.push([cx, cy]); cov.push(0); used[si] = 1;
        spots.push({ x: (cx - tw / 2) / board.w, y: (cy - th / 2) / board.h, rot });
        done = true; break;
      }
    }
    if (!done) return null;
  }
  return spots;
}

const memo = new Map<string, Pile>();
const floors = new Map<string, number>(); // 「种子|方位|牌桌」→ 这一局这家用过的最小缩放（种子里有局号，换一局自然重来）
const trim = <V>(m: Map<string, V>) => { if (m.size > 64) m.delete(m.keys().next().value!); };
/** 一家的牌河：board 是整个牌桌的宽高（单位：牌宽 tr） */
export function ring(ids: number[], seed: string, side: Side, board: { w: number; h: number }, initialScale = 1): Pile {
  const fk = `${seed}|${side}|${initialScale}|${board.w.toFixed(3)}x${board.h.toFixed(3)}`;
  const floor = floors.get(fk) ?? initialScale;
  if (!ids.length) return { k: floor, spots: [] };
  const key = `${fk}|${floor}|${ids.join(',')}`;
  const hit = memo.get(key);
  if (hit) return hit;
  // 开局不为还没打出的五张牌预留位置。超过十张才进入原先的密集排列。
  let k = Math.min(floor, ids.length > 10 ? 1 : initialScale);
  let spots = place(ids, seed, side, board, k);
  while (!spots && k > 1) {
    k = Math.max(1, Math.round((k - 0.08) * 100) / 100);
    spots = place(ids, seed, side, board, k);
  }
  if (!spots) {
    // 一次缩到位：后面补 HEADROOM 张占位牌（id 不和真牌重）一起放得下的最大缩放；前面的牌只看更前面的，真牌的位置就是这一组的前 n 个
    const pad = ids.concat(Array.from({ length: HEADROOM }, (_, i) => 1000 + i));
    while (!spots && k > K_MIN) {
      k = Math.round((k - 0.04) * 100) / 100;
      const all = place(pad, seed, side, board, k);
      spots = all ? all.slice(0, ids.length) : null;
    }
    // 留不出余量（牌已经特别多）：只按真牌缩
    if (!spots) { k = Math.min(1, floor); while (!spots && k > K_MIN) { k = Math.round((k - 0.04) * 100) / 100; spots = place(ids, seed, side, board, k); } }
  }
  // 真放不下（0.6 倍还不够，实战不会有）：最后几张叠在最后一个落点上
  if (!spots) {
    let n = ids.length - 1;
    while (n > 0 && !(spots = place(ids.slice(0, n), seed, side, board, k))) n--;
    spots ??= [];
    const tail = spots[spots.length - 1] ?? { x: 0.5, y: 0.5, rot: 0 };
    while (spots.length < ids.length) spots.push({ ...tail });
  }
  const res = { k, spots };
  if (k < floor) { floors.delete(fk); floors.set(fk, k); trim(floors); }
  trim(memo);
  memo.set(key, res);
  return res;
}
