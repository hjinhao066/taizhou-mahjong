// 斗地主前端（DDZ.md 4.4）：首页、大厅、牌桌、结算。原生 TS + DOM，增量更新（morph）。
// 出牌：点牌选中（往上抬），在牌上横着滑一次选一串；「提示」轮流给能出的组合；「出牌」不成牌型或压不过时提示原因。
import { homeSide } from '../homeside';
import { Conn, type Status } from '../net';
import { morphHTML } from '../morph';
import { countsOf, deckSize, isRed, rankOf, sortByCount, sortCards, suitOf, RANK_BJ, RANK_SJ } from '../../games/ddz/cards';
import { parseAll, pickCombo, playAs, type Combo } from '../../games/ddz/combo';
import { FOUR_ENABLED, rulesFor, type DdzRules } from '../../games/ddz/rules';
import { HOWTO_PAGES, howtoCard, howtoSheet } from './howto';
import { detectLang, errText, lang, seatName, setLang, t } from './i18n';
import { ddzRulesHTML } from './rules';
import { holdReload, initPwa } from '../pwa';
import { initStats } from '../stats';

declare const ASSETS: string[];

const $ = <E extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as E | null;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fmt = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US');
const clamp = (a: number, v: number, b: number) => Math.max(a, Math.min(v, b));
const root = document.documentElement;
const app = document.getElementById('app')!;

function store(k: string, v?: string): string {
  try {
    if (v !== undefined) localStorage.setItem(k, v);
    return localStorage.getItem(k) ?? '';
  } catch { return v ?? ''; }
}
function rid(n = 24) {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'[x & 63]).join('');
}
// 和麻将共用一个身份（同一个浏览器就是同一个人）和名字
const pid = store('mj-pid') || store('mj-pid', rid());
const ensureName = () => store('mj-name') || store('mj-name', (lang === 'zh' ? '玩家' : 'Player ') + (100 + Math.floor(Math.random() * 900)));

const ICON: Record<string, string> = {
  exit: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  close: '<path d="M18 6L6 18M6 6l12 12"/>',
  globe: '<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c2.6 2.7 3.9 5.9 3.9 9.5s-1.3 6.8-3.9 9.5c-2.6-2.7-3.9-5.9-3.9-9.5S9.4 5.2 12 2.5z"/>',
  prev: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  bot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9.5 13h.01M14.5 13h.01M9 16.5h6"/>',
  sort: '<path d="M3 6h13M3 12h9M3 18h5"/><path d="M18 8v12M15 17l3 3 3-3"/>',
  sortCount: '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="8" width="5" height="12" rx="1"/><rect x="17" y="13" width="4" height="7" rx="1"/>',
  counter: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 18h8"/>',
  record: '<path d="M4 19V5M4 19h16"/><path d="M8 15l4-5 3 3 5-6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  sit: '<path d="M7 21v-6h10v6"/><path d="M6 15V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12"/><path d="M11 11.5V4a1.5 1.5 0 0 1 3 0v7.5"/><path d="M14 11.5V6a1.5 1.5 0 0 1 3 0v8"/><path d="M8 13l-1.6-1.6a1.6 1.6 0 0 0-2.3 2.3L8 18c1.3 1.6 3 3 5.5 3H14a5 5 0 0 0 5-5v-5a1.5 1.5 0 0 0-3 0"/>',
  crown: '<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>',
  rule: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
};
const svg = (k: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
const ib = (icon: string, label: string, act: string, extra = '') =>
  `<button class="ib" type="button" data-act="${act}" aria-label="${esc(label)}" title="${esc(label)}" ${extra}>${svg(icon)}</button>`;

// ---------- 状态 ----------
type View = any;
const S = {
  screen: 'home' as 'home' | 'room',
  view: null as View,
  conn: null as Conn | null,
  status: 'connecting' as Status,
  watch: false,
  queued: false,
  sel: new Set<number>(),
  hintAt: 0,
  hintKey: '',
  sort: (store('ddz-sort') === 'count' ? 'count' : 'rank') as 'rank' | 'count',
  overlay: '' as '' | 'counter' | 'rename' | 'records' | 'rules' | 'howto',
  howto: 0,
  mode: (FOUR_ENABLED && store('ddz-mode') === 'four' ? 'four' : 'classic') as 'classic' | 'four',
  user: null as null | { name: string; score: number; games: number; wins: number },
  records: null as null | { items: any[] },
  toast: '',
  callout: '',
  fx: '' as '' | Fx,
  fxN: 0,
  lastEv: -1,
  lastSeq: -1,
  dismissed: '',
  turnAt: 0,
  turnLeft: 0,
};
let toastTimer = 0, calloutTimer = 0;
function toast(msg: string) {
  S.toast = msg;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { S.toast = ''; render(); }, 2600);
  render();
}
/** 特效（design/ddz/fx/，图里没有字，字用 i18n 叠上）：时长按 HANDOFF；开了减少动画只淡入淡出（CSS 里） */
type Fx = 'bomb' | 'rocket' | 'plane' | 'spring';
const FX_MS: Record<Fx, number> = { bomb: 900, rocket: 1200, plane: 1000, spring: 1500 };
let fxN = 0;
function callout(msg: string, fx?: Fx) {
  S.callout = msg;
  S.fx = fx ?? '';
  S.fxN = ++fxN;
  clearTimeout(calloutTimer);
  calloutTimer = window.setTimeout(() => { S.callout = ''; S.fx = ''; render(); }, (fx ? FX_MS[fx] : 1300) + 100);
}
let fxLoaded = false;
function preloadFx() {
  if (fxLoaded) return;
  fxLoaded = true;
  for (const k of Object.keys(FX_MS)) { const im = new Image(); im.decoding = 'async'; im.src = `ddz/fx/${k}.webp`; }
}

