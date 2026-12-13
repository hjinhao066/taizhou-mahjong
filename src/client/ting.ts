// 听牌提示（老大 12-12）：听牌时手牌上方一条「听 [牌]×剩几张」；轮到自己打牌时，打了能听的牌头上一个金点，
// 选中那张就显示「打 X 听 …」。算法在 src/engine/waits.ts，和服务器的「听牌」标签同一个判胡函数。
import { kindOf } from '../engine/tiles';
import { discardWaits, leftOf, seenTiles, waitsWithLeft, type Wait } from '../engine/waits';
import { lang, t, tileName } from './i18n';

const MAX = 8; // 一条最多摆 8 种，再多写「+N」（手里得多的时候能听十几种）
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

let markKey = '', marks = new Map<number, number[]>();
let waitKey = '', waits: Wait[] = [];

function mine(v: any) {
  const g = v?.game;
  if (!g || g.phase === 'over' || v.me < 0) return null;
  const P = g.players?.[v.me];
  return P?.hand ? { g, P, hand: P.hand as number[] } : null;
}

/** 轮到自己打牌（手里 3n+2 张）：打出哪种牌后能听，key 是牌的种类。手牌和能打的牌没变就用上次的结果 */
export function tingMarks(v: any): Map<number, number[]> {
  const m = mine(v);
  if (!m || m.g.phase !== 'play' || m.g.turn !== v.me || !m.g.legal || m.hand.length % 3 !== 2) return new Map();
  const key = `${v.handNo}|${m.g.deKind}|${m.g.flowerKind}|${m.hand.join(',')}|${m.g.legal.discard.join(',')}`;
  if (key !== markKey) { markKey = key; marks = discardWaits(m.hand, m.g.legal.discard, m.g.deKind, m.g.flowerKind, m.g.whiteAs ?? -1); }
  return marks;
}

/** 手牌上的金点：打哪张都能听（手里得多时常见）就一个都不点，点满等于没说；选中牌时上方那条照样告诉听哪些 */
export function dotMarks(v: any): Map<number, number[]> {
  const marks = tingMarks(v);
  if (!marks.size) return marks;
  const kinds = new Set<number>((v.game.legal?.discard ?? []).map((id: number) => id >> 2));
  for (const k of kinds) if (!marks.has(k)) return marks;
  return new Map();
}

/** 手牌上方那一条；不用显示时返回空串 */
export function tingBar(v: any, sel: number, T: (id: number, cls?: string) => string): string {
  const m = mine(v);
  if (!m) return '';
  const { g, hand } = m;
  let list: Wait[] = [];
  let label = '';
  if (hand.length % 3 === 1) {
    const seen = seenTiles(g, v.me);
    const key = `${v.handNo}|${g.deKind}|${g.flowerKind}|${hand.join(',')}|${seen.length}|${seen.join(',')}`;
    if (key !== waitKey) { waitKey = key; waits = waitsWithLeft(hand, g.deKind, g.flowerKind, seen, g.whiteAs ?? -1); }
    list = waits;
    label = t('tingWait');
  } else if (sel >= 0 && hand.includes(sel)) {
    const ks = tingMarks(v).get(kindOf(sel));
    if (!ks) return '';
    // 打出去那张还在手里，算「看得到」，正好对：打出去就进牌河了
    const seen = new Set(seenTiles(g, v.me));
    list = ks.map((kind) => ({ kind, left: leftOf(kind, seen) }));
    label = t('tingAfter', { tile: tileName(kindOf(sel)) });
  }
  if (!list.length) return '';
  const shown = list.slice(0, MAX);
  const sep = lang === 'zh' ? '，' : '; '; // 英文用分号：「2B, 3 left; 5B, 2 left」，逗号分不清牌和张数
  const aria = `${label} ${list.map((w) => t('tingLeft', { tile: tileName(w.kind), n: String(w.left) })).join(sep)}`;
  const items = shown.map((w) => `<span class="tw-i${w.left ? '' : ' dead'}">${T(w.kind * 4)}<em>×${w.left}</em></span>`).join('');
  // 「+N」一直摆着（0 时藏起来），摆不下时 placeHint 再往里收（data-base 是一开始就没摆的种数）
  const extra = list.length - shown.length;
  const more = `<em class="tw-more" data-base="${extra}"${extra ? '' : ' style="display:none"'}>+${extra}</em>`;
  return `<div class="ting" role="status"><span class="sr">${esc(aria)}</span><b aria-hidden="true">${esc(label)}</b><span class="tw-list" aria-hidden="true">${items}${more}</span></div>`;
}
