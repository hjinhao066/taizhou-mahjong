// 好友五局小赛的界面：大厅赛制分段、第 x/5 局、第 1–4 局紧凑赛况、第 5 局一页成绩单（.five-report）。
// 只拼 HTML 字符串，不碰 DOM、不发消息；点击接线在 main.ts（data-act = five / fiveBoard / fiveRaw / shareFive / copyFive）。
import type { FiveRow, FiveView } from '../engine/five';
import { seatName, t } from './i18n';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fmt = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US');
const cls = (n: number) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');

/** 桌上是不是五局赛（普通桌没有 five 字段） */
export const fiveOn = (v: any): v is { five: FiveView; stage?: string } => !!v?.five && typeof v.five === 'object';

/** 第五局成绩单正在显示：手机竖着也能直接看和分享，不弹「请转横屏」 */
export const fiveReportShown = (v: any): boolean => fiveOn(v) && v.five.done && v.stage === 'result';

/** 牌局角标的局号：进行中第 count+1 局，结算第 count 局；不超过 5、不小于 1 */
export function fiveNo(v: { five: FiveView; stage?: string }): number {
  const n = v.stage === 'result' ? v.five.count : v.five.count + 1;
  return Math.max(1, Math.min(5, n));
}
export const fiveHandLabel = (v: { five: FiveView; stage?: string }) => t('fiveHand', { n: fiveNo(v) });

/** 大厅「赛制」分段：房主在开局前能选，其他人只看当前值 */
export function fiveSeg(v: any, canEdit: boolean): string {
  const on = fiveOn(v);
  // 作废一局回大厅时赛已有局数：服务器拒绝改赛制（inSeries），分段只读并写明已打几局
  const played = on ? v.five.count : 0;
  const editable = canEdit && !played;
  const seg = ([false, true] as const).map((x) => editable
    ? `<button type="button" class="seg${on === x ? ' on' : ''}" data-act="five" data-v="${x ? 1 : 0}" aria-pressed="${on === x}">${esc(t(x ? 'five_1' : 'five_0'))}</button>`
    : on === x ? `<b>${esc(t(x ? 'five_1' : 'five_0'))}</b>` : '').join('');
  const n = played ? ` <span class="muted">${esc(t('fiveDoneN', { n: played }))}</span>` : '';
  return `<div class="pace-row"><span class="muted">${esc(t('fiveOpt'))}</span><span class="segs" role="group" aria-label="${esc(t('fiveOpt'))}">${seg}${n}</span></div>`;
}

const mineOf = (rows: FiveRow[]) => rows.find((r) => r.mine);
const rankText = (r: FiveRow, tied: boolean) => (tied ? t('fiveTied', { n: r.rank }) : t('fiveRank', { n: r.rank }));
const isTied = (rows: FiveRow[], r: FiveRow) => rows.filter((x) => x.rank === r.rank).length > 1;
const nm = (r: FiveRow) => esc(seatName(r.name));

/** 一行：名次、名字（可折行，不截断）、五局分，下面一行逐局分和胜局 */
function rowHtml(rows: FiveRow[], r: FiveRow, full: boolean): string {
  const tied = isTied(rows, r);
  const cells = full ? Array.from({ length: 5 }, (_, i) => {
    const s = r.scores[i];
    return s == null ? `<i class="sc nil" aria-label="${esc(t('fiveNoScore', { n: i + 1 }))}">–</i>` : `<i class="sc ${cls(s)}" title="${esc(t('hand', { n: i + 1 }))}">${fmt(s)}</i>`;
  }).join('') : '';
  const sub = full ? `<span class="fr-sc">${cells}<small class="fr-w">${esc(t('fiveWins', { n: r.wins }))}</small></span>` : '';
  const tag = `${r.mine ? ` <b class="youtag">${esc(t('you'))}</b>` : ''}${r.bot ? ` <i class="tag">${esc(t('fiveBot'))}</i>` : ''}`;
  return `<li class="fr-row${r.mine ? ' mine' : ''}${tied ? ' tie' : ''}" data-rank="${r.rank}"><span class="fr-rk" aria-label="${esc(rankText(r, tied))}">${r.rank}${tied ? '<sup aria-hidden="true">=</sup>' : ''}</span>
    <span class="fr-nm">${nm(r)}${tag}</span><b class="fr-tot ${cls(r.net)}">${fmt(r.net)}</b>${sub}</li>`;
}
const board = (rows: FiveRow[], full: boolean, id = '') => `<ol class="fr-rows${full ? '' : ' compact'}"${id ? ` id="${id}"` : ''}>${rows.map((r) => rowHtml(rows, r, full)).join('')}</ol>`;