const V = () => S.view;
const G = () => S.view?.g;
const me = () => (S.view && S.view.me >= 0 ? S.view.me : 0);
const N = () => (S.view?.mode === 'four' ? 4 : 3);
/** 座位在屏幕上的位置：自己在下，下家在右，上家在左，四人版对家在上 */
function posOf(s: number): 'me' | 'right' | 'top' | 'left' {
  const d = (s - me() + N()) % N();
  if (d === 0) return 'me';
  if (d === 1) return 'right';
  return N() === 4 && d === 2 ? 'top' : 'left';
}
const rules = (): DdzRules => rulesFor(S.view?.mode === 'four' ? 'four' : 'classic', { bidMode: S.view?.bidMode === 'rob' ? 'rob' : 'score' });
const nameOf = (s: number) => V()?.seats?.[s]?.name ?? '';
const has = (f: string) => typeof ASSETS !== 'undefined' && ASSETS.includes(f);
function avatar(s: number): string {
  const x = V()?.seats?.[s];
  const no = 1 + ((Array.from(String(x?.name ?? s)).reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) + s) % 8);
  return has(`avatar-${no}.webp`) ? `<img class="av" src="assets/avatar-${no}.webp" alt="" draggable="false">` : `<span class="av">${esc(Array.from(String(x?.name ?? '?'))[0])}</span>`;
}

// ---------- 牌 ----------
const RL: Record<number, string> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2' };
const rankText = (r: number) => (r >= RANK_SJ ? t(r === RANK_BJ ? 'rk17' : 'rk16') : RL[r] ?? String(r));
const SUIT = ['♠︎', '♥︎', '♣︎', '♦︎'];
/** 牌面 SVG 文件名（design/ddz/HANDOFF.md）：点 3–9 T J Q K A 2，花 s h c d；大小王 bj / sj */
function faceFile(id: number): string {
  const r = rankOf(id);
  if (r >= RANK_SJ) return r === RANK_SJ ? 'sj' : 'bj';
  return '3456789TJQKA2'[r - 3] + 'shcd'[suitOf(id)];
}
function card(id: number, cls = '', ix = -1): string {
  const r = rankOf(id);
  const red = isRed(id) ? ' red' : '';
  const label = rankText(r) + (r < RANK_SJ ? ' ' + ['spades', 'hearts', 'clubs', 'diamonds'][suitOf(id)] : '');
  // 顶栏底牌只有 22×30：SVG 的角标会小到看不清，还用文字画
  if (!/\bxs\b/.test(cls)) {
    return `<div class="cd face ${cls}" data-id="${id}"${ix >= 0 ? ` data-ix="${ix}"` : ''} role="img" aria-label="${esc(label)}"><img src="ddz/cards/${faceFile(id)}.svg" alt="" draggable="false" decoding="async"></div>`;
  }
  if (r >= RANK_SJ) {
    return `<div class="cd joker${red} ${cls}" data-id="${id}"${ix >= 0 ? ` data-ix="${ix}"` : ''} role="img" aria-label="${esc(label)}"><span class="r">${esc(rankText(r))}</span><span class="big">${svg('crown')}</span></div>`;
  }
  return `<div class="cd${red} ${cls}" data-id="${id}"${ix >= 0 ? ` data-ix="${ix}"` : ''} role="img" aria-label="${esc(label)}"><span class="r">${esc(rankText(r))}</span><span class="s">${SUIT[suitOf(id)]}</span><span class="big">${SUIT[suitOf(id)]}</span></div>`;
}
/** 地主瓜皮帽 / 农民斗笠（design/ddz/icons/） */
const roleIcon = (lord: boolean) => `<img class="ico" src="ddz/icons/${lord ? 'landlord' : 'farmer'}.svg" alt="" width="22" height="22">`;
const back = (cls = '') => `<div class="cd bk ${cls}" aria-hidden="true"></div>`;
function pile(ids: number[], cls = ''): string {
  return `<div class="pile ${cls}" style="--n:${ids.length}">${sortByCount(ids).map((id) => card(id, 'sm')).join('')}</div>`;
}
function sortedHand(ids: number[]): number[] {
  return S.sort === 'count' ? sortByCount(ids) : sortCards(ids);
}

// ---------- 布局：按屏幕算牌的大小和间距 ----------
function layout() {
  const W = innerWidth, H = innerHeight;
  const portrait = H > W;
  root.dataset.orient = portrait ? 'portrait' : 'landscape';
  const g = G();
  const n = g?.hand?.length ?? 17;
  // 竖屏一排放不下（每张露不到 15px，比如 320 宽、地主 20 张）就排两排
  const oneRowStep = (W - 24 - clamp(70, H * 0.12, 104) / 1.4) / Math.max(1, n - 1);
  const rows = portrait && (n > 20 || oneRowStep < 15) ? 2 : 1;
  const per = Math.ceil(n / rows);
  const pad = 12;
  let ch = portrait ? clamp(70, H * 0.12, 104) : clamp(64, H * 0.25, 128);
  if (rows === 2) ch = clamp(62, H * 0.095, 90);
  let cw = ch / 1.4;
  const avail = W - pad * 2 - cw;
  let step = per > 1 ? Math.min(cw * 0.52, avail / (per - 1)) : 0;
  if (step < 15) { step = 15; cw = Math.max(36, (W - pad * 2 - step * (per - 1))); cw = Math.min(cw, ch / 1.4); }
  // 矮横屏四人：三家出的牌排一排，牌面用最小号（ddz.css 四人横屏）
  const pw = N() === 4 && !portrait && H <= 500 ? 30 : clamp(30, cw * 0.62, 56);
  root.style.setProperty('--cw', cw.toFixed(1) + 'px');
  root.style.setProperty('--ch', (cw * 1.4).toFixed(1) + 'px');
  root.style.setProperty('--step', step.toFixed(1) + 'px');
  root.style.setProperty('--rows', String(rows));
  root.style.setProperty('--pw', pw.toFixed(1) + 'px');
}

