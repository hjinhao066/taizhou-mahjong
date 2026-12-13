// 给老外看牌（老大 12-13）：牌面左上角的小号英文角标（5C / 7B / 3D、E S W N、Red Grn Wht），
// 悬停、长按显示全名（"5 of Bamboo"、"Red Dragon"），第一次进英文牌桌弹一次牌面图例。
// 角标开关「Show tile labels」：英文默认开，中文默认关；各自记在 localStorage。
import { lang } from './i18n';

const KEY = { zh: 'mj-tlabel-zh', en: 'mj-tlabel-en' } as const;
const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* 无痕模式 */ } },
};
export const labelsOn = (): boolean => { const v = ls.get(KEY[lang]); return v === null ? lang === 'en' : v === '1'; };
export const setLabels = (on: boolean) => ls.set(KEY[lang], on ? '1' : '0');

const SUIT_KEY = ['C', 'B', 'D'];
const SUIT_FULL = ['Characters', 'Bamboo', 'Dots'];
const HONOR_KEY = ['E', 'S', 'W', 'N', 'Red', 'Grn', 'Wht'];
export const HONOR_FULL = ['East', 'South', 'West', 'North', 'Red Dragon', 'Green Dragon', 'White Dragon'];
/** 角标：5C（万）、7B（条）、3D（筒）；风 E S W N；箭 Red Grn Wht */
export function tileLabel(k: number): string {
  if (k < 0) return '';
  return k < 27 ? `${(k % 9) + 1}${SUIT_KEY[Math.floor(k / 9)]}` : HONOR_KEY[k - 27];
}
/** 全名（英文）："5 of Bamboo"、"East"、"Red Dragon" */
export function tileFull(k: number): string {
  if (k < 0) return '';
  return k < 27 ? `${(k % 9) + 1} of ${SUIT_FULL[Math.floor(k / 9)]}` : HONOR_FULL[k - 27];
}
/** 叠在牌面上的角标（开着时）；读屏不读（图的 alt 已经有牌名） */
export const labelHtml = (k: number): string => (labelsOn() && k >= 0 ? `<b class="tl${k >= 31 ? ' tl-w' : ''}" aria-hidden="true">${tileLabel(k)}</b>` : '');

// ---------- 第一次进英文牌桌：牌面图例 ----------
const LEGEND_OFF = 'mj-legend-off';
const LEGEND_SEEN = 'mj-legend-seen'; // 这个标签页里弹过了（sessionStorage）
export const legendOff = () => ls.get(LEGEND_OFF) === '1';
export const setLegendOff = (off: boolean) => { try { if (off) localStorage.setItem(LEGEND_OFF, '1'); else localStorage.removeItem(LEGEND_OFF); } catch { /* 无痕模式 */ } };
/** 该不该自动弹：英文、没勾过不再提示、这个标签页还没弹过 */
export function legendDue(): boolean {
  if (lang !== 'en' || legendOff()) return false;
  try { return sessionStorage.getItem(LEGEND_SEEN) !== '1'; } catch { return false; }
}
export function legendShown() { try { sessionStorage.setItem(LEGEND_SEEN, '1'); } catch { /* 无痕模式 */ } }

// ---------- 长按看全名（触屏没有悬停） ----------
// 手牌不做：手牌长按是「预打」，拖出去是出牌；这里只管牌河、副露、结算这些看的牌
let pressTimer = 0;
let pressAt: { x: number; y: number } | null = null;
let bubble: HTMLElement | null = null;
let bubbleTimer = 0;
function hideBubble() { clearTimeout(bubbleTimer); bubble?.remove(); bubble = null; }
function showBubble(r: DOMRect, text: string) {
  hideBubble();
  const b = document.createElement('div');
  b.className = 'tname';
  b.setAttribute('role', 'status');
  b.textContent = text;
  document.body.appendChild(b);
  const w = b.offsetWidth;
  b.style.left = `${Math.round(Math.min(innerWidth - w - 6, Math.max(6, r.left + r.width / 2 - w / 2)))}px`;
  b.style.top = `${Math.round(Math.max(6, r.top - b.offsetHeight - 6))}px`;
  bubble = b;
  bubbleTimer = window.setTimeout(hideBubble, 1800);
}
const cancelPress = () => { clearTimeout(pressTimer); pressAt = null; };
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('pointerdown', (e) => {
    cancelPress();
    if (e.pointerType === 'mouse') return; // 鼠标有 title 悬停提示
    // data-tip（名牌上的白板数等，中英都有）优先；牌的全名只在英文、不在手牌里
    const tipEl = (e.target as Element)?.closest?.<HTMLElement>('[data-tip]');
    const el = tipEl ?? (lang === 'en' ? (e.target as Element)?.closest?.<HTMLElement>('.t[data-name]') : null);
    if (!el || (!tipEl && el.closest('.hand'))) return;
    const name = tipEl ? tipEl.dataset.tip! : el.dataset.name!;
    pressAt = { x: e.clientX, y: e.clientY };
    // 等待时别家可能已经吃碰走了这张牌。只在原牌河仍在时沿用按下的位置。
    const river = el.closest('.river');
    const anchor = river ? el.getBoundingClientRect() : null;
    pressTimer = window.setTimeout(() => {
      pressAt = null;
      if (tipEl) { if (el.isConnected && el.dataset.tip === name) showBubble(el.getBoundingClientRect(), name); return; }
      if (lang !== 'en') return;
      if (el.isConnected && el.dataset.name === name) showBubble(el.getBoundingClientRect(), name);
      else if (river?.isConnected && anchor) showBubble(anchor, name);
    }, 450);
  }, { passive: true });
  document.addEventListener('pointermove', (e) => { if (pressAt && Math.hypot(e.clientX - pressAt.x, e.clientY - pressAt.y) > 8) cancelPress(); }, { passive: true, capture: true });
  for (const ev of ['pointerup', 'pointercancel', 'scroll'] as const) document.addEventListener(ev, cancelPress, { passive: true, capture: true });
}
