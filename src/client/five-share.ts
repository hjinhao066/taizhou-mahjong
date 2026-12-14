// 五局小赛赛后成绩单（plan D）：本机 canvas 画竖版 PNG，或生成文字战报；全程匿名（我 / 牌友 A / 电脑 B），
// 只读 FiveView 里的名次、分数，不碰 row.name、房号、链接。用户点了才生成，不在热路径预画；不依赖网络和字体库。
import type { FiveRow, FiveView } from '../engine/five';
import { mulberry32 } from '../engine/tiles';

export type FiveShareResult = 'shared' | 'downloaded' | 'copied' | 'cancelled' | 'failed';
type Lang = 'zh' | 'en';

const TXT = {
  zh: {
    title: '五局小赛 · 成绩单', seal: '终局', brand: '台州麻将', me: '我', friend: '牌友', bot: '电脑',
    rankPre: '第', rankPost: '名', tie: '并列', total: '总分', round: '第{n}局', standings: '全桌排名',
    wins: '胡牌 {n} 次', best: '单局最佳 {v}', marks: '本赛之最', hBest: '最高单局', hStreak: '最长连庄', hComeback: '最大逆转',
    streakV: '{n} 局', more: '等{n}人', trail: '逐局',
  },
  en: {
    title: 'Five-Round Match', seal: 'FINAL', brand: 'Taizhou Mahjong', me: 'Me', friend: 'Friend', bot: 'Bot',
    rankPre: 'No.', rankPost: '', tie: 'tied', total: 'Total', round: 'R{n}', standings: 'Standings',
    wins: 'Wins {n}', best: 'Best round {v}', marks: 'Highlights', hBest: 'Best round', hStreak: 'Longest streak', hComeback: 'Biggest comeback',
    streakV: '{n} rounds', more: '+{n} more', trail: 'Rounds',
  },
};
const fill = (s: string, o: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(o[k]));

// ---------- 数据 → 匿名模型 ----------
interface Anon { rank: number; tied: boolean; name: string; mine: boolean; net: number; wins: number; best: number; streak: number; comeback: number; scores: (number | null)[]; played: boolean }
interface Mark { label: string; value: string; who: string }
export interface FiveModel { lang: Lang; me: Anon; rows: Anon[]; cols: number; marks: Mark[] }

const num = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? Math.max(-99999, Math.min(99999, Math.round(x))) : 0; };
const cell = (v: unknown) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : num(v));
const letter = (i: number) => String.fromCharCode(65 + (i % 26));
/** 文字里用普通减号，图上用真减号 */
const sgn = (v: number, minus = '-') => (v > 0 ? `+${v}` : v < 0 ? `${minus}${-v}` : '0');

/** 只有完赛且有「我」才出战报；其余（未完成、旁观、空数据）返回 null */
export function fiveModel(five: FiveView | null | undefined, langIn: Lang): FiveModel | null {
  const lang: Lang = langIn === 'en' ? 'en' : 'zh';
  const T = TXT[lang];
  const src: FiveRow[] = Array.isArray(five?.rows) ? five!.rows.filter((r) => r && typeof r === 'object') : [];
  if (!five || five.done !== true || !src.length) return null;
  const mi = src.findIndex((r) => r.mine === true);
  if (mi < 0) return null;
  let k = 0;
  const base = src.map((r, i) => {
    const scores = Array.isArray(r.scores) ? r.scores.map(cell) : [];
    const rk = Number(r.rank);
    return {
      i, r, scores,
      rank: Number.isInteger(rk) && rk >= 1 ? rk : 1 + src.filter((o) => num(o.net) > num(r.net)).length,
      name: i === mi ? T.me : `${r.bot === true ? T.bot : T.friend} ${letter(k++)}`,
    };
  });
  base.sort((a, b) => a.rank - b.rank || a.i - b.i);
  const rows: Anon[] = base.map((b) => ({
    rank: b.rank, tied: base.filter((o) => o.rank === b.rank).length > 1, name: b.name, mine: b.i === mi,
    net: num(b.r.net), wins: Math.max(0, num(b.r.wins)), best: num(b.r.best), streak: Math.max(0, num(b.r.streak)), comeback: Math.max(0, num(b.r.comeback)), scores: b.scores, played: b.scores.some((x) => x !== null),
  }));
  const cols = Math.max(1, Math.min(9, Math.max(num(five.count), ...rows.map((r) => r.scores.length))));
  for (const r of rows) while (r.scores.length < cols) r.scores.push(null);
  const marks: Mark[] = [];
  const who = (hit: (r: Anon) => boolean) => { const h = rows.filter(hit); return h[0].name + (h.length > 1 ? ' ' + fill(T.more, { n: h.length - 1 }) : ''); };
  const played = rows.filter((r) => r.played);
  if (played.length) {
    const b = Math.max(...played.map((r) => r.best));
    marks.push({ label: T.hBest, value: sgn(b), who: who((r) => r.played && r.best === b) });
  }
  const st = Math.max(0, ...rows.map((r) => r.streak));
  if (st >= 2) marks.push({ label: T.hStreak, value: fill(T.streakV, { n: st }), who: who((r) => r.streak === st) });
  const cb = Math.max(0, ...rows.map((r) => r.comeback));
  if (cb > 0) marks.push({ label: T.hComeback, value: '+' + cb, who: who((r) => r.comeback === cb) });
  return { lang, me: rows.find((r) => r.mine)!, rows, cols, marks };
}