// ---------- 首页 ----------
function gameNav(): string {
  return `<nav class="games" aria-label="${esc(t('title'))}"><a href="/">${esc(t('mahjong'))}</a><a href="/ddz" aria-current="page">${esc(t('ddz'))}</a></nav>`;
}
const langBtn = () => `<button class="ib lang" type="button" data-act="lang" aria-label="${esc(t('langAria'))}" title="${esc(t('langAria'))}">${svg('globe')}</button>`;
function home(): string {
  const q = new URLSearchParams(location.search);
  const room = /^[1-9]\d{4}$/.test(q.get('room') ?? '') ? q.get('room')! : '';
  const who = S.user
    ? `<button type="button" class="who" data-act="records" aria-label="${esc(t('records'))}" title="${esc(t('records'))}"><b>${esc(S.user.name)}</b><span class="num ${S.user.score >= 0 ? 'pos' : 'neg'}">${fmt(S.user.score)}</span></button>`
    : `<button type="button" class="who" data-act="renameOpen" aria-label="${esc(t('rename'))}" title="${esc(t('rename'))}"><b>${esc(ensureName())}</b>${svg('edit')}</button><a class="btn ghost sm" href="/?acct=1">${esc(t('login'))}</a>`;
  const seg = `<div class="seg" role="radiogroup" aria-label="${esc(t('mode'))}">
      <button type="button" role="radio" aria-checked="${S.mode === 'classic'}" data-act="homeMode" data-v="classic">${esc(t('classic'))}</button>
      <button type="button" role="radio" aria-checked="${S.mode === 'four'}" data-act="homeMode" data-v="four">${esc(t('four'))}</button></div>`;
  const side = homeSide(lang, svg, { lang: t('langAria'), rules: t('rules') }, lang === 'zh' ? '规则' : 'Rules');
  const acts = room
    ? `<div class="go-row"><button type="button" class="btn primary go" data-act="joinCode" data-code="${room}">${esc(t('join'))} ${room}</button>${side}</div>`
    : `${FOUR_ENABLED ? seg : ''}<div class="go-row"><button type="button" class="btn primary go" data-act="quick">${esc(t('quickStart'))}</button>${side}</div>
       <form class="join" onsubmit="return false"><input id="code" inputmode="numeric" pattern="[0-9]*" maxlength="5" placeholder="${esc(t('roomCode'))}" aria-label="${esc(t('roomCode'))}"><button type="submit" class="btn ghost" data-act="join">${esc(t('join'))}</button></form>`;
  // 选游戏放标题上面（顶栏 320 宽放不下：名字、登录、规则、语言已经一排）
  return `<div class="home"><header class="bar"><span class="sp"></span>${who}${rulesBtn()}${langBtn()}</header>
    <main class="hero${room ? '' : ' has-howto'}"><div class="hh">${gameNav()}<h1 class="title">${esc(t('title'))}</h1></div><div class="acts">${acts}</div>${room ? '' : howtoCard(lang)}</main></div>`;
}
const rulesBtn = () => ib('rule', t('rules'), 'rules');
/** 规则页（DDZ.md 第 1 节）：首页、房间页、牌桌顶栏都能开，/ddz?rules=1 直接开。米黄底深棕字，深色模式也不变（老大 12-13 嫌深底规则页看不清） */
function rulesSheet(): string {
  const inRoom = S.screen === 'room' && S.view;
  // 正文按三人经典写（带房间的叫法），四人的不同单独一节；四人房间那一节放最前面
  const R = rulesFor('classic', inRoom ? { bidMode: rules().bidMode } : {});
  return `<div class="veil" data-key="rules-veil" data-act="closeOverlay"></div><div class="sheet rules" data-key="rules" role="dialog" aria-modal="true" aria-label="${esc(t('rules'))}">
    <div class="sh-top"><b>${esc(t('rules'))}</b><span class="sp"></span>${langBtn()}${ib('close', t('close'), 'closeOverlay')}</div>
    <div class="scroll rules-body" tabindex="0">${ddzRulesHTML(R, inRoom ? R.bidMode : undefined, inRoom ? S.view.mode : undefined)}</div></div>`;
}
/** 规则是从首页「规则」大按钮打开的：关掉时焦点还给它 */
let rulesFromHome = false;
/** 关弹窗；关的是规则页就把焦点还给打开它的规则键（复审 R4） */
function closeOverlay() {
  const was = S.overlay;
  S.overlay = '';
  render();
  if (was === 'rules') $<HTMLElement>(rulesFromHome ? '.home [data-act="homeRules"]' : '.bar [data-act="rules"], .tbar [data-act="rules"]')?.focus({ preventScroll: true });
  rulesFromHome = false;
}
function renameSheet(): string {
  return `<div class="veil" data-act="closeOverlay"></div><div class="sheet sm" role="dialog" aria-label="${esc(t('rename'))}">
    <div class="sh-top"><b>${esc(t('rename'))}</b>${ib('close', t('close'), 'closeOverlay')}</div>
    <form class="row" onsubmit="return false"><input id="nm" maxlength="40" value="${esc(ensureName())}" aria-label="${esc(t('rename'))}"><button class="btn primary" type="submit" data-act="renameSave">${esc(t('renameSave'))}</button></form></div>`;
}
function recordsSheet(): string {
  const u = S.user;
  const items = S.records?.items ?? [];
  const rows = items.length
    ? items.map((it) => `<tr><td class="num">${new Date(it.at).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td><td>${esc(it.wind === 0 ? t('landlord') : t('farmer'))}</td><td>${esc(it.won ? t('recWon') : t('recLost'))}</td><td class="num">×${it.points}</td><td class="num ${it.net >= 0 ? 'pos' : 'neg'}">${fmt(it.net)}</td></tr>`).join('')
    : `<tr><td colspan="5" class="muted">${esc(t('noRecords'))}</td></tr>`;
  return `<div class="veil" data-act="closeOverlay"></div><div class="sheet" role="dialog" aria-label="${esc(t('records'))}">
    <div class="sh-top"><b>${esc(u?.name ?? '')}</b><span class="muted">${u ? esc(t('stats', { games: u.games, wins: u.wins, score: fmt(u.score) })) : ''}</span>${ib('close', t('close'), 'closeOverlay')}</div>
    <div class="scroll"><table class="tbl"><tbody>${rows}</tbody></table></div></div>`;
}

