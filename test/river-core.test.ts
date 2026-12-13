// 写实牌河第二版（环形，12-13 顺着圆角方块的方位盘）：同样输入同样结果；不出桌、不压方位盘（离外沿 ≥0.15 张牌宽）、不越扇区；旋转 ≤20°；缩放 ≥0.6；任意一张被后面的牌盖住不超过 30%；先落在方位盘边、自己正前方
import { describe, expect, it } from 'vitest';
import { DIAL_R, MAX_COVER, ROT, area, corners, dialGap, overlap, ring, tileOf, type Side } from '../src/client/river-core';

const SIDES: Side[] = ['top', 'bottom', 'left', 'right'];
const ids = (n: number, from = 0) => Array.from({ length: n }, (_, i) => (from + i * 5) % 136);
// 牌桌大小（单位 tr）：照 main.ts layout() 的 --bw/--bh = 6tr + 2×(rd + 列数×4/3 tr + 6px)；横屏左右 3 列、上下 2 排，竖屏反过来；矮横屏 rd=0.2
const bd = (cols: number, rows: number, rd: number, tr: number) => ({ w: 6 + 2 * (rd + cols * 4 / 3 + 6 / tr), h: 6 + 2 * (rd + rows * 4 / 3 + 6 / tr) });
const BOARDS = { big: bd(3, 2, 0.45, 50), short: bd(3, 2, 0.2, 22), portrait: bd(2, 3, 0.45, 26) };
const geo = (side: Side, board: { w: number; h: number }, s: { x: number; y: number; rot: number }, k: number) => {
  const t = tileOf(side), w = t.w * k, h = t.h * k;
  return corners(s.x * board.w + w / 2, s.y * board.h + h / 2, w, h, s.rot);
};
describe('写实牌河 ring()', () => {
  for (const [orient, board] of Object.entries(BOARDS)) for (const side of SIDES) {
    it(`${orient} ${side}：1–30 张不出桌、不压圆盘、不越扇区、旋转 ≤20°、缩放 ≥0.6`, () => {
      const ox = board.w / 2, oy = board.h / 2, span = side === 'left' || side === 'right' ? Math.atan2(oy, ox) : Math.PI / 2 - Math.atan2(oy, ox);
      const c0 = { right: 0, bottom: Math.PI / 2, left: Math.PI, top: -Math.PI / 2 }[side];
      for (let n = 1; n <= 30; n++) {
        const p = ring(ids(n), `12345:3:${side}`, side, board);
        expect(p.spots).toHaveLength(n);
        expect(p.k).toBeGreaterThanOrEqual(0.6);
        for (const s of p.spots) {
          expect(Math.abs(s.rot)).toBeLessThanOrEqual(ROT);
          for (const [x, y] of geo(side, board, s, p.k)) {
            expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(board.w);
            expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(board.h);
            expect(Math.hypot(x - ox, y - oy)).toBeGreaterThan(DIAL_R);
            expect(dialGap(x - ox, y - oy)).toBeGreaterThan(0.15);
            expect(Math.abs(Math.atan2(Math.sin(Math.atan2(y - oy, x - ox) - c0), Math.cos(Math.atan2(y - oy, x - ox) - c0)))).toBeLessThanOrEqual(span);
          }
        }
      }
    });
  }

  it('同一局同样的牌：两次一模一样；换一局不一样', () => {
    const a = ring(ids(14), '20001:2:0', 'bottom', BOARDS.big);
    expect(ring(ids(14), '20001:2:0', 'bottom', { ...BOARDS.big })).toEqual(a);
    expect(ring(ids(14), '20001:3:0', 'bottom', BOARDS.big)).not.toEqual(a);
  });

  it('多打一张：前面的牌不动（缩放没变时）', () => {
    const a = ring(ids(9), 's', 'left', BOARDS.big), b = ring(ids(10), 's', 'left', BOARDS.big);
    expect(b.k).toBe(a.k);
    expect(b.spots.slice(0, 9)).toEqual(a.spots);
  });

  it('先落在圆盘边、自己正前方：前 3 张离圆心不超过圆盘半径 + 2 张牌高，方向偏离正前方 < 40°；牌多时铺满一圈（离圆盘近的一圈先占）', () => {
    for (const [, board] of Object.entries(BOARDS)) for (const side of SIDES) {
      const p = ring(ids(3), 'near', side, board), t = tileOf(side);
      const c0 = { right: 0, bottom: Math.PI / 2, left: Math.PI, top: -Math.PI / 2 }[side];
      for (const s of p.spots) {
        const cx = s.x * board.w + t.w * p.k / 2 - board.w / 2, cy = s.y * board.h + t.h * p.k / 2 - board.h / 2;
        expect(Math.hypot(cx, cy)).toBeLessThan(DIAL_R + 2 * 4 / 3);
        expect(Math.abs(Math.atan2(Math.sin(Math.atan2(cy, cx) - c0), Math.cos(Math.atan2(cy, cx) - c0)))).toBeLessThan((40 * Math.PI) / 180);
      }
    }
  });

  it('环形：24 张时扇区两边（偏离正前方 > 25°）也有牌，且平均离圆心比 8 张时远', () => {
    for (const side of SIDES) {
      const b = BOARDS.big, c0 = { right: 0, bottom: Math.PI / 2, left: Math.PI, top: -Math.PI / 2 }[side], t = tileOf(side);
      const polar = (p: ReturnType<typeof ring>) => p.spots.map((s) => { const x = s.x * b.w + t.w * p.k / 2 - b.w / 2, y = s.y * b.h + t.h * p.k / 2 - b.h / 2; return { r: Math.hypot(x, y), a: Math.abs(Math.atan2(Math.sin(Math.atan2(y, x) - c0), Math.cos(Math.atan2(y, x) - c0))) }; });
      const p24 = polar(ring(ids(24), 'wide', side, b)), p8 = polar(ring(ids(8), 'wide', side, b));
      expect(p24.filter((q) => q.a > (25 * Math.PI) / 180).length).toBeGreaterThanOrEqual(4);
      expect(p24.reduce((a, q) => a + q.r, 0) / 24).toBeGreaterThan(p8.reduce((a, q) => a + q.r, 0) / 8);
    }
  });

  it('牌面认得出：每张被后打的牌盖住的面积合计 ≤ 30%', () => {
    for (const [orient, board] of Object.entries(BOARDS)) for (const side of SIDES) for (const n of [8, 16, 24, 30]) for (const sd of ['a', 'b', 'c']) {
      const p = ring(ids(n, n), `${sd}:${n}`, side, board);
      const polys = p.spots.map((s) => geo(side, board, s, p.k));
      const A = area(polys[0]);
      for (let i = 0; i < n; i++) {
        let cov = 0;
        for (let j = i + 1; j < n; j++) cov += overlap(polys[i], polys[j]);
        expect(cov / A, `${orient} ${side} n=${n} ${sd} 第 ${i} 张`).toBeLessThanOrEqual(MAX_COVER + 1e-9);
      }
    }
  });
});