/** 匿名文字战报（复制 / 降级分享用） */
export function fiveText(five: FiveView | null | undefined, lang: Lang): string | null {
  const m = fiveModel(five, lang);
  if (!m) return null;
  const T = TXT[m.lang];
  const zh = m.lang === 'zh';
  const rk = (r: Anon) => (zh ? (r.tied ? `${T.tie}${T.rankPre}${r.rank}${T.rankPost}` : `${T.rankPre}${r.rank}${T.rankPost}`) : (r.tied ? `T${r.rank}` : `${T.rankPre} ${r.rank}`));
  const trail = (r: Anon) => r.scores.map((x) => (x === null ? '-' : sgn(x))).join(' ');
  const L = [T.title, `${m.me.name} ${rk(m.me)} · ${T.total} ${sgn(m.me.net)}`, `${T.trail} ${trail(m.me)}`,
    [fill(T.wins, { n: m.me.wins }), m.me.played ? fill(T.best, { v: sgn(m.me.best) }) : ''].filter(Boolean).join(' · '), '', T.standings];
  for (const r of m.rows) L.push(`${r.tied ? (zh ? T.tie : 'T') : ''}${r.rank}. ${r.name} ${sgn(r.net)} | ${trail(r)}`);
  if (m.marks.length) { L.push('', T.marks); for (const x of m.marks) L.push(zh ? `${x.label} ${x.value}（${x.who}）` : `${x.label} ${x.value} (${x.who})`); }
  L.push('', T.brand);
  return L.join('\n');
}

// ---------- 画图 ----------
const W = 1080, M = 76, ROW = 76;
const SERIF = '"Songti SC","STSong","Noto Serif CJK SC","Source Han Serif SC","Songti TC",Georgia,serif';
const SANS = '-apple-system,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","Helvetica Neue",Arial,sans-serif';
const C = { paper: '#F6EEDC', ink: '#2B2014', mut: '#6B5A3E', gold: '#B8893A', seal: '#B5311C', win: '#B5311C', lose: '#2F6B4F', cream: '#FFF6E6' };
const tone = (v: number | null) => (v === null || v === 0 ? C.mut : v > 0 ? C.win : C.lose);

function layout(m: FiveModel) {
  const rowsTop = 836, rowsEnd = rowsTop + m.rows.length * ROW;
  const hlRule = rowsEnd + 44, hlTitle = hlRule + 64, hlTop = hlTitle + 22;
  const hlEnd = m.marks.length ? hlTop + m.marks.length * 74 : rowsEnd;
  const foot = hlEnd + 76;
  return { rowsTop, rowsEnd, hlRule, hlTitle, hlTop, foot, H: foot + 84 };
}