// ---------- 牌桌 ----------
function plate(s: number): string {
  const v = V(), g = G();
  const x = v.seats[s];
  const pos = posOf(s);
  if (!x) return `<div class="plate empty" data-pos="${pos}"><span class="nm">${esc(t('empty'))}</span></div>`;
  const turn = g && g.phase !== 'over' && g.turn === s;
  const lord = g && g.landlord === s;
  const count = g ? g.counts[s] : 0;
  const left = turn && S.turnLeft > 0 ? Math.ceil(Math.max(0, S.turnLeft - (Date.now() - S.turnAt)) / 1000) : 0;
  // 掉线的人反正由电脑替打，只标「离线」；标签做成头像上的小牌，不占名牌宽度、不加高（四人 320 找虫第 2 轮）
  const tags = !x.online && !x.bot ? t('offline') : x.auto ? t('auto') : '';
  return `<div class="plate${turn ? ' turn' : ''}${lord ? ' lord' : ''}" data-pos="${pos}" data-seat="${s}">
    <div class="avw">${avatar(s)}${left ? `<span class="cdn num">${left}</span>` : ''}${tags ? `<span class="tag">${esc(tags)}</span>` : ''}</div>
    <div class="info"><span class="nm">${esc(seatName(x.name))}</span>${g && g.landlord >= 0 ? `<span class="role${lord ? ' lord' : ''}">${roleIcon(lord)}${esc(lord ? t('landlord') : t('farmer'))}</span>` : ''}</div>
    ${pos !== 'me' && g ? `<div class="cnt${count <= 2 && count > 0 ? ' warn' : ''}" aria-label="${esc(t('cards', { n: count }))}"><span class="bkmini"></span><b class="num">${count}</b></div>` : ''}
  </div>`;
}
/** 每家面前这一轮出的牌（或「不要」、叫分） */
function seatPlay(s: number): string {
  const g = G();
  const pos = posOf(s);
  if (!g) return '';
  if (g.phase === 'bid') {
    const said = g.bid.said[s];
    if (said === null || said === undefined) return `<div class="spot" data-pos="${pos}"></div>`;
    let txt: string;
    if (g.rules.bidMode === 'rob') txt = said ? (s === g.bid.caller ? t('saidCall') : t('saidRob')) : g.bid.caller >= 0 && s !== g.bid.caller ? t('saidNoRob') : t('saidNoBid');
    else txt = said ? t('saidBid', { n: said }) : t('saidNoBid');
    return `<div class="spot" data-pos="${pos}"><span class="say">${esc(txt)}</span></div>`;
  }
  if (g.phase === 'over' && g.result) {
    const rest = g.result.hands[s];
    const r = g.round[s];
    if (pos === 'me') return `<div class="spot" data-pos="${pos}">${r && r !== 'pass' ? pile(r.cards) : ''}</div>`;
    return `<div class="spot" data-pos="${pos}">${rest.length ? pile(rest, 'rest') : r && r !== 'pass' ? pile(r.cards) : ''}</div>`;
  }
  const r = g.round[s];
  if (r === 'pass') return `<div class="spot" data-pos="${pos}"><span class="say">${esc(t('passed'))}</span></div>`;
  if (!r) return `<div class="spot" data-pos="${pos}"></div>`;
  return `<div class="spot" data-pos="${pos}">${pile(r.cards, r.bomb ? 'bomb' : '')}</div>`;
}

function topBar(): string {
  const v = V(), g = G();
  const bottom = g ? (g.bottom ? g.bottom : new Array(v.mode === 'four' ? 8 : 3).fill(-1)) : [];
  const bot = g ? `<div class="kitty${bottom.length > 3 ? ' many' : ''}" aria-label="${esc(t('bottom'))}">${bottom.map((id: number) => (id < 0 ? back('xs') : card(id, 'xs'))).join('')}</div>` : '';
  const mult = g && g.landlord >= 0 ? `<span class="mult num" title="${esc(t('mult'))}" aria-label="${esc(t('mult'))} ${g.mult}">×${g.mult}</span>` : '';
  const playing = v.stage === 'playing' && g && g.phase !== 'over' && !S.watch;
  const mine = v.seats[v.me];
  const auto = playing && mine ? (mine.auto ? ib('hand', t('autoOff'), 'unauto', 'aria-pressed="true"') : ib('bot', t('autoOn'), 'auto')) : '';
  const watchers = v.watchers > 0 ? `<span class="watch num" title="${esc(t('watchers', { n: v.watchers }))}">${esc(S.watch ? t('watching') + ' · ' : '')}${v.watchers}</span>` : '';
  return `<header class="tbar">${ib('exit', t('leave'), 'leave')}<button type="button" class="code num" data-act="copy" title="${esc(t('copyLink'))}" aria-label="${esc(t('copyLink'))} ${esc(v.code)}"><span class="w">${esc(t('room', { code: '' }).trim())}</span> ${esc(v.code)}</button>${watchers}
    <span class="sp"></span>${bot}${mult}<span class="sp"></span>
    ${g && !S.watch ? ib('counter', t('counter'), 'counter', `aria-pressed="${S.overlay === 'counter'}"`) : ''}
    ${g && !S.watch ? ib(S.sort === 'rank' ? 'sortCount' : 'sort', S.sort === 'rank' ? t('sortCount') : t('sortRank'), 'sort') : ''}
    ${auto}${rulesBtn()}${langBtn()}</header>`;
}

function handHTML(): string {
  const g = G();
  if (!g || !g.hand) return '';
  const ids = sortedHand(g.hand);
  const rows = Number(root.style.getPropertyValue('--rows') || 1);
  const per = Math.ceil(ids.length / rows);
  const out: string[] = [];
  for (let r = 0; r < rows; r++) {
    const part = ids.slice(r * per, (r + 1) * per);
    out.push(`<div class="hrow" style="--n:${part.length}">${part.map((id, i) => card(id, S.sel.has(id) ? 'sel' : '', r * per + i)).join('')}</div>`);
  }
  return `<div class="hand" id="hand" data-rows="${rows}">${out.join('')}</div>`;
}

/** 这一手要压的牌型（上一手不是自己出的） */
function prevCombo(): Combo | null {
  const g = G();
  if (!g?.lead || g.lead.seat === me()) return null;
  const all = parseAll(g.lead.cards, rules()).filter((c) => c.type === g.lead.type);
  return pickCombo(all);
}
function selCheck(): '' | 'pickCards' | 'badCombo' | 'cantBeat' {
  if (!S.sel.size) return 'pickCards';
  const ids = [...S.sel];
  if (!playAs(ids, null, rules())) return 'badCombo';
  const prev = prevCombo();
  if (prev && !playAs(ids, prev, rules())) return 'cantBeat';
  return '';
}

function actionBar(): string {
  const g = G();
  if (!g || S.watch || g.phase === 'over' || !g.legal) return '';
  const L = g.legal;
  if (g.phase === 'bid') {
    if (g.rules.bidMode === 'rob') {
      const robbing = g.bid.caller >= 0;
      return `<div class="acts">
        <button class="btn ghost" type="button" data-act="bid" data-v="0">${esc(robbing ? t('noRob') : t('noCall'))}</button>
        <button class="btn primary" type="button" data-act="bid" data-v="1">${esc(robbing ? t('rob') : t('call'))}</button></div>`;
    }
    const top = Math.max(...L.bids);
    return `<div class="acts">${L.bids.map((b: number) => `<button class="btn ${b === top && b > 0 ? 'primary' : 'ghost'}" type="button" data-act="bid" data-v="${b}">${esc(b ? t('bidN', { n: b }) : t('noBid'))}</button>`).join('')}</div>`;
  }
  // 提示里没有能压的：主按钮是「要不起」；可万一提示漏了，自己选了牌照样给出牌键（最终以服务器判牌为准）
  const none = L.canPass && !L.hints.length;
  const bad = selCheck();
  return `<div class="acts">
    ${L.canPass ? `<button class="btn ghost" type="button" data-act="pass">${esc(none ? t('cantBeatBtn') : t('pass'))}</button>` : ''}
    ${!none ? `<button class="btn ghost" type="button" data-act="hint">${esc(t('hint'))}</button>` : ''}
    ${!none || S.sel.size ? `<button class="btn primary${bad ? ' off' : ''}" type="button" data-act="play" aria-disabled="${!!bad}">${esc(t('play'))}</button>` : ''}
  </div>`;
}