/** 亮点：谁拿了最大单局、最长连庄、逆转；并列取前一个名字 + 等 N 人；没有（0）的不显示 */
export function fiveHighlights(rows: FiveRow[]): { k: 'best' | 'streak' | 'comeback'; v: number; who: string; more: number }[] {
  const pick = (k: 'best' | 'streak' | 'comeback', min: number) => {
    const m = Math.max(...rows.map((r) => r[k]));
    if (!(m >= min)) return null;
    const win = rows.filter((r) => r[k] === m);
    return { k, v: m, who: seatName(win[0].name), more: win.length - 1 };
  };
  return [pick('best', 1), pick('streak', 2), pick('comeback', 1)].filter((x): x is NonNullable<typeof x> => !!x);
}
function hlHtml(rows: FiveRow[]): string {
  const hs = fiveHighlights(rows);
  if (!hs.length) return '';
  const val = (h: { k: string; v: number }) => (h.k === 'streak' ? t('fiveStreakN', { n: h.v }) : fmt(h.v));
  return `<ul class="fr-hl">${hs.map((h) => `<li class="fr-h-${h.k}"><span>${esc(t(('fiveHl_' + h.k) as 'fiveHl_best'))}</span><b>${esc(val(h))}</b>
    <em>${esc(h.who)}${h.more > 0 ? esc(t('fiveMore', { n: h.more })) : ''}</em></li>`).join('')}</ul>`;
}

/** 第 1–4 局结算顶部的紧凑赛况：第几局、本人排名和五局分，点开看全榜 */
export function fiveStrip(five: FiveView, open: boolean, svg: (k: string) => string): string {
  const rows = five.rows ?? [];
  const n = Math.max(1, Math.min(5, five.count));
  if (!rows.length) return `<div class="five-strip"><span class="fs-tog static"><b class="fs-n">${n}/5</b><span class="fs-me">${esc(t('fiveNoRows'))}</span></span></div>`;
  const me = mineOf(rows);
  const lead = rows[0];
  const who = me ? t('fiveYouRank', { n: me.rank }) : t('fiveLead', { name: seatName(lead.name) });
  const net = (me ?? lead).net;
  return `<div class="five-strip"><button type="button" class="fs-tog" data-act="fiveBoard" aria-expanded="${open}" aria-controls="five-board" title="${esc(t('fiveBoardTip'))}">
    <b class="fs-n">${n}/5</b><span class="fs-me">${esc(who)}</span><b class="fs-net ${cls(net)}">${fmt(net)}</b><i class="chev" aria-hidden="true">${svg('next')}</i></button>${open ? board(rows, false, 'five-board') : ''}</div>`;
}