type Ctx = CanvasRenderingContext2D;
interface Put { w?: number; a?: CanvasTextAlign; fam?: string; max?: number }
function put(c: Ctx, text: string, x: number, y: number, size: number, color: string, o: Put = {}) {
  const w = o.w ?? 400, fam = o.fam ?? SANS;
  let s = size;
  c.font = `${w} ${s}px ${fam}`;
  while (o.max && s > 14 && c.measureText(text).width > o.max) { s -= 2; c.font = `${w} ${s}px ${fam}`; }
  c.textAlign = o.a ?? 'left';
  c.textBaseline = 'alphabetic';
  c.fillStyle = color;
  c.fillText(text, x, y);
  return c.measureText(text).width;
}
function hair(c: Ctx, x1: number, y: number, x2: number, a = 0.7) {
  c.save(); c.globalAlpha = a; c.strokeStyle = C.gold; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(x1, y); c.lineTo(x2, y); c.stroke(); c.restore();
}

function paper(c: Ctx, H: number) {
  c.fillStyle = C.paper; c.fillRect(0, 0, W, H);
  const rnd = mulberry32(20261213);
  for (let i = 0; i < Math.round(H * 1.4); i++) { // 纸面细点
    c.fillStyle = `rgba(110,80,30,${(0.04 + rnd() * 0.06).toFixed(3)})`;
    c.beginPath(); c.arc(rnd() * W, rnd() * H, 0.5 + rnd() * 1.1, 0, Math.PI * 2); c.fill();
  }
  c.lineWidth = 1;
  for (let i = 0; i < Math.round(H / 14); i++) { // 纸纤维
    const x = rnd() * W, y = rnd() * H, a = rnd() * Math.PI, l = 18 + rnd() * 40;
    c.strokeStyle = `rgba(150,120,70,${(0.05 + rnd() * 0.05).toFixed(3)})`;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5 + 4, x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
  }
  const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
  g.addColorStop(0, 'rgba(150,110,50,0)'); g.addColorStop(1, 'rgba(150,110,50,0.16)');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // 双线金框 + 四角菱形
  c.strokeStyle = C.gold; c.lineWidth = 3; c.strokeRect(28, 28, W - 56, H - 56);
  c.globalAlpha = 0.6; c.lineWidth = 1; c.strokeRect(40, 40, W - 80, H - 80); c.globalAlpha = 1;
  c.fillStyle = C.gold;
  for (const [x, y] of [[28, 28], [W - 28, 28], [28, H - 28], [W - 28, H - 28]]) {
    c.save(); c.translate(x, y); c.rotate(Math.PI / 4); c.fillRect(-8, -8, 16, 16); c.fillStyle = C.paper; c.fillRect(-3.5, -3.5, 7, 7); c.restore(); c.fillStyle = C.gold;
  }
}