function counterPop(): string {
  const g = G();
  if (!g || S.overlay !== 'counter') return '';
  const R = rules();
  const total = new Array(18).fill(0);
  for (let id = 0; id < deckSize(R.decks); id++) total[rankOf(id)]++;
  const mine = countsOf(g.hand ?? []), out = countsOf(g.played ?? []);
  const cells = [17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3].map((r) => {
    const left = total[r] - mine[r] - out[r];
    return `<div class="cc${left === 0 ? ' zero' : ''}"><span>${esc(rankText(r))}</span><b class="num">${left}</b></div>`;
  }).join('');
  return `<div class="counter" role="dialog" aria-label="${esc(t('counter'))}">${cells}</div>`;
}

function resultSheet(): string {
  const v = V(), g = G();
  if (!g || g.phase !== 'over' || !g.result || v.stage !== 'result') return '';
  if (S.dismissed === v.code + ':' + v.handNo) return '';
  const r = g.result;
  const m = me();
  const mineWon = !S.watch && (m === g.landlord) === r.landlordWon;
  const spring = r.spring ? t('springPart') : r.antiSpring ? t('antiPart') : '';
  const bombX = r.mult / r.bidMult / (r.spring || r.antiSpring ? 2 : 1);
  const line = t(g.rules.bidMode === 'rob' ? 'multLineRob' : 'multLine', { bid: r.bidMult, bomb: Math.round(bombX), spring, mult: r.mult });
  const rows = v.seats.map((x: any, s: number) => x && `<tr class="${s === m && !S.watch ? 'me' : ''}">
      <td class="pl">${avatar(s)}<span>${esc(seatName((v.played?.[s]?.name) ?? x.name))}</span></td>
      <td><span class="role${s === g.landlord ? ' lord' : ''}">${roleIcon(s === g.landlord)}${esc(s === g.landlord ? t('landlord') : t('farmer'))}</span></td>
      <td class="num">${r.hands[s].length}</td>
      <td class="num big ${r.money[s] >= 0 ? 'pos' : 'neg'}">${fmt(r.money[s])}</td>
      <td class="num muted">${fmt(x.score)}</td></tr>`).join('');
  const ready = v.ready[m];
  const waiting = !S.watch && ready;
  return `<div class="sheet result" role="dialog" aria-label="${esc(r.landlordWon ? t('landlordWins') : t('farmersWin'))}">
    <div class="sh-top"><b class="res ${mineWon ? 'pos' : 'neg'}">${esc(S.watch ? (r.landlordWon ? t('landlordWins') : t('farmersWin')) : (mineWon ? t('youWin') : t('youLose')) + ' · ' + (r.landlordWon ? t('landlordWins') : t('farmersWin')))}</b>${ib('close', t('close'), 'dismiss')}</div>
    <p class="mline">${esc(line)}</p>
    <table class="tbl"><thead><tr><th></th><th>${esc(t('role'))}</th><th>${esc(t('left'))}</th><th>${esc(t('net'))}</th><th>${esc(t('total'))}</th></tr></thead><tbody>${rows}</tbody></table>
    ${S.watch ? '' : `<div class="sh-acts">${waiting ? `<span class="muted">${esc(t('waitOthers'))}</span>` : `<button class="btn primary" type="button" data-act="next">${esc(t('again'))}</button>`}</div>`}
  </div>`;
}

function table(): string {
  const v = V();
  const seats = Array.from({ length: N() }, (_, i) => i);
  const g = G();
  const again = v.stage === 'result' && !S.watch && S.dismissed === v.code + ':' + v.handNo && !v.ready[me()]
    ? `<div class="acts"><button class="btn primary" type="button" data-act="next">${esc(t('again'))}</button></div>` : '';
  return `<div class="table${N() === 4 ? ' four' : ''}" data-act="tableBg">${topBar()}
    ${seats.filter((s) => posOf(s) !== 'me').map((s) => plate(s)).join('')}
    ${seats.map((s) => seatPlay(s)).join('')}
    <div class="mine">${plate(me())}${actionBar() || again}</div>
    ${S.watch ? '' : handHTML()}
    ${counterPop()}
    ${g ? resultSheet() : ''}
  </div>`;
}

function lobby(): string {
  const v = V();
  const host = v.host && !S.watch;
  const seatRow = (s: number) => {
    const x = v.seats[s];
    const mine = s === v.me && !S.watch;
    const acts: string[] = [];
    if (!x) {
      if (host) acts.push(ib('plus', t('addBot'), 'addBot', `data-seat="${s}"`));
      if (!S.watch && !mine) acts.push(ib('sit', t('sitHere'), 'sit', `data-seat="${s}"`));
    } else if (x.bot) {
      if (!S.watch) acts.push(ib('sit', t('sitHere'), 'sit', `data-seat="${s}"`));
      if (host) acts.push(ib('minus', t('removeBot'), 'removeBot', `data-seat="${s}"`));
    } else if (mine && !v.seats[s]?.uid) acts.push(ib('edit', t('rename'), 'renameOpen'));
    const tag = !x ? '' : x.bot ? t('bot') : [mine ? t('you') : '', v.host && mine ? t('host') : '', !x.online ? t('offline') : ''].filter(Boolean).join(' · ');
    return `<li class="seat-row">${x ? avatar(s) : '<span class="av empty"></span>'}<span class="nm">${esc(x ? seatName(x.name) : t('empty'))}</span><span class="muted">${esc(tag)}</span><span class="sp"></span>${acts.join('')}</li>`;
  };
  const seg = (k: string, opts: [string, string][], cur: string) =>
    `<div class="seg" role="radiogroup">${opts.map(([val, label]) => `<button type="button" role="radio" aria-checked="${cur === val}" data-act="${k}" data-v="${val}" ${host ? '' : 'disabled'}>${esc(label)}</button>`).join('')}</div>`;
  return `<div class="lobby">${topBar()}
    <main class="lb">
      <ul class="seat-list" aria-label="${esc(t('seats'))}">${Array.from({ length: N() }, (_, s) => seatRow(s)).join('')}</ul>
      <div class="opts">
        ${FOUR_ENABLED || v.mode === 'four' ? `<div class="opt"><span>${esc(t('mode'))}</span>${seg('mode', [['classic', t('classic')], ['four', t('four')]], v.mode)}</div>` : ''}
        <div class="opt"><span>${esc(t('bidScore'))}</span>${seg('bidMode', [['score', t('bidScore')], ['rob', t('bidRob')]], v.bidMode)}</div>
        <div class="opt"><span>${esc(t('pace'))}</span>${seg('pace', [['slow', t('pace_slow')], ['normal', t('pace_normal')], ['fast', t('pace_fast')]], v.pace)}</div>
        <div class="go">${host ? `<button class="btn primary" type="button" data-act="start">${esc(t('start'))}</button>` : `<span class="muted">${esc(S.watch ? t('watching') : t('waitHost'))}</span>`}</div>
      </div>
    </main></div>`;
}

