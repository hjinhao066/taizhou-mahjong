// 自己写的文字对比度检查（WCAG AA：正文 4.5:1，大字 3:1）：老大 12-13 规则页换成米黄底以后，浅绿、白色的字看不见了。
// 对每个有文字的可见元素，前景色乘上一路的 opacity，背景往上逐层叠半透明底色直到不透明；
// 碰到渐变底就取渐变里每个颜色各算一遍、按最差的算；碰到图片底（牌面、头像、桌布图）跳过（量不准）。
import type { Page } from '@playwright/test';

export type Bad = { text: string; ratio: number; need: number; fg: string; bg: string; sel: string };

export async function contrastIssues(page: Page, root: string, imageWorst = false): Promise<Bad[]> {
  return page.evaluate(([rootSel, imageWorst]) => {
    type C = [number, number, number, number];
    const parse = (s: string): C | null => {
      const m = s.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    };
    const over = (top: C, bot: C): C => {
      const a = top[3] + bot[3] * (1 - top[3]);
      if (a === 0) return [0, 0, 0, 0];
      return [0, 1, 2].map((i) => (top[i] * top[3] + bot[i] * bot[3] * (1 - top[3])) / a).concat(a) as C;
    };
    const lum = (c: C) => {
      const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
    };
    const ratio = (a: C, b: C) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const gradColors = (img: string): C[] => (img.match(/rgba?\([^)]+\)/g) ?? []).map((s) => parse(s)!).filter(Boolean);
    // 背景候选：从 el 往上，叠到不透明为止；渐变展开成多个候选
    const backs = (el: Element): C[] | null => {
      let layers: C[][] = [];
      for (let e: Element | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.backgroundClip === 'text' || (cs as any).webkitBackgroundClip === 'text') continue; // 渐变字的「背景」只在字上，不是底色
        // 圆按钮的底色画在 ::before 上（.ib）：叠在元素自己的底色之上
        const pb = getComputedStyle(e, '::before');
        if (e !== el) {
          const pc = pb.content !== 'none' && pb.position === 'absolute' ? parse(pb.backgroundColor) : null;
          if (pc && pc[3] > 0) { layers.push([pc]); if (pc[3] >= 0.99) break; }
        }
        const img = cs.backgroundImage;
        const bc = parse(cs.backgroundColor) ?? [0, 0, 0, 0];
        if (img && img !== 'none') {
          if (/url\(/.test(img)) { if (!imageWorst) return null; layers.push([[255, 255, 255, 1], [0, 0, 0, 1]]); break; } // 图片底量不准：默认跳过；imageWorst 时按最亮、最暗两种都算
          const g = gradColors(img);
          if (g.length) { layers.push(g.map((c) => over(c, bc))); if (g.every((c) => c[3] >= 0.99)) break; continue; }
        }
        if (bc[3] > 0) { layers.push([bc]); if (bc[3] >= 0.99) break; }
      }
      // 从最底层往上叠，组合取所有候选
      let out: C[] = [[255, 255, 255, 1]];
      for (const L of layers.reverse()) out = out.flatMap((b) => L.map((t) => over(t, b)));
      return out.slice(0, 64);
    };
    const root = document.querySelector(rootSel as string);
    if (!root) return [{ text: 'NO ROOT ' + rootSel, ratio: 0, need: 0, fg: '', bg: '', sel: rootSel as string }];
    const bad: { text: string; ratio: number; need: number; fg: string; bg: string; sel: string }[] = [];
    const seen = new Set<Element>();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const txt = (n.textContent ?? '').trim();
      if (!txt) continue;
      const el = n.parentElement!;
      if (seen.has(el)) continue;
      seen.add(el);
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (el.closest('[aria-hidden="true"]') || cs.clip === 'rect(0px, 0px, 0px, 0px)' || (r.width <= 1 && r.height <= 1)) continue;
      const fill = cs.webkitTextFillColor;
      if (fill && parse(fill)?.[3] === 0) continue; // 渐变字（金字标题）跳过
      if (parseFloat(cs.fontSize) === 0) continue;
      let op = 1;
      for (let e: Element | null = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
      if (op < 0.05) continue;
      const fg0 = parse(fill && parse(fill) ? fill : cs.color)!;
      const bgs = backs(el);
      if (!bgs) continue;
      const size = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700;
      const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
      let worst = 99, wbg: C = [0, 0, 0, 1];
      for (const b of bgs) {
        const fg = over([fg0[0], fg0[1], fg0[2], fg0[3] * op], b);
        const k = ratio(fg, b);
        if (k < worst) { worst = k; wbg = b; }
      }
      if (worst < need) {
        const sel = el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '');
        bad.push({ text: txt.slice(0, 40), ratio: Math.round(worst * 100) / 100, need, fg: cs.color + (op < 1 ? ` ×${op.toFixed(2)}` : ''), bg: `rgb(${wbg.slice(0, 3).map(Math.round).join(',')})`, sel });
      }
    }
    return bad;
  }, [root, imageWorst] as const);
}