/** 第 5 局：一页成绩单。个人排名、五局分、胜局，全员榜，亮点，赛分与累计的区别，分享/复制，看原结算 */
export function fiveReport(five: FiveView, o: { svg: (k: string) => string; rawOpen: boolean; busy: boolean }): string {
  const rows = five.rows ?? [];
  const me = mineOf(rows);
  const hero = me ?? rows[0];
  // 观战没有「我」，分享模块不出战报：按钮灰掉，不点出一个失败提示
  const dis = !me || o.busy ? ' disabled' : '';
  const acts = `<span class="fr-acts"><button type="button" class="btn ghost sm fr-share" data-act="shareFive"${dis} title="${esc(t('fiveShareTip'))}" aria-label="${esc(t('fiveShareTip'))}">${o.svg('share')}${esc(t('fiveShare'))}</button>
    <button type="button" class="ib" data-act="copyFive"${dis} aria-label="${esc(t('fiveCopy'))}" title="${esc(t('fiveCopy'))}">${o.svg('copy')}</button></span>`;
  let body: string;
  if (!hero) body = `<p class="fr-empty">${esc(t('fiveNoRows'))}</p>`;
  else {
    const tied = isTied(rows, hero);
    const stamp = me ? rankText(hero, tied) : t(tied ? 'fiveChampTied' : 'fiveChamp');
    body = `<div class="fr-me${me ? '' : ' watch'}"><span class="fr-seal" aria-label="${esc(stamp)}">${esc(stamp)}</span>
      <div class="fr-big"><b class="fr-net ${cls(hero.net)}">${fmt(hero.net)}</b><span class="fr-nl">${esc(t('fiveScore'))}</span>
      <span class="fr-sub">${esc(me ? '' : seatName(hero.name) + ' · ')}${esc(t('fiveWins', { n: hero.wins }))} · ${esc(t('fiveBestOne', { v: fmt(hero.best) }))}</span></div></div>
      ${board(rows, true)}${hlHtml(rows)}${me ? '' : `<p class="fr-note fr-spectate">${esc(t(tied ? 'fiveSpectateTie' : 'fiveSpectate'))}</p>`}<p class="fr-note">${esc(t('fiveNote'))}</p>`;
  }
  const title = t(hero && !me ? 'fiveStandings' : 'fiveReport');
  return `<section class="five-report" aria-label="${esc(title)}"><div class="fr-top"><h3>${esc(title)}</h3>${acts}</div>${body}
    <button type="button" class="fr-raw" data-act="fiveRaw" aria-expanded="${o.rawOpen}"><span>${esc(t('fiveRaw'))}</span><i class="chev" aria-hidden="true">${o.svg('next')}</i></button></section>`;
}

/** 主按钮文案：第五局结算是「再赛五局」，其余照旧「下一局」 */
export const fiveNextLabel = (v: any) => (fiveOn(v) && v.five.done ? t('fiveAgain') : t('next'));

/** 五局终局有真人没点准备就断线：成绩单保留，可以等他回来，或由在线的人明确点「不等离线，重赛」 */
export const offlinePending = (v: any): boolean => !!(v?.five?.done && v.stage === 'result'
  && v.seats?.some((x: any, i: number) => x && !x.bot && !x.online && !v.ready?.[i]));

/** 底栏这一格该显示什么：normal 普通「下一局/再赛」，skip「不等离线，重赛」，wait 我已准备、还在等其他在线真人；
 *  文字和点击都只看这一个结果（按钮带 data-skip，点击时再核对），不会把一次正常点击当成「不等离线」 */
export type FiveFoot = { kind: 'normal' | 'skip' | 'wait'; names: number[] };
export function fiveFoot(v: any): FiveFoot {
  if (!offlinePending(v)) return { kind: 'normal', names: [] };
  const names = [0, 1, 2, 3].filter((i) => i !== v.me && v.seats[i] && !v.seats[i].bot && v.seats[i].online && !v.ready?.[i]);
  return v.ready?.[v.me] && names.length ? { kind: 'wait', names } : { kind: 'skip', names };
}

/** 「不等离线」按钮刚出现的前 600ms 点了不算：正好在按钮换样时落下的手，不会被当成确认 */
const SKIP_ARM_MS = 600;
let skipSince = 0;
export function fiveFootTrack(k: FiveFoot['kind'], now = Date.now()): void { if (k !== 'skip') skipSince = 0; else if (!skipSince) skipSince = now; }
export const fiveSkipArmed = (now = Date.now()): boolean => skipSince > 0 && now - skipSince >= SKIP_ARM_MS;

/** 底栏主按钮：skip 时带 data-skip="1"，文字窄屏换短句（完整句在 aria-label） */
export function fiveNextBtn(v: any, kind: FiveFoot['kind']): string {
  if (kind !== 'skip') return `<button type="button" class="btn primary" data-act="next">${esc(fiveNextLabel(v))}</button>`;
  return `<button type="button" class="btn primary skip-off" data-act="next" data-skip="1" aria-label="${esc(t('fiveSkip'))}"><span class="lg">${esc(t('fiveSkip'))}</span><span class="sm" aria-hidden="true">${esc(t('fiveSkipShort'))}</span></button>`;
}
/** 离线提示：单独一行，CSS 把它排在底栏按钮上方（底栏本身保持一行） */
export const fiveSkipHint = (): string => `<p class="five-skip-hint">${esc(t('fiveSkipHint'))}</p>`;