function render() {
  layout();
  let html: string;
  if (S.screen === 'home') {
    html = home() + (S.overlay === 'rename' ? renameSheet() : S.overlay === 'records' ? recordsSheet() : S.overlay === 'rules' ? rulesSheet() : S.overlay === 'howto' ? howtoSheet(lang, S.howto, ib('close', t('close'), 'closeOverlay'), svg) : '');
  } else if (!S.view) {
    html = `<div class="loading">${esc(S.status === 'closed' ? errText('noroom') : t('connecting'))}</div>`;
  } else {
    html = (S.view.stage === 'lobby' ? lobby() : table()) + (S.overlay === 'rename' ? renameSheet() : S.overlay === 'rules' ? rulesSheet() : '');
  }
  if (S.screen === 'room' && S.view && S.status !== 'open') html += `<div class="netbar">${esc(S.conn?.retrying ? t('reconnecting') : t('connecting'))}</div>`;
  // 规则页开着时不放大字特效（特效层在规则页上面，会盖住文字，复审 R5）
  if (S.overlay === 'rules') { /* 不画 */ }
  else if (S.callout && S.fx) html += `<div class="fx fx-${S.fx}" data-n="${S.fxN}" style="--d:${FX_MS[S.fx]}ms" aria-live="polite"><img src="ddz/fx/${S.fx}.webp" alt=""><span class="word">${esc(S.callout)}</span></div>`;
  else if (S.callout) html += `<div class="callout" aria-live="polite">${esc(S.callout)}</div>`;
  if (S.toast) html += `<div class="toast" role="status">${esc(S.toast)}</div>`;
  morphHTML(app, html);
}

// ---------- 联网 ----------
function connect(room: string, watch: boolean, game?: 'ddz' | 'ddz4') {
  S.conn?.close();
  S.watch = watch;
  S.screen = 'room';
  S.overlay = ''; // 首页的「怎么玩」、战绩之类的弹窗别带进房间
  preloadFx();
  S.view = null;
  S.sel.clear();
  S.overlay = '';
  S.lastEv = -1;
  S.conn = new Conn(room, (): Record<string, string> => (watch ? { watch: '1' } : { pid, name: ensureName(), ...(game ? { game } : {}) }), onMsg, (st) => {
    S.status = st;
    render();
  });
  render();
}
const send = (m: object) => { if (!S.conn?.send(m)) toast(t('reconnecting')); };

function onMsg(m: any) {
  if (m.t === 'state') {
    if (m.game !== 'ddz') { location.replace('/?room=' + encodeURIComponent(m.code) + (S.watch && !S.queued ? '&watch=1' : '')); return; } // 麻将房间：去麻将页面；观战链接还是观战（复审 25-2）
    const prev = S.view;
    if (S.queued && m.me >= 0) { S.queued = false; S.watch = false; }
    S.view = m;
    const g = m.g;
    if (prev?.code !== m.code) {
      const q = new URLSearchParams();
      q.set('room', m.code);
      if (S.watch && !S.queued) q.set('watch', '1');
      history.replaceState(null, '', '/ddz?' + q.toString());
    }
    // 新的一局、或者手牌变了：清掉选中的牌里已经不在手里的
    if (g?.hand) { const hs = new Set<number>(g.hand); for (const id of [...S.sel]) if (!hs.has(id)) S.sel.delete(id); } else S.sel.clear();
    if (g && (g.seq !== S.lastSeq)) { S.hintAt = 0; S.lastSeq = g.seq; }
    // 倒计时：只给在等的真人
    S.turnAt = Date.now(); S.turnLeft = g?.turnLeft ?? 0;
    // 事件：炸弹、王炸、春天、重发
    if (g?.evs) {
      for (const e of g.evs) {
        if (e.n <= S.lastEv) continue;
        if (prev && S.lastEv >= 0) {
          if (e.type === 'play' && e.bomb) callout(e.combo === 'rocket' ? (m.mode === 'four' ? t('heavenBomb') : t('rocket')) : t('bomb'), e.combo === 'rocket' ? 'rocket' : 'bomb');
          else if (e.type === 'play' && /^plane/.test(e.combo ?? '')) callout(t('plane'), 'plane');
          if (e.type === 'redeal') toast(t('redeal'));
          if (e.type === 'forced') toast(t('forced', { n: e.v ?? 3, name: seatName(m.seats[e.seat]?.name ?? '') }));
          if (e.type === 'over' && g.result?.spring) callout(t('spring'), 'spring');
          if (e.type === 'over' && g.result?.antiSpring) callout(t('antiSpring'), 'spring');
        }
        S.lastEv = Math.max(S.lastEv, e.n);
      }
    }
    if (S.lastEv < 0 && g?.evs?.length) S.lastEv = g.evs[g.evs.length - 1].n;
    render();
    return;
  }
  if (m.t === 'err') {
    if (m.code === 'noroom' || m.code === 'full') { toast(errText(m.code)); S.conn?.close(); S.conn = null; S.screen = 'home'; S.view = null; history.replaceState(null, '', '/ddz'); render(); return; }
    toast(errText(m.msg));
    return;
  }
  if (m.t === 'notice') { toast(m.key === 'handVoid' ? t('handVoid') : errText(m.key)); return; }
  if (m.t === 'queued') { S.queued = true; S.watch = true; toast(t('queued')); return; }
  if (m.t === 'seated') { const code = S.view?.code ?? S.conn?.room; S.queued = false; toast(t('seated')); if (code) connect(code, false); return; }
  if (m.t === 'joined') { toast(t('joined', { name: seatName(m.name) })); return; }
  if (m.t === 'watchers' && S.view) { S.view.watchers = m.n; render(); }
}

