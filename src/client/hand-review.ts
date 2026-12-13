// 结算页「关键一手 · 换一张打呢？」（老大 12-13）：页面部分。记录规则在 hand-review-core.ts。
// 次级入口，内联折叠在结算题字下、明细上面（在中间那块滚动区里，底栏「下一局」永远不被盖住）；只用现有牌图和牌桌版式，没有动画。
// 点击都走 data-act（hrToggle / hrPick / hrBack），不在 .hand 里，打牌那套事件委托碰不到。
import { tingMarks } from './ting';
import { HandReview, type Option, type Snap } from './hand-review-core';
import { lang, t, tileName, type Key } from './i18n';

/** 本局内存一份，刷新就没有（只在这台设备、这一局） */
const review = new HandReview();
export const reviewState = (v: any, watch: boolean) => review.state(v, watch);
export const reviewFail = () => review.fail();
export const reviewReset = () => { review.reset(); open = false; pick = -1; shown = ''; };
/** 玩家点出一张牌且已发给服务器时调用：听口用 ting.ts 缓存的 tingMarks，不重算 */
export function reviewSend(v: any, watch: boolean, tile: number, queued = false) {
  if (watch || queued) return;
  try { review.send(v, tile, tingMarks(v), queued); } catch { /* 复盘出错绝不能影响出牌 */ }
}

// ---------- 展开、选中的牌种（换了一份片段就收起） ----------
let open = false, pick = -1, shown = '';
const idOf = (s: Snap) => `${s.key}|${s.seq}|${s.tile}`;
function track(s: Snap | null) {
  const id = s ? idOf(s) : '';
  if (id !== shown) { shown = id; open = false; pick = s ? s.actual : -1; }
}
export function reviewToggle() { open = !open; }
export function reviewPick(kind: number) { const s = review.peek(); if (s && s.options.some((o) => o.kind === kind)) pick = kind; }
export function reviewBack() { const s = review.peek(); if (s) pick = s.actual; }

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface ReviewCtx {
  T: (id: number, cls?: string) => string;
  sortTiles: (ids: number[], deKind: number) => number[];
  svg: (k: string) => string;
}

/** 一行结果：标签、标题、听口牌图和未见数尽量同排；单听不再重复总数；back 是「回到实打」按钮（只放在换选那一行里） */
function optionRow(o: Option, label: string, cls: string, T: ReviewCtx['T'], back = ''): string {
  const name = tileName(o.kind);
  const chip = `<span class="hr-chip">${esc(label)}</span>`;
  if (!o.waits.length) {
    return `<div class="hr-row nowait ${cls}"><span class="hr-info">${chip}<b>${esc(t('hrNoWait', { tile: name }))}</b></span>${back}</div>`;
  }
  const sep = lang === 'zh' ? '，' : '; ';
  const aria = `${t('tingAfter', { tile: name })} ${o.waits.map((w) => t('hrLeft', { tile: tileName(w.kind), n: w.left })).join(sep)}`;
  const items = o.waits.map((w) => `<span class="hr-w${w.left ? '' : ' dead'}">${T(w.kind * 4)}<em>×${w.left}</em></span>`).join('');
  const one = o.waits.length === 1;
  return `<div class="hr-row ${cls}"><span class="sr">${esc(aria)}</span>`
    + `<span class="hr-info" aria-hidden="true">${chip}<b>${esc(t('tingAfter', { tile: name }))}</b>`
    + `<span class="hr-ws">${items}${one ? `<small class="hr-un">${esc(t('hrUnseen'))}</small>` : ''}</span>${one ? '' : `<small class="hr-un">${esc(t('hrTotal', { n: o.total }))}</small>`}</span>${back}</div>`;
}

/** 结算页里的这一块；不该显示（不是单人三电脑、本人、没有关键一手…）返回空串 */
export function reviewSection(v: any, watch: boolean, C: ReviewCtx): string {
  const snap = review.get(v, watch);
  track(snap);
  if (!snap) return '';
  const { T } = C;
  // 引子：实际打出的那张牌；aria-controls 只在展开（hr-body 存在）时给
  const head = `<button type="button" class="hr-tog" data-act="hrToggle" aria-expanded="${open}"${open ? ' aria-controls="hr-body"' : ''}><span class="hr-ico" aria-hidden="true">${T(snap.tile)}</span><span class="hr-ti">${esc(t('hrTitle'))}</span><i class="chev" aria-hidden="true">${C.svg('next')}</i></button>`;
  if (!open) return `<section class="hr">${head}</section>`;

  const legalKinds = new Set(snap.legal.map((id) => id >> 2));
  const cur = snap.options.find((o) => o.kind === pick) ?? snap.options.find((o) => o.kind === snap.actual)!;
  const actual = snap.options.find((o) => o.kind === snap.actual)!;
  const tileBtn = (id: number, extra = '') => {
    const k = id >> 2, name = tileName(k);
    if (!legalKinds.has(k)) return `<span class="hr-t off${extra}" title="${esc(t('hrOff'))}">${T(id)}</span>`;
    const played = id === snap.tile;
    const label = played ? t('hrPlayedAria', { tile: name }) : t('hrTileAria', { tile: name });
    return `<button type="button" class="hr-t${played ? ' played' : ''}${extra}" data-act="hrPick" data-v="${k}" aria-pressed="${k === cur.kind}" aria-label="${esc(label)}">${T(id)}${played ? `<i class="hr-mark" aria-hidden="true">${esc(t('hrPlayed'))}</i>` : ''}</button>`;
  };
  const grp = (tiles: string, label: string, cls: string) => `<div class="hr-grp ${cls}"><span class="gt">${tiles}</span><small>${esc(label)}</small></div>`;
  const melds = snap.melds.map((m) => grp(m.tiles.map((id) => T(id)).join(''), t(('g_' + m.type) as Key), 'meld')).join('');
  const flowers = snap.flowers.length ? grp(snap.flowers.map((id) => T(id)).join(''), t('g_flowers', { n: snap.flowers.length }), 'flower') : '';
  const rest = C.sortTiles(snap.hand.filter((id) => id !== snap.drawn), snap.deKind);
  const hand = `<div class="hr-hand" role="group" aria-label="${esc(t('hrHandAria'))}">${rest.map((id) => tileBtn(id)).join('')}${snap.drawn >= 0 ? tileBtn(snap.drawn, ' drawn') : ''}</div>`;
  const back = `<button type="button" class="hr-back" data-act="hrBack">${esc(t('hrBack'))}</button>`;
  const rows = optionRow(actual, t('hrPlayed'), 'actual', T) + (cur !== actual ? optionRow(cur, t('hrTry'), 'alt', T, back) : '');
  return `<section class="hr open">${head}<div class="hr-body" id="hr-body"><p class="hr-lead">${esc(t('hrLead'))}</p>`
    + `<div class="hr-set">${melds}${flowers}${hand}</div><div class="hr-cmp" aria-live="polite">${rows}</div><p class="hr-note">${esc(t('hrNote'))}</p></div></section>`;
}