function seal(c: Ctx, cx: number, cy: number, size: number, text: string, zh: boolean) {
  const rnd = mulberry32(77), h = size / 2, r = 14;
  c.save(); c.translate(cx, cy); c.rotate(-0.07);
  c.fillStyle = C.seal; c.beginPath();
  c.moveTo(-h + r, -h); c.arcTo(h, -h, h, h, r); c.arcTo(h, h, -h, h, r); c.arcTo(-h, h, -h, -h, r); c.arcTo(-h, -h, h, -h, r); c.closePath(); c.fill();
  c.strokeStyle = C.cream; c.globalAlpha = 0.75; c.lineWidth = 2.5; c.strokeRect(-h + 9, -h + 9, size - 18, size - 18); c.globalAlpha = 1;
  put(c, text, 0, zh ? 14 : 10, zh ? 44 : 28, C.cream, { w: 800, a: 'center', fam: SERIF, max: size - 34 });
  for (let i = 0; i < 46; i++) { // 印泥不匀：露出纸色的小点
    c.fillStyle = `rgba(246,238,220,${(0.35 + rnd() * 0.5).toFixed(2)})`;
    c.beginPath(); c.arc((rnd() - 0.5) * size, (rnd() - 0.5) * size, 0.8 + rnd() * 1.8, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

function draw(c: Ctx, m: FiveModel) {
  const T = TXT[m.lang], zh = m.lang === 'zh', L = layout(m), me = m.me;
  paper(c, L.H);
  // 标题行
  put(c, T.title, M, 150, 64, C.ink, { w: 800, fam: SERIF, max: W - 2 * M - 170 });
  seal(c, W - M - 60, 118, 112, T.seal, zh);
  hair(c, M, 214, W - M);

  // 我：名次 + 总分（最大的两个数字）
  // 先画右边的总分（五位数会自动缩小），左边名次按剩下的宽度缩，两边至少留 36 的空
  const nw = put(c, sgn(me.net, '−'), W - M, 380, 132, tone(me.net), { w: 800, a: 'right', fam: SERIF, max: 420 });
  const gauge = (t: string, s: number, w: number, fam: string) => { c.font = `${w} ${s}px ${fam}`; return c.measureText(t).width; };
  const preW = T.rankPre ? gauge(T.rankPre, 44, 600, SERIF) + 8 : 0, postW = T.rankPost ? gauge(T.rankPost, 44, 600, SERIF) + 14 : 0;
  const tieW = me.tied ? gauge(T.tie, 34, 700, SANS) : 0;
  const room = W - M - nw - 36 - M - preW - postW - tieW - 8;
  let rs = 210;
  while (rs > 90 && gauge(String(me.rank), rs, 800, SERIF) > room) rs -= 10;
  let x = M;
  if (T.rankPre) x += put(c, T.rankPre, x, 440, 44, C.mut, { w: 600, fam: SERIF }) + 8;
  x += put(c, String(me.rank), x, 440, rs, me.rank === 1 ? C.seal : C.ink, { w: 800, fam: SERIF }) + 8;
  if (T.rankPost) x += put(c, T.rankPost, x, 440, 44, C.mut, { w: 600, fam: SERIF }) + 14;
  if (me.tied) put(c, T.tie, x, 440, 34, C.seal, { w: 700 });
  put(c, T.total, W - M, 424, 30, C.mut, { a: 'right', w: 600 });
  put(c, [fill(T.wins, { n: me.wins }), me.played ? fill(T.best, { v: sgn(me.best, '−') }) : ''].filter(Boolean).join('  ·  '), M, 500, 32, C.mut, { w: 600, max: W - 2 * M });
  // 逐局轨迹：每局一格，分数带正负号
  const cw = (W - 2 * M) / m.cols, top = 540;
  hair(c, M, top, W - M, 0.9); hair(c, M, top + 132, W - M, 0.9);
  me.scores.forEach((v, i) => {
    const cx = M + cw * i + cw / 2;
    if (i) { c.save(); c.globalAlpha = 0.45; c.strokeStyle = C.gold; c.lineWidth = 1.5; c.beginPath(); c.moveTo(M + cw * i, top + 18); c.lineTo(M + cw * i, top + 114); c.stroke(); c.restore(); }
    put(c, fill(T.round, { n: i + 1 }), cx, top + 44, 24, C.mut, { a: 'center', w: 600, max: cw - 10 });
    put(c, v === null ? '–' : sgn(v, '−'), cx, top + 104, 54, tone(v), { a: 'center', w: 800, fam: SERIF, max: cw - 14 });
  });

  // 全桌排名
  hair(c, M, 726, W - M, 0.9);
  put(c, T.standings, M, 790, 36, C.ink, { w: 800, fam: SERIF });
  const ra = M + 372, rw = W - M - 190 - ra, rc = rw / m.cols; // 逐局区
  for (let i = 0; i < m.cols; i++) put(c, String(i + 1), ra + rc * i + rc / 2, 790, 24, C.mut, { a: 'center', w: 600 });
  put(c, T.total, W - M - 8, 790, 24, C.mut, { a: 'right', w: 600 });
  m.rows.forEach((r, i) => {
    const y = L.rowsTop + i * ROW, b = y + ROW / 2 + 12;
    if (r.mine) {
      c.fillStyle = 'rgba(181,49,28,0.09)'; c.fillRect(M - 16, y + 4, W - 2 * M + 32, ROW - 8);
      c.strokeStyle = C.gold; c.globalAlpha = 0.7; c.lineWidth = 1.5; c.strokeRect(M - 16, y + 4, W - 2 * M + 32, ROW - 8); c.globalAlpha = 1;
    } else if (i) hair(c, M, y, W - M, 0.3);
    const rn = put(c, String(r.rank), M + 6, b, 40, r.rank === 1 ? C.seal : C.ink, { w: 800, fam: SERIF });
    if (r.tied) put(c, T.tie, M + 6 + rn + 8, b - 2, 20, C.mut, { w: 600 });
    put(c, r.name, M + 120, b - 2, 32, C.ink, { w: r.mine ? 800 : 600, max: 232 });
    const fs = m.cols > 5 ? 24 : 30;
    r.scores.forEach((v, j) => put(c, v === null ? '–' : sgn(v, '−'), ra + rc * j + rc / 2, b - 2, fs, tone(v), { a: 'center', w: 600, max: rc - 6 }));
    put(c, sgn(r.net, '−'), W - M - 8, b, 44, tone(r.net), { a: 'right', w: 800, fam: SERIF, max: 170 });
  });

  // 本赛之最（无则不出，没有逆转就不报逆转）
  if (m.marks.length) {
    hair(c, M, L.hlRule, W - M, 0.9);
    put(c, T.marks, M, L.hlTitle, 36, C.ink, { w: 800, fam: SERIF });
    m.marks.forEach((k, i) => {
      const b = L.hlTop + i * 74 + 50;
      put(c, k.label, M, b, 30, C.mut, { w: 600, max: 250 });
      put(c, k.value, M + 290, b + 2, 46, C.seal, { w: 800, fam: SERIF, max: 230 });
      put(c, k.who, W - M, b, 30, C.ink, { a: 'right', w: 600, max: 330 });
    });
  }
  hair(c, M, L.foot - 36, W - M, 0.5);
  put(c, T.brand, W / 2, L.foot + 8, 26, C.mut, { a: 'center', w: 600, fam: SERIF });
}

function render(m: FiveModel): Promise<Blob | null> {
  try {
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = layout(m).H;
    const c = cv.getContext('2d');
    if (!c || typeof cv.toBlob !== 'function') return Promise.resolve(null);
    draw(c, m);
    return new Promise((ok) => { try { cv.toBlob((b) => ok(b), 'image/png'); } catch { ok(null); } });
  } catch { return Promise.resolve(null); }
}

// ---------- 出口 ----------
const nav = () => (typeof navigator !== 'undefined' ? (navigator as Navigator) : undefined);
const aborted = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError';

async function copyText(text: string): Promise<boolean> {
  try { const n = nav(); if (n?.clipboard?.writeText) { await n.clipboard.writeText(text); return true; } } catch { /* 走老办法 */ }
  try {
    const t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(t); t.select(); t.setSelectionRange?.(0, text.length);
    const ok = document.execCommand('copy');
    t.remove?.();
    return ok === true;
  } catch { return false; }
}

function download(blob: Blob): boolean {
  try {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
    const a = document.createElement('a');
    if (!a || !('download' in a)) return false;
    const url = URL.createObjectURL(blob);
    a.href = url; a.download = 'five-result.png';
    document.body?.appendChild(a); a.click(); a.remove?.();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch { /* 无所谓 */ } }, 4000);
    return true;
  } catch { return false; }
}

/** 复制匿名文字战报；没有完赛或没有本人、复制被拒都返回 false */
export async function copyFive(five: FiveView, lang: 'zh' | 'en'): Promise<boolean> {
  try { const t = fiveText(five, lang); return t ? await copyText(t) : false; } catch { return false; }
}

/**
 * 分享：系统分享 PNG → 本机下载 PNG → 文字（系统分享 / 复制）。
 * 必须在点击事件里直接调用（先同步画图，画完立刻 navigator.share，中间没有别的等待，保住用户手势）；
 * 用户在系统分享面板里取消就停，不转下载也不复制。
 */
export async function shareFive(five: FiveView, lang: 'zh' | 'en'): Promise<FiveShareResult> {
  try {
    const m = fiveModel(five, lang);
    if (!m) return 'failed';
    const blob = await render(m);
    const n = nav();
    if (blob) {
      try {
        const file = new File([blob], 'five-result.png', { type: 'image/png' });
        if (n?.share && n.canShare?.({ files: [file] })) { await n.share({ files: [file], title: TXT[m.lang].title }); return 'shared'; }
      } catch (e) { if (aborted(e)) return 'cancelled'; /* 手势过期、被拒：往下走 */ }
      if (download(blob)) return 'downloaded';
    }
    const text = fiveText(five, lang)!;
    try { if (n?.share) { await n.share({ text }); return 'shared'; } } catch (e) { if (aborted(e)) return 'cancelled'; }
    return (await copyText(text)) ? 'copied' : 'failed';
  } catch { return 'failed'; }
}