// ---------- 账号 ----------
async function refreshMe() {
  try {
    const r = await fetch('/api/auth/ddz', { credentials: 'same-origin' }).then((x) => x.json());
    S.user = r.stats ? { name: r.stats.name, score: r.stats.score, games: r.stats.games, wins: r.stats.wins } : null;
  } catch { S.user = null; }
}
async function loadRecords() {
  try { S.records = await fetch('/api/auth/history?game=ddz&page=1', { credentials: 'same-origin' }).then((x) => x.json()); } catch { S.records = { items: [] }; }
  render();
}

// ---------- 操作 ----------
function copyLink() {
  const url = location.origin + '/ddz?room=' + S.view.code;
  navigator.clipboard?.writeText(url).then(() => toast(t('copied')), () => toast(url));
}
const ACTS: Record<string, (el: HTMLElement) => void> = {
  lang() { setLang(lang === 'zh' ? 'en' : 'zh', true); document.title = t('title'); render(); },
  homeLang(el) { ACTS.lang(el); $<HTMLElement>('.home [data-act="homeLang"]')?.focus({ preventScroll: true }); },
  homeRules(el) { ACTS.rules(el); rulesFromHome = true; },
  homeMode(el) { S.mode = el.dataset.v === 'four' ? 'four' : 'classic'; store('ddz-mode', S.mode); render(); },
  quick() { connect('new', false, S.mode === 'four' ? 'ddz4' : 'ddz'); },
  join() { const c = ($<HTMLInputElement>('#code')?.value ?? '').trim(); if (/^[1-9]\d{4}$/.test(c)) connect(c, false); else toast(errText('noroom')); },
  joinCode(el) { connect(el.dataset.code!, false); },
  renameOpen() { S.overlay = 'rename'; render(); $<HTMLInputElement>('#nm')?.select(); },
  async renameSave() {
    const raw = $<HTMLInputElement>('#nm')?.value ?? '';
    if (S.screen === 'room' && S.view) { send({ t: 'rename', name: raw }); S.overlay = ''; store('mj-name', raw.trim().slice(0, 16) || ensureName()); render(); return; }
    try {
      const r = await fetch('/api/auth/guestname', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: raw }) }).then((x) => x.json());
      if (r.name) { store('mj-name', r.name); S.overlay = ''; render(); } else toast(errText(r.err));
    } catch { toast(t('err_other')); }
  },
  records() { S.overlay = 'records'; render(); void loadRecords(); },
  closeOverlay() { const was = S.overlay; closeOverlay(); if (was === 'howto') $('[data-act="howtoOpen"]')?.focus(); },
  rules() { S.overlay = 'rules'; render(); $('.sheet.rules .scroll')?.scrollTo(0, 0); $<HTMLElement>('.sheet.rules [data-act="closeOverlay"]')?.focus(); },
  howtoOpen() { S.howto = 0; S.overlay = 'howto'; render(); howtoFocus('next'); },
  howtoGo(el) { const v = Number(el.dataset.v) || 0; howtoTurn(v, v > S.howto ? 'next' : 'prev'); },
  leave() {
    if (!S.watch) send({ t: 'leave' });
    S.conn?.close(); S.conn = null; S.view = null; S.screen = 'home'; S.overlay = '';
    history.replaceState(null, '', '/ddz');
    render();
    void refreshMe().then(render);
  },
  copy() { copyLink(); },
  counter() { S.overlay = S.overlay === 'counter' ? '' : 'counter'; render(); },
  sort() { S.sort = S.sort === 'rank' ? 'count' : 'rank'; store('ddz-sort', S.sort); render(); },
  auto() { send({ t: 'auto' }); },
  unauto() { send({ t: 'unauto' }); },
  addBot(el) { send({ t: 'addBot', seat: Number(el.dataset.seat) }); },
  removeBot(el) { send({ t: 'removeBot', seat: Number(el.dataset.seat) }); },
  sit(el) { send({ t: 'sit', seat: Number(el.dataset.seat) }); },
  mode(el) { send({ t: 'mode', v: el.dataset.v }); },
  bidMode(el) { send({ t: 'bidMode', v: el.dataset.v }); },
  pace(el) { send({ t: 'pace', v: el.dataset.v }); },
  start() { send({ t: 'start' }); },
  next() { S.dismissed = ''; send({ t: 'next' }); },
  dismiss() { S.dismissed = S.view.code + ':' + S.view.handNo; render(); },
  bid(el) { send({ t: 'act', a: { type: 'bid', v: Number(el.dataset.v) } }); },
  pass() { S.sel.clear(); send({ t: 'act', a: { type: 'pass' } }); },
  hint() {
    const hs: number[][] = G()?.legal?.hints ?? [];
    if (!hs.length) { toast(t('noBeat')); return; }
    const h = hs[S.hintAt % hs.length];
    S.hintAt++;
    S.sel = new Set(h);
    render();
  },
  play() {
    const bad = selCheck();
    if (bad) { toast(t(bad)); shake(); return; }
    send({ t: 'act', a: { type: 'play', cards: [...S.sel] } });
    S.sel.clear();
    render();
  },
  tableBg() { if (S.sel.size) { S.sel.clear(); render(); } },
};
function shake() {
  const h = $('#hand');
  if (!h || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  h.classList.remove('shake'); void h.offsetWidth; h.classList.add('shake');
}

document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el) return;
  const act = el.dataset.act!;
  // 点牌桌空白清选择；点在按钮、牌、名牌上的不算
  if (act === 'tableBg' && (e.target as HTMLElement).closest('button, .cd, .plate, .sheet, .counter, a')) return;
  if (el instanceof HTMLButtonElement && el.disabled) return;
  e.preventDefault();
  ACTS[act]?.(el);
});
document.addEventListener('keydown', (e) => {
  const el = e.target as HTMLElement;
  if (e.key === 'Escape' && S.overlay) { ACTS.closeOverlay(el); return; }
  if (S.overlay === 'howto' && el.tagName !== 'INPUT' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); howtoTurn(S.howto + (e.key === 'ArrowRight' ? 1 : -1), e.key === 'ArrowRight' ? 'next' : 'prev'); return; }
  // 「怎么玩」弹窗里 Tab 不跑到后面的页面上
  if (S.overlay === 'howto' && e.key === 'Tab') {
    const f = [...document.querySelectorAll<HTMLElement>('.howto-sheet button:not([disabled])')];
    if (f.length && (e.shiftKey ? el === f[0] || !el.closest('.howto-sheet') : el === f[f.length - 1] || !el.closest('.howto-sheet'))) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); }
    return;
  }
  // 规则页是模态框：Tab 在框里转圈（复审 R4）
  if (e.key === 'Tab' && S.overlay === 'rules') {
    const f = [...document.querySelectorAll<HTMLElement>('.sheet.rules button, .sheet.rules a[href], .sheet.rules [tabindex="0"]')];
    if (f.length) {
      const i = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (i < 0 || i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
    }
    return;
  }
  if (e.key === 'Enter' && el.id === 'code') { e.preventDefault(); ACTS.join(el); return; }
  if (e.key === 'Enter' && el.id === 'nm') { e.preventDefault(); void ACTS.renameSave(el); return; }
  if (el.tagName === 'INPUT') return;
  if (S.overlay && S.overlay !== 'counter') return; // 规则页、改名盖在牌桌上时，回车、空格不去出牌
  if (S.screen !== 'room' || !G()?.legal || G().phase !== 'play') return;
  if (e.key === 'Enter') { e.preventDefault(); ACTS.play(el); }
  else if (e.key === ' ') { e.preventDefault(); ACTS.hint(el); }
  else if (e.key === 'Backspace' || e.key === 'p') { if (G().legal.canPass) ACTS.pass(el); }
});

// 「斗地主怎么玩」翻页：重画后把焦点放回同一侧的按钮（到头了按钮变灰就放到另一侧或「知道了」）
function howtoFocus(dir: 'next' | 'prev') {
  const go = (d: number) => $(`.howto-sheet .hw-nav[data-v="${S.howto + d}"]:not([disabled])`);
  const done = $('.howto-sheet .hw-foot .btn');
  const pick = (dir === 'next' ? [go(1), done, go(-1)] : [go(-1), go(1), done]).find(Boolean);
  pick?.focus();
}
function howtoTurn(v: number, dir: 'next' | 'prev') {
  S.howto = Math.max(0, Math.min(HOWTO_PAGES - 1, v));
  render();
  howtoFocus(dir);
}

// ---------- 选牌：点一下选/取消；按住横着滑，一次选一串 ----------
let drag: { start: number; cur: number; moved: boolean; pointer: number } | null = null;
const ixAt = (x: number, y: number): number => {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('#hand .cd');
  return el?.dataset.ix ? Number(el.dataset.ix) : -1;
};
function markDrag() {
  document.querySelectorAll<HTMLElement>('#hand .cd').forEach((c) => {
    const i = Number(c.dataset.ix);
    const on = !!drag && drag.moved && i >= Math.min(drag.start, drag.cur) && i <= Math.max(drag.start, drag.cur);
    c.classList.toggle('drag', on);
  });
}
document.addEventListener('pointerdown', (e) => {
  const c = (e.target as HTMLElement).closest<HTMLElement>('#hand .cd');
  if (!c || S.watch) return;
  drag = { start: Number(c.dataset.ix), cur: Number(c.dataset.ix), moved: false, pointer: e.pointerId };
  e.preventDefault();
});
document.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointer) return;
  const i = ixAt(e.clientX, e.clientY);
  if (i >= 0 && i !== drag.cur) { drag.cur = i; drag.moved = true; markDrag(); }
});
function endDrag(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.pointer) return;
  const ids = sortedHand(G()?.hand ?? []);
  const lo = Math.min(drag.start, drag.cur), hi = Math.max(drag.start, drag.cur);
  const range = ids.slice(lo, hi + 1);
  drag = null;
  if (!range.length) return;
  if (range.length === 1) { const id = range[0]; if (S.sel.has(id)) S.sel.delete(id); else S.sel.add(id); }
  else if (range.every((id) => S.sel.has(id))) for (const id of range) S.sel.delete(id);
  else for (const id of range) S.sel.add(id);
  markDrag();
  render();
}
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.pointer) { drag = null; markDrag(); } });

// 倒计时每秒刷一下
setInterval(() => { if (S.screen === 'room' && S.turnLeft > 0) render(); }, 1000);
let raf = 0;
addEventListener('resize', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); });
// 主屏幕应用里 html、body 是一屏高（ddz.css）。旧图标是不透明状态栏，竖屏可视区比一屏矮 62，转屏后 iOS 会把整页滚下去 62：这页本来不滚，滚了就拉回（打字时不管）
addEventListener('scroll', () => {
  if (scrollY === 0 || (navigator as any).standalone !== true) return;
  if ((document.activeElement as HTMLElement | null)?.matches('input, textarea, [contenteditable="true"]')) return;
  scrollTo(0, 0);
}, { passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) S.conn?.kick(); });
addEventListener('online', () => S.conn?.kick());

// ---------- 启动 ----------
setLang(detectLang());
document.title = t('title');
// 主屏幕应用自己更新、访问统计：和麻将页同一套（复审 25-5）
initStats({ view: () => S.view as any, watch: () => !!S.watch, loggedIn: () => !!S.user, kinds: () => ['ddz'] });
initPwa({ inGame: () => S.view?.stage === 'playing', hold: () => holdReload(S.view, { watch: S.watch, settleUntil: 0, now: Date.now() }), onNew: () => render() });
{
  const q = new URLSearchParams(location.search);
  const room = q.get('room') ?? '';
  if (/^[1-9]\d{4}$/.test(room)) connect(room, q.get('watch') === '1');
  // 深链 /ddz?rules=1：直接打开规则（可以和 room 一起带）；打开后把参数从地址栏去掉，刷新不会再弹
  if (q.get('rules') === '1') {
    S.overlay = 'rules';
    q.delete('rules');
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
  }
  if (S.screen !== 'room') { render(); void refreshMe().then(() => { if (S.screen === 'home') render(); }); }
  else render();
}
(window as any).__ddz = () => ({ view: S.view, sel: [...S.sel] });
