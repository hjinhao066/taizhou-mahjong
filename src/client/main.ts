// 客户端：开始页、房间准备、牌桌、结算、规则页、观战、快捷语音和表情。
// 牌桌的 DOM 结构和 class 照设计会话的 design/mockup/table.js，样式直接用它的 table.css。
import { morphHTML } from './morph';
import { EMOTES, PHRASES } from '../engine/chat';
import { PERSONAS } from '../server/ai/catalog';
import {
  code, detectLang, emoteLabel, errText, itemText, lang, modelLabel, personaLabel, phrase, seatName, setLang, t,
  tileName, windLabel, windShort, windWord, type Item, type Key,
} from './i18n';
import { Conn, type Status } from './net';
import { legendHTML, rulesHTML } from './rules';
import * as audio from './audio';
import { tutorialPages } from './tutorial';

declare const ASSETS: string[]; // 构建时写进页面：assets/ 里实际有的可选图片

// ---------- 小工具 ----------
const $ = <E extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as E | null;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const kindOf = (id: number) => id >> 2;
const clamp = (a: number, v: number, b: number) => Math.max(a, Math.min(v, b));
const fmt = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US');
const has = (f: string) => typeof ASSETS !== 'undefined' && ASSETS.includes(f);
const root = document.documentElement;
root.dataset.dir = new URLSearchParams(location.search).get('dir') === 'b' ? 'b' : 'a'; // 设计稿的两种桌面方向，默认 a
const POS = ['bottom', 'right', 'top', 'left'] as const;
type Pos = (typeof POS)[number];

function rid(n = 24) {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[b & 63]).join('');
}
function store(k: string, v?: string): string {
  try {
    if (v !== undefined) localStorage.setItem(k, v);
    return localStorage.getItem(k) ?? '';
  } catch { return ''; }
}
const pid = store('mj-pid') || store('mj-pid', rid());

const ICON: Record<string, string> = {
  bot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9.5 13h.01M14.5 13h.01M9 16.5h6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  exit: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  chat: '<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.9-.9L3 20.5l1.5-4.6A8.4 8.4 0 0 1 3 11.5 8.5 8.5 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5z"/><path d="M8 10.5h8M8 14h5"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  mute: '<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M23 9l-6 6M17 9l6 6"/>',
  sound: '<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  close: '<path d="M18 6L6 18M6 6l12 12"/>',
  prev: '<path d="M15 18l-6-6 6-6"/>',
  next: '<path d="M9 18l6-6-6-6"/>',
  rule: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  globe: '<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c2.6 2.7 3.9 5.9 3.9 9.5s-1.3 6.8-3.9 9.5c-2.6-2.7-3.9-5.9-3.9-9.5S9.4 5.2 12 2.5z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  wall: '<rect x="3" y="9" width="7" height="11" rx="1.5"/><rect x="14" y="9" width="7" height="11" rx="1.5"/><path d="M5 6h4M15 6h4"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  musicOff: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/><path d="M3 3l18 18"/>',
  seats: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 20a6.5 6.5 0 0 0-3-5.5"/>',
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
  status: 'closed' as Status,
  watch: false,
  /** 局中进来坐不下：先观战，这局打完自动入座（老大 12-12） */
  queued: false,
  /** 改名：错误提示、等服务器确认的新名字、「我的战绩」里的改名表单开没开 */
  renErr: '', renPending: '' as string, renOpen: false,
  sel: -1,
  keepPortrait: false,
  chiOpen: false,
  dismissed: -1, // 自己回合点了「过」（不胡不杠）的 seq
  overlay: '' as '' | 'rules' | 'chat' | 'seats' | 'dice' | 'settings' | 'tut' | 'acct' | 'me' | 'rename',
  // 账号：登录了才有；游客照旧
  user: null as null | { name: string; score: number; games: number; wins: number; zimo: number; best: number },
  acctTab: 'login' as 'login' | 'register',
  acctErr: '',
  acctBusy: false,
  pwOpen: false,
  hist: null as null | { items: any[]; total: number; page: number; pages: number },
  /** 服务器最近一次发来的模型目录（打牌中的状态不带） */
  models: [] as any[],
  tut: 0, tutOff: store('mj-tut-off') === '1', tutShown: false,
  emoteAt: -1,
  muted: new Set<number>(),
  diceKey: '',
  deadlineAt: 0,
  /** 每家真人出牌/吃碰的截止时刻（本机时钟）；单人局作废时刻 */
  turnAt: [0, 0, 0, 0] as number[], voidAt: 0, swapAt: 0,
  urlLang: new URLSearchParams(location.search).get('lang') ?? '',
  evKey: '', // 本局 code:handNo
  evSeen: 0, // 已经播过动画的事件编号
  holdSettle: 0, // 胡牌横幅播完再弹结算
};
(window as any).__mj = S; // 测试读状态用
const me = () => (S.view ? (S.view.me < 0 ? 0 : S.view.me) : 0);
const posOf = (s: number): Pos => POS[(s - me() + 4) % 4];
const seatAt = (p: Pos) => (me() + POS.indexOf(p)) % 4;
const dealerNow = () => S.view?.game?.dealer ?? S.view?.dealer ?? 0;
const windOf = (s: number) => (s - dealerNow() + 4) % 4;
const nameOfSeat = (s: number) => {
  const x = S.view?.seats?.[s];
  return x ? seatName(x.name) : t('empty');
};
const nameOf = nameOfSeat;

// ---------- 皮肤和牌面材质（设计稿 v4/v5：四套桌面、三套牌，记在 localStorage） ----------
const SKINS = ['jade', 'night', 'autumn', 'purple'] as const;
const FINS = ['ivory', 'pearl', 'porcelain'] as const;
let fin: string = (FINS as readonly string[]).includes(store('mj-tiles') ?? '') ? store('mj-tiles')! : 'ivory';
root.dataset.tiles = fin;
root.dataset.skin = (SKINS as readonly string[]).includes(store('mj-skin') ?? '') ? store('mj-skin')! : 'jade';
const tileBase = (f = fin) => 'tiles/' + (f === 'ivory' ? '' : f + '/');

// ---------- 牌 ----------
function T(id: number, cls = '', label?: string): string {
  if (id < 0) return B(cls);
  const k = kindOf(id);
  const g = S.view?.game;
  const de = g && k === g.deKind && !cls.includes('nod');
  const src = `${tileBase()}${lang === 'en' ? 'en/' : ''}${code(k)}.svg`;
  return `<span class="t ${cls}" data-id="${id}"${label ? ` role="button" tabindex="0" aria-label="${esc(label)}"` : ''}><img src="${src}" alt="${esc(tileName(k))}" draggable="false">${de ? '<i class="de" aria-hidden="true"></i>' : ''}</span>`;
}
const B = (cls = '') => `<span class="t bk ${cls}" aria-hidden="true"><img src="${tileBase()}back.svg" alt="" draggable="false"></span>`;
/** 这局（打牌中按这局本身，没开局按房间设置）是不是无赖子版（RULES.md 7） */
const noWilds = () => (S.view?.game ? S.view.game.wilds === false : S.view?.wilds === false);
const sortTiles = (ids: number[], deKind: number) => ids.slice().sort((a, b) => {
  const ka = kindOf(a), kb = kindOf(b);
  const wa = ka === deKind ? -1 : ka, wb = kb === deKind ? -1 : kb;
  return wa - wb || a - b;
});

// 头像（design/assets/ASSETS.md）：单号男、双号女。电脑按性格配，真人按名字配，同桌不重复。
// 每种性格两张候选头像：第一张被占了用第二张，都被占了才往后顺延
const PERSONA_AV: Record<string, number[]> = { 稳健老手: [3, 1], 激进赌徒: [7, 4], 话痨阿姨: [2, 8], 冷面高手: [5, 6] };
function avatarNo(s: number): number {
  const seats = (S.view?.seats ?? []) as any[];
  const taken = new Set<number>();
  const got: number[] = [];
  const hash = (name: string) => (Array.from(name).reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7) % 8) + 1;
  // 先给电脑按性格配，再给真人按名字配
  for (const bots of [true, false]) {
    for (let i = 0; i < 4; i++) {
      const x = seats[i];
      if (!x || !!x.ai !== bots) continue;
      const cand = x.ai ? PERSONA_AV[x.ai.persona] ?? [1] : [hash(String(x.name))];
      let n = cand.find((c) => !taken.has(c)) ?? cand[0];
      while (taken.has(n)) n = (n % 8) + 1;
      taken.add(n);
      got[i] = n;
    }
  }
  return got[s] ?? (s % 8) + 1;
}

function avatar(s: number): string {
  const n = avatarNo(s);
  if (has(`avatar-${n}.webp`)) return `<img class="av" src="assets/avatar-${n}.webp" alt="">`;
  const x = S.view?.seats?.[s];
  const ch = x ? Array.from(seatName(x.name))[0] ?? '' : '';
  return `<span class="av av-txt" aria-hidden="true">${esc(ch)}</span>`;
}

// ---------- 布局尺寸（照设计稿 layout()） ----------
function layout() {
  const W = innerWidth, H = innerHeight;
  const portrait = H > W;
  root.dataset.orient = portrait ? 'portrait' : 'landscape';
  root.dataset.compact = H < 520 ? '1' : '0';
  root.dataset.tight = !portrait && W < 900 ? '1' : '0';
  const ui = portrait ? 1 : clamp(1, H / 520, 1.5);
  const v: Record<string, number> = {};
  const g = S.view?.game;
  const P = g?.players?.[me()];
  const handN = P ? P.handCount : 16;
  const meldN = P ? P.melds.reduce((a: number, m: any) => a + m.tiles.length, 0) : 0;
  if (!portrait) {
    v.top = clamp(44, H * 0.075, 64);
    // 一行要放下：名牌 + 白板张数 + 亮牌（缩 0.72）+ 手牌 + 摸到的牌（隔 0.45 张）；handCount 已含摸到的那张
    // 按「手里多摸一张」的最大宽度算，摸牌/打牌时牌不变大变小（之前每打一张整页跟着缩放，看着像在抖）
    const base = handN % 3 === 2 ? handN - 1 : handN;
    const units = base + 1.45 + meldN * 0.72 + 0.4;
    const fixed = 24 + 46 * ui + 52 * ui + 24;
    v.th = Math.min((W - fixed) / units, H * 0.125, 72);
    v.bottom = v.th * (4 / 3 + 0.13) + 16;
    v.side = clamp(96, W * 0.12, 210);
    const midH = H - v.top - v.bottom;
    const frame = root.dataset.dir === 'b' ? 2.6 : 0;
    // 横屏上下牌河一行 12 张、两行；左右牌河一列 6 张（app.css 的 --rn / --cn），高度只要 12.2 张牌宽
    v.tr = Math.min((midH - 14) / ((H < 520 ? 12.1 : 12.6) + frame), (W - 2 * v.side - 20) / (16.6 + frame), 56);
    v.tm = Math.min(clamp(16, v.tr * 1.05, 40), (v.top - 10) * 0.75);
    v.toprow = 0; v.actrow = 0;
  } else {
    v.top = 44;
    v.th = Math.min((W - 32) / 9.3, 60);
    v.side = clamp(40, W * 0.1, 96);
    v.toprow = 26 * 4 / 3 + 18;
    v.actrow = 84;
    v.bottom = 50 + 2 * v.th * (4 / 3 + 0.13) + v.th * 0.32 + 18;
    // 竖屏左右牌河一列 9 张、两列（app.css 的 --cn），宽度只要 12.2 张牌宽
    const midP = H - v.top - v.toprow - v.bottom;
    v.tr = Math.min((W - 2 * v.side - 14) / (12.6 + (root.dataset.dir === 'b' ? 2.6 : 0)), (midP - 14) / 15.4, 34);
    v.tm = clamp(16, v.tr * 1.05, 26);
    v.toprow = v.tm * 4 / 3 + 18;
  }
  // 照 HANDOFF 第 3 节：牌河离中控台 d = 0.45×tr，矮横屏 0.2×tr
  v.board = v.tr * 6 + 2 * (v.tr * (!portrait && H < 520 ? 0.2 : 0.45) + 3 * v.tr * 4 / 3 + 6);
  const rd = v.tr * (!portrait && H < 520 ? 0.2 : 0.45);
  const sideCols = portrait ? 2 : 3, rows = portrait ? 3 : 2;
  v.bw = v.tr * 6 + 2 * (rd + sideCols * v.tr * 4 / 3 + 6);
  v.bh = v.tr * 6 + 2 * (rd + rows * v.tr * 4 / 3 + 6);
  root.style.setProperty('--ui', ui.toFixed(3));
  for (const [k, val] of Object.entries(v)) root.style.setProperty('--' + k, val.toFixed(1) + 'px');
  root.style.setProperty('--sw', (portrait ? Math.min(30, (W - 48) / 14.5) : Math.min(30, (Math.min(W, 1040) - 80) / 19)).toFixed(1) + 'px');
}

// ---------- 开始页 ----------
function langBtn() {
  return `<button class="ib lang" type="button" data-act="lang" aria-label="${esc(t('langToggleAria'))}" title="${esc(t('langToggleAria'))}">${svg('globe')}<span>${esc(t('langToggle'))}</span></button>`;
}
/** 规则按钮：英文模式先看到牌面图例 */
const guideBtn = () => (lang === 'en' ? ib('help', t('legend') + ' & ' + t('rules'), 'rules') : ib('rule', t('rules'), 'rules'));
function home(): string {
  const q = new URLSearchParams(location.search);
  const room = /^[1-9]\d{4}$/.test(q.get('room') ?? '') ? q.get('room')! : ''; // 和加入、启动用同一条规则（dir3 11）
  const acts = room
    ? `<button type="submit" class="btn primary go" data-act="join">${esc(t('join'))} ${room}</button>`
    : `<button type="submit" class="btn primary go" data-act="quick">${esc(t('quickStart'))}</button>
       <div class="join"><input id="code" data-keep inputmode="numeric" pattern="[0-9]*" maxlength="5" placeholder="${esc(t('roomCode'))}" aria-label="${esc(t('roomCode'))}"><button type="button" class="btn jade" data-act="join">${esc(t('join'))}</button></div>`;
  // 首页 v6（设计稿）：字标包在 h1.logo-h；中文 logo.svg，英文 logo-en.svg（金色衬线 Taizhou Mahjong）
  const logo = lang === 'zh' ? (has('logo.svg') ? `<img class="logo" src="assets/logo.svg" alt="${esc(t('title'))}">` : esc(t('title')))
    : (has('logo-en.svg') ? `<img class="logo logo-en-img" src="assets/logo-en.svg" alt="${esc(t('title'))}">` : esc(t('title')));
  const who = S.user
    ? `<button type="button" class="plate acct" data-act="me" aria-label="${esc(t('myRecord') + ' · ' + S.user.name)}" title="${esc(t('myRecord'))}"><b class="nm">${esc(S.user.name)}</b><span class="sc num">${S.user.score > 0 ? '+' : ''}${S.user.score}</span></button>`
    : `<button type="button" class="plate gname" data-act="renameOpen" aria-label="${esc(t('rename') + ' · ' + ensureName())}" title="${esc(t('rename'))}"><b class="nm">${esc(ensureName())}</b>${svg('edit')}</button><button type="button" class="btn ghost acct-in" data-act="acct">${esc(t('acctEntry'))}</button>`;
  return `<div class="home"><div class="bar">${who}${ib('rule', t('rules'), 'rules')}${langBtn()}</div>
    <div class="hero"><h1 class="logo-h title">${logo}</h1>
      <form class="acts" onsubmit="return false">
        ${acts}
      </form></div></div>`;
}

// ---------- 牌桌 ----------
function plate(s: number, turnSeats: number[], withFl = true): string {
  const x = S.view.seats[s];
  const p = posOf(s);
  const isMe = s === S.view.me;
  const muted = S.muted.has(s) ? `<i class="mutebadge" title="${esc(t('mutedBadge'))}" aria-label="${esc(t('mutedBadge'))}">${svg('mute')}</i>` : '';
  const w = windOf(s);
  const inner = `${avatar(s)}<i class="seal" aria-label="${esc(windLabel(w))}">${windShort(w)}</i>${s === dealerNow() ? `<i class="dlr" title="${esc(t('dealer'))}" aria-label="${esc(t('dealer'))}">${lang === 'zh' ? '庄' : 'D'}</i>` : ''}${muted}`;
  const canThrow = !S.watch && !isMe && x;
  const av = canThrow
    ? `<button type="button" class="avw avb" data-act="emotePick" data-seat="${s}" aria-label="${esc(t('throwAt', { name: nameOf(s) }))}" title="${esc(t('throwAt', { name: nameOf(s) }))}">${inner}</button>`
    : `<span class="avw">${inner}</span>`;
  const ting = S.view.game?.tenpai?.[s] && S.view.game?.phase !== 'over' ? `<i class="tingtag" title="${esc(t('tenpaiTip'))}" aria-label="${esc(t('tenpaiTip'))}">${esc(t('tenpai'))}</i>` : '';
  const tags = ting + [x?.online === false ? t('offline') : '', x?.auto ? t('auto') : ''].filter(Boolean).map((z) => `<i class="tag">${esc(z)}</i>`).join('')
    + (!isMe && turnSeats.includes(s) && S.view.game?.phase === 'play' && !S.turnAt[s] ? '<i class="think" aria-hidden="true"><b></b><b></b><b></b></i>' : '')
    // 真人还剩几秒：全桌都看得见（老大 12-12），数字由 tick() 每半秒改
    + (S.turnAt[s] ? `<i class="tcd" data-cd="${s}" role="timer" aria-label="${esc(t('timeLeft'))}"></i>` : '');
  const nm = `${esc(nameOf(s))}${lang === 'en' ? `<span class="en"><span class="wl">${windWord(w)}</span><span class="ws" aria-hidden="true">${'ESWN'[w]}</span></span>` : ''}`;
  return `<div class="plate${turnSeats.includes(s) ? ' turn' : ''}" data-seat="${p}">${av}
    <div class="pi"><span class="nm">${isMe && !S.watch ? `<button type="button" class="nmbtn" data-act="renameOpen" aria-label="${esc(t('rename') + ' · ' + nameOf(s))}" title="${esc(t('rename'))}">${nm}</button>` : `<span>${nm}</span>`}${withFl ? flowersOf(s) : ''}${tags}</span>
    <span class="sc ${(x?.score ?? 0) >= 0 ? 'pos' : 'neg'}">${fmt(x?.score ?? 0)}</span>${pubChip(s)}</div></div>`;
}
/** 明面牌点：亮出来的碰、明杠和花算出的点数（暗杠、手里暗刻不算） */
function pubChip(s: number): string {
  const g = S.view.game;
  const n = g && g.phase !== 'over' ? g.pub?.[s] ?? 0 : 0;
  if (!n) return '';
  return `<span class="pub" title="${esc(t('pubTip'))}" aria-label="${esc(t('pubTip') + ' ' + n)}">${esc(t('pub'))}<b>${n}</b></span>`;
}
/** 亮出的花：一张花牌 + 张数 */
function flowersOf(s: number): string {
  const g = S.view.game;
  if (!g) return '';
  const n = g.players[s].flowers.length;
  const k = g.flowerKind;
  const lbl = `${tileName(k)} ×${n}`;
  return `<span class="fl${n ? '' : ' zero'}" title="${esc(lbl)}" aria-label="${esc(lbl)}">${T(k * 4, 'nod')}×${n}</span>`;
}
function meldsOf(s: number, rot = ''): string {
  const P = S.view.game.players[s];
  return P.melds.map((m: any) => `<div class="meld">${m.tiles.map((id: number) => T(id, rot)).join('')}</div>`).join('');
}
function oppTop(turn: number[]): string {
  const s = seatAt('top');
  const P = S.view.game.players[s];
  return `<div class="opp opp-top">${plate(s, turn)}
    <div class="backs">${Array.from({ length: P.handCount }, () => B()).join('')}</div>
    <div class="melds">${meldsOf(s)}</div></div>`;
}
function oppSide(p: 'left' | 'right', turn: number[]): string {
  const s = seatAt(p);
  const P = S.view.game.players[s];
  const rot = p === 'left' ? 'sd' : 'sd ccw';
  return `<aside class="opp opp-side opp-${p}">${plate(s, turn)}
    <div class="cols"><div class="backs">${Array.from({ length: P.handCount }, () => B()).join('')}</div>
    <div class="melds">${meldsOf(s, rot)}</div></div></aside>`;
}

function lastDiscard(): { seat: number; tile: number } | null {
  const g = S.view.game;
  if (g.discard) return g.discard;
  const e = g.last;
  if (e && e.type === 'discard' && e.tile !== undefined) {
    const d = g.players[e.seat].discards;
    if (d[d.length - 1] === e.tile) return { seat: e.seat, tile: e.tile };
  }
  return null;
}

function board(turn: number[]): string {
  const g = S.view.game;
  const last = lastDiscard();
  const claiming = g.phase === 'claim';
  const riv = (p: Pos, cls: string) => {
    const s = seatAt(p);
    const d: number[] = g.players[s].discards;
    return d.map((id, i) => {
      const isLast = last && last.seat === s && i === d.length - 1;
      // 每家刚打的那张都点个小光点，全桌最新的一张再加箭头
      const recent = i === d.length - 1 && !isLast ? ' recent' : '';
      return T(id, `${cls}${isLast ? ' last' : ''}${recent}${isLast && claiming ? ' claim' : ''}`);
    }).join('');
  };
  // 方位盘（设计稿 v6）：四家风字沿内圈，轮到谁谁亮、有一道弧光；中心圆章写轮到那家的风，右下金胶囊是倒计时
  const K: Record<Pos, string> = { bottom: 'pb', top: 'pt', left: 'pl', right: 'pr' };
  const ANG: Record<Pos, number> = { bottom: 180, top: 0, left: 270, right: 90 };
  const TW = (w: number) => (lang === 'en' ? 'ESWN'[w] : '東南西北'[w]);
  const winds = POS.map((p) => `<span class="dw ${K[p]}${turn.includes(seatAt(p)) ? ' on' : ''}">${TW(windOf(seatAt(p)))}</span>`).join('');
  const turnPos = POS.find((p) => seatAt(p) === g.turn) ?? 'bottom';
  const turnName = g.phase === 'play' ? windLabel(windOf(g.turn)) : '';
  return `<main class="mid"><div class="board"><img class="ring" src="assets/felt-ring.svg" alt="" aria-hidden="true">
    <div class="river r-t">${riv('top', '')}</div>
    <div class="river r-l">${riv('left', 'sd')}</div>
    <div class="river r-r">${riv('right', 'sd ccw')}</div>
    <div class="river r-b">${riv('bottom', '')}</div>
    <div class="dial"${turnName ? ` role="img" aria-label="${esc(t('turnOf', { wind: turnName }))}"` : ' aria-hidden="true"'}>
      <i class="dial-cloud"></i><i class="dial-tick"></i><i class="dial-arc" style="--a:${ANG[turnPos]}deg"></i>${winds}
      <b class="dial-seal">${TW(windOf(g.turn))}</b><span class="dial-cd" id="cd"></span>
    </div>
    </div></main>`;
}

function myHand(): { tiles: string; drawnId: number } {
  const g = S.view.game;
  const s = me();
  const P = g.players[s];
  if (S.watch || !P.hand) return { tiles: Array.from({ length: P.handCount }, () => B()).join(''), drawnId: -1 };
  const L = g.legal;
  const myTurn = g.phase === 'play' && g.turn === s && L;
  const drawn = g.drawn >= 0 && P.hand.includes(g.drawn) ? g.drawn : -1;
  const rest = sortTiles(P.hand.filter((id: number) => id !== drawn), g.deKind);
  const one = (id: number, extra = '') => {
    const ok = myTurn && L.discard.includes(id);
    return T(id, `${id === S.sel ? 'sel' : ''} ${extra} ${ok ? 'can' : ''}`, myTurn ? t('discardAria', { tile: tileName(kindOf(id)) }) : undefined);
  };
  // 没摸牌时给「摸到的那张」留个空位：整排宽度不变，名牌和手牌不会每轮左右跳
  const ph = drawn >= 0 ? '' : `<i class="hph${P.hand.length % 3 === 2 ? ' gap' : ''}" aria-hidden="true"></i>`;
  return { tiles: rest.map((id) => one(id)).join('') + (drawn >= 0 ? one(drawn, 'drawn') : ph), drawnId: drawn };
}

function meFooter(turn: number[]): string {
  const s = me();
  const { tiles } = myHand();
  const ml = S.view.game.players[s].melds.length ? `<div class="melds">${meldsOf(s)}</div>` : '';
  if (root.dataset.orient === 'portrait') return `<footer class="me"><div class="row1">${plate(s, turn)}${ml}</div><div class="hand">${tiles}</div></footer>`;
  return `<footer class="me">${plate(s, turn, false)}${flowersOf(s)}${ml}<div class="hand">${tiles}</div></footer>`;
}

function actions(): string {
  const g = S.view.game;
  if (S.watch || !g || g.phase === 'over' || S.overlay === 'dice') return '';
  // 超时进了托管：电脑替你打，一个大按钮收回来
  if (S.view.seats[S.view.me]?.auto) return `<div class="actions autobar" role="group"><span class="auto-note">${esc(t('autoNote'))}</span><div class="abw"><button type="button" class="ab primary unauto" data-act="unauto">${esc(t('unauto'))}</button></div></div>`;
  const L = g.legal;
  if (!L) return '';
  const btn = (k: Key, act: string, primary = false, extra = '', label?: string, sub = '', pick = '') =>
    `<div class="abw"><button type="button" class="ab${primary ? ' primary' : ''}${k === 'pass' ? ' pass' : ''}${lang === 'en' ? ' ab-en' : ''}" data-act="${act}" ${extra} aria-label="${esc(label ?? t(k))}" title="${esc(label ?? t(k))}">${esc(t(k))}</button>${sub ? `<span class="en">${esc(sub)}</span>` : ''}${pick}</div>`;
  // 自己回合：胡、杠（出牌直接点牌）
  if (g.phase === 'play' && g.turn === S.view.me) {
    if (S.dismissed === g.seq || (!L.hu && !L.gangs.length)) return '';
    const gangs = L.gangs.map((k: number) => btn('gang', 'gang', false, `data-kind="${k}"`, t('gangAria', { tile: tileName(k) }), L.gangs.length > 1 ? tileName(k) : '')).join('');
    return `<div class="actions" role="group">${gangs}${L.hu ? btn('hu', 'hu', true) : ''}${btn('pass', 'dismiss')}</div>`;
  }
  const C = L.claim;
  if (!C || L.responded) return '';
  const claimTile = g.discard?.tile ?? g.rob?.tile ?? -1;
  // 多种吃法：弹出每种吃法（3 张小牌，被吃的那张高亮），点哪个吃哪个；1/2/3 选，Esc 或「返回」回到吃碰过（老大 12-12）
  const chiPick = C.chi.length > 1 && S.chiOpen
    ? `<div class="chi-pick pop" role="group" aria-label="${esc(t('chi'))}">${C.chi.map((pair: number[], i: number) => {
      const set = [...pair, claimTile].sort((a, b) => kindOf(a) - kindOf(b));
      return `<button type="button" data-act="chi" data-i="${i}" data-pair="${pair.join(',')}" aria-label="${esc(t('chiAria', { tiles: set.map((x) => tileName(kindOf(x))).join(' ') }))}"><i class="kn" aria-hidden="true">${i + 1}</i>${set.map((x) => T(x, x === claimTile ? 'claim nod' : 'nod')).join('')}</button>`;
    }).join('')}<button type="button" class="chi-back" data-act="chiBack">${esc(t('chiBack'))}</button></div>` : '';
  // 提示条：谁打出（补杠）了哪张，大字一行
  const src = g.discard ?? (g.rob ? { seat: g.rob.seat, tile: g.rob.tile } : null);
  const rel = src ? (['', 'relR', 'relO', 'relL'] as const)[(src.seat - S.view.me + 4) % 4] : '';
  const note = src && rel ? `<div class="claim-note" role="status">${esc(t(g.discard ? 'claimFrom' : 'robFrom', { who: t(rel as Key), tile: tileName(kindOf(src.tile)) }))}</div>` : '';
  const parts = [
    C.chi.length ? btn('chi', 'chi', false, 'data-i="0"') : '',
    C.peng ? btn('peng', 'peng') : '',
    C.gang ? btn('gang', 'gang', false, `data-kind="${claimTile >= 0 ? kindOf(claimTile) : -1}"`) : '',
    C.hu ? btn('hu', 'hu', true) : '',
  ].join('');
  return `<div class="actions claim" role="group">${note}${parts}${btn('pass', 'pass')}${chiPick}</div>`;
}

/** 右上角两个开关：背景音乐、打牌声音（音效 + 配音），各管各的 */
function soundBtns(): string {
  const m = audio.prefs.music, s = audio.prefs.sound;
  return `<button type="button" class="ib snd${m ? ' on' : ''}" data-act="music" aria-pressed="${m}" aria-label="${esc(m ? t('musicOff') : t('musicOn'))}" title="${esc(m ? t('musicOff') : t('musicOn'))}">${svg(m ? 'music' : 'musicOff')}</button>`
    + `<button type="button" class="ib snd${s ? ' on' : ''}" data-act="sound" aria-pressed="${s}" aria-label="${esc(s ? t('soundOff') : t('soundOn'))}" title="${esc(s ? t('soundOff') : t('soundOn'))}">${svg(s ? 'sound' : 'mute')}</button>`;
}
function header(turn: number[]): string {
  const v = S.view;
  const icons = S.watch
    ? `<div class="icons">${soundBtns()}${guideBtn()}${ib('gear', t('settings'), 'settings')}${ib('exit', t('leaveWatch'), 'leave')}</div>`
    : `<div class="icons">${soundBtns()}${ib('chat', t('chat'), 'chat')}${autoBtn()}${guideBtn()}${ib('gear', t('settings'), 'settings')}${ib('exit', t('leave'), 'leave')}</div>`;
  const watchBadge = S.watch
    ? `<span class="watching" aria-label="${esc(t('watching') + ' · ' + t('watchers', { n: v.watchers }))}">${svg('eye')}${esc(t('watching'))}<b class="num">${v.watchers}</b></span>`
    : v.watchers > 0 ? `<span class="watching" title="${esc(t('watchers', { n: v.watchers }))}" aria-label="${esc(t('watchers', { n: v.watchers }))}">${svg('eye')}<b class="num">${v.watchers}</b></span>` : '';
  const g = v.game;
  const wall = g ? `<span class="wallc" title="${esc(t('wallTitle'))}" aria-label="${esc(t('wallAria', { n: g.wallLeft }))}">${svg('wall')}<b class="num">${g.wallLeft}</b></span>` : '';
  const deLbl = g ? t('wildIs', { tile: tileName(g.deKind) }) : '';
  const de = g && g.deKind >= 0 ? `<span class="dehd" title="${esc(deLbl)}" aria-label="${esc(deLbl)}">${T(g.deTile, 'nod')}<b>${lang === 'zh' ? '得<i>·</i>赖' : 'Wild'}</b></span>` : '';
  const room = `<div class="room"><b>${esc(t('hand', { n: Math.max(1, v.handNo) }))}</b><span class="vtag" title="${esc(t(v.tiles === 13 ? 'tiles_13' : 'tiles_16'))}">${esc(t('tilesTag', { n: v.tiles === 13 ? 13 : 16 }))}</span>${noWilds() ? `<span class="vtag nw">${esc(t('noWildsTag'))}</span>` : ''}${de}<span class="code">${esc(t('room', { code: v.code }))}</span>${wall}${watchBadge}</div>`;
  if (root.dataset.orient === 'portrait') return `<header class="top">${room}${icons}</header>${v.game ? oppTop(turn) : ''}`;
  return `<header class="top">${room}${v.game ? oppTop(turn) : '<div class="spacer"></div>'}${icons}</header>`;
}

function tableView(): string {
  const v = S.view;
  const g = v.game;
  if (!g) return `<div class="bg">${ORN}</div><div class="scene">${header([])}</div>`;
  const turn: number[] = g.phase === 'play' ? [g.turn] : g.waiting ?? [];
  const hint = !S.watch && g.phase === 'play' && g.turn === v.me && S.sel < 0 && v.handNo <= 1 && S.overlay === '' && S.dismissed !== -2 && store('mj-hint-off') !== '1'
    ? `<div class="hint" role="status"><span>${esc(t('yourTurn'))}</span><button type="button" class="hint-x" data-act="hideHint" aria-label="${esc(t('hintOff'))}" title="${esc(t('hintOff'))}">${svg('close')}</button></div>` : '';
  return `<div class="bg">${ORN}</div><div class="scene">${header(turn)}${oppSide('left', turn)}${oppSide('right', turn)}
    ${board(turn)}${meFooter(turn)}</div>${actions()}${hint}`;
}

/** 背景：主题场景图 + 一张圆角牌桌（设计稿 v4 的 .tbl） */
const ORN = '<i class="tbl"></i>';

// ---------- 准备（座位、电脑、口令、链接） ----------
function seatsPanel(): string {
  const v = S.view;
  const host = v.host;
  const models: any[] = v.models ?? S.models; // 打牌中服务器不发模型目录，用上一次的（dir4 P2-05）
  const anyPaid = models.some((m) => m.paid && m.ready);
  const rows = [0, 1, 2, 3].map((s) => {
    const x = v.seats[s];
    const w = windLabel((s - v.dealer + 4) % 4);
    if (!x) {
      return `<div class="seat-row empty"><span class="wd">${esc(w)}</span><span class="who muted">${esc(host && v.stage === 'lobby' ? t('emptyAuto') : host ? t('empty') : t('waitingJoin'))}</span>
        ${sitBtn(s)}${host ? `<button type="button" class="btn ghost sm" data-act="addBot" data-seat="${s}">${esc(t('addAI'))}</button>` : ''}</div>`;
    }
    const tags = [s === v.me ? t('you') : '', x.online === false ? t('offline') : ''].filter(Boolean).map((z) => `<i class="tag">${esc(z)}</i>`).join('');
    let ai = '';
    if (x.bot) {
      const cur = x.ai?.model ?? 'rule';
      const per = x.ai?.persona ?? PERSONAS[0];
      if (host) {
        const opts = models.map((m) => {
          const locked = m.paid && !v.aiUnlocked;
          const suffix = !m.ready ? ` (${t('noKeyTag')})` : locked ? ` (${t('needPassTag')})` : '';
          return `<option value="${esc(m.id)}"${m.id === cur ? ' selected' : ''}${(!m.ready || locked) && m.id !== cur ? ' disabled' : ''}>${esc(modelLabel(m.id, m.label) + suffix)}</option>`;
        }).join('');
        const popts = PERSONAS.map((p) => `<option value="${esc(p)}"${p === per ? ' selected' : ''}>${esc(personaLabel(p))}</option>`).join('');
        ai = `<label class="sel"><span class="sr">${esc(t('model'))}</span><select data-change="model" data-seat="${s}" aria-label="${esc(t('model'))}">${opts}</select></label>
          <label class="sel"><span class="sr">${esc(t('persona'))}</span><select data-change="persona" data-seat="${s}" aria-label="${esc(t('persona'))}">${popts}</select></label>
          ${v.stage === 'lobby' ? ib('close', t('removeAI'), 'removeBot', `data-seat="${s}"`) : ''}`;
      } else {
        ai = `<span class="muted">${esc(modelLabel(cur, x.ai?.label ?? cur))} · ${esc(personaLabel(per))}</span>`;
      }
    }
    const ren = s === v.me ? ib('edit', t('rename'), 'renameOpen') : '';
    return `<div class="seat-row${s === v.me ? ' mine' : ''}"><span class="wd">${esc(w)}</span>${avatar(s)}${s === v.me ? `<button type="button" class="who nmbtn" data-act="renameOpen" title="${esc(t('rename'))}">${esc(seatName(x.name))}</button>` : `<span class="who">${esc(seatName(x.name))}</span>`}${ren}${tags}${s === v.dealer ? `<i class="dlr" title="${esc(t('dealer'))}" aria-label="${esc(t('dealer'))}">${lang === 'zh' ? '庄' : 'D'}</i>` : ''}<span class="ai">${ai}</span>${sitBtn(s)}</div>`;
  }).join('');
  const unlock = host && anyPaid
    ? v.aiUnlocked
      ? `<p class="muted ok">${esc(t('unlocked'))}</p>`
      : `<form class="unlock" onsubmit="return false"><input id="pass" data-keep type="password" autocomplete="off" placeholder="${esc(t('passcodePh'))}" aria-label="${esc(t('passcode'))}"><button type="submit" class="btn ghost sm" data-act="unlock">${esc(t('unlock'))}</button></form>`
    : '';
  const links = `<div class="links"><button type="button" class="btn ghost sm" data-act="copyInvite">${svg('link')}${esc(t('invite'))}</button><button type="button" class="btn ghost sm" data-act="copyWatch">${svg('eye')}${esc(t('watchLink'))}</button></div>`;
  const inLobby = v.stage === 'lobby';
  const pace = (['slow', 'normal', 'fast'] as const).map((p) => host
    ? `<button type="button" class="seg${v.pace === p ? ' on' : ''}" data-act="pace" data-v="${p}" aria-pressed="${v.pace === p}">${esc(t(('pace_' + p) as Key))}</button>`
    : v.pace === p ? `<b>${esc(t(('pace_' + p) as Key))}</b>` : '').join('');
  const paceRow = `<div class="pace-row"><span class="muted">${esc(t('pace'))}</span><span class="segs" role="group" aria-label="${esc(t('pace'))}">${pace}</span></div>`;
  // 牌数版本：房主在局与局之间能换（RULES.md 6）
  const tilesEdit = host && v.stage !== 'playing';
  const tl = ([16, 13] as const).map((n) => tilesEdit
    ? `<button type="button" class="seg${v.tiles === n ? ' on' : ''}" data-act="tiles" data-v="${n}" aria-pressed="${v.tiles === n}">${esc(t(('tiles_' + n) as Key))}</button>`
    : v.tiles === n ? `<b>${esc(t(('tiles_' + n) as Key))}</b>` : '').join('');
  const tilesRow = `<div class="pace-row"><span class="muted">${esc(t('tilesOpt'))}</span><span class="segs" role="group" aria-label="${esc(t('tilesOpt'))}">${tl}</span></div>`;
  const wOn = v.wilds !== false;
  const wl = ([true, false] as const).map((on) => tilesEdit
    ? `<button type="button" class="seg${wOn === on ? ' on' : ''}" data-act="wilds" data-v="${on ? 1 : 0}" aria-pressed="${wOn === on}">${esc(t(on ? 'wilds_on' : 'wilds_off'))}</button>`
    : wOn === on ? `<b>${esc(t(on ? 'wilds_on' : 'wilds_off'))}</b>` : '').join('');
  const wildsRow = `<div class="pace-row"><span class="muted">${esc(t('wildsOpt'))}</span><span class="segs" role="group" aria-label="${esc(t('wildsOpt'))}">${wl}</span></div>`;
  const foot = inLobby
    ? host ? `<button type="button" class="btn primary go" data-act="start">${esc(t('start'))}</button>`
      : `<span class="muted">${esc(t('waitHost'))}</span>`
    : `<button type="button" class="btn primary" data-act="closeOverlay">${esc(t('close'))}</button>`;
  return `<div class="veil"><section class="sheet lobby" role="dialog" aria-label="${esc(t('seats'))}">
    <div class="sh-head"><h2>${esc(t('room', { code: v.code }))}</h2>${v.watchers ? `<span class="watching">${svg('eye')}<b class="num">${v.watchers}</b></span>` : ''}
      <span class="head-icons">${inLobby ? '' : ib('close', t('close'), 'closeOverlay')}${inLobby ? ib('rule', t('rules'), 'rules') + langBtn() + ib('exit', t('leave'), 'leave') : ''}</span></div>
    <div class="seat-list">${rows}</div>${tilesRow}${wildsRow}${paceRow}${unlock}${links}
    <div class="sh-foot">${foot}</div></section></div>`;
}

// ---------- 结算 ----------
function settleSheet(): string {
  const v = S.view;
  const g = v.game;
  const r = g?.result;
  if (!r) return '';
  // 这局实际打的人（结算时有人顶替电脑进来，名字、「你」、输赢仍按打这局的人算；dir3 C02）
  const myRow = S.watch ? -1 : v.playedMe ?? v.me;
  const nameOf = (s: number) => (v.played?.[s] ? seatName(v.played[s].name) : nameOfSeat(s));
  const youTag = (s: number) => (s === myRow ? ` <b class="youtag">${esc(t('you'))}</b>` : '');
  const dlrTag = (s: number) => (s === g.dealer ? ` <b class="dlrtag">${esc(t('dealer'))}</b>` : '');
  const seatLbl = (s: number) => `${windLabel(windOf(s))} · ${esc(nameOf(s))}${youTag(s)}${dlrTag(s)}`;
  const L = (k: string) => (lang === 'zh' ? k : '');
  let head: string, handHtml = '', calc = '';
  if (r.type === 'draw' || r.winner === null) {
    head = `<h2>${esc(t('draw'))}</h2><span class="who">${esc(t('drawNote', { n: g.wallTotal ?? 16 }))}</span>`;
  } else {
    const w = r.winner;
    const P = r.players[w];
    const how = t(('how_' + r.how) as Key);
    const from = r.how === 'discard' && r.from !== null ? ` · ${esc(t('dealtIn', { who: windLabel(windOf(r.from)) + ' ' + nameOf(r.from) }))}` : '';
    head = `<h2>${esc(how)}</h2><span class="who">${seatLbl(w)}${from}</span>`;
    const grp = (ids: number[], cls = '') => `<div class="grp">${ids.map((id) => T(id, cls)).join('')}</div>`;
    // 按算分用的拆法摆：亮出的组（标吃碰杠）→ 手里的顺子、刻子 → 将 → 花；得放在它顶替的位置，标「当 X」（老大 12-12）
    const lab = (tiles: string, label: string) => `<div class="grp lab"><span class="gt">${tiles}</span><small class="gl">${esc(label)}</small></div>`;
    const wildTile = (id: number, as: number) => {
      const html = T(id, id === r.winTile ? 'win' : '');
      const note = as === kindOf(id) ? t('g_self') : t('g_as', { t: tileName(as) });
      return html.replace(/<\/span>$/, `<i class="as">${esc(note)}</i></span>`);
    };
    const groups: any[] | undefined = P.groups;
    if (groups?.length) {
      const order = (k: string) => (k === 'pair' ? 1 : 0);
      const hand = groups.slice().sort((a, b) => order(a.kind) - order(b.kind)).map((x) => {
        const wildAt = new Map<number, number>((x.wild ?? []).map((w: any) => [w.idx, w.as]));
        const tiles = x.tiles.map((id: number, i: number) => (wildAt.has(i) ? wildTile(id, wildAt.get(i)!) : T(id, id === r.winTile ? 'win' : ''))).join('');
        return lab(tiles, t(x.kind === 'pair' ? 'g_pair' : x.kind === 'pung' ? 'g_pung' : 'g_chow'));
      }).join('');
      const melds = P.melds.map((m: any) => lab(m.tiles.map((id: number) => T(id)).join(''), t(('g_' + m.type) as Key))).join('');
      const fl = P.flowers?.length ? lab(P.flowers.map((id: number) => T(id, 'nod')).join(''), t('g_flowers', { n: P.flowers.length })) : '';
      handHtml = `<div class="sh-hand grouped">${melds}${hand}${fl}</div>`;
    } else {
      const handIds: number[] = (P.hand ?? []).filter((id: number) => id !== r.winTile);
      handHtml = `<div class="sh-hand">${P.melds.map((m: any) => grp(m.tiles)).join('')}${handIds.length ? grp(sortTiles(handIds, g.deKind)) : ''}${r.winTile >= 0 && P.hand?.length ? grp([r.winTile], 'win') : ''}</div>`;
    }
    const items: Item[] = P.score.items;
    const kv = (list: [string, number][]) => list.map(([k, n]) => `<span>${esc(k)}</span><span>${n}</span>`).join('');
    const huList = items.filter((i) => i.hu).map((i) => [itemText(i), i.hu!] as [string, number]);
    const fanList = items.filter((i) => i.fan).map((i) => [itemText(i), i.fan!] as [string, number]);
    const sc = P.score;
    const fx = r.how === 'manguan'
      ? `${esc(itemText(items[0]))} → <span class="cap">${esc(t('capped'))} ${sc.points}</span>`
      : `${sc.hu} × 2<sup>${sc.fan}</sup> = ${sc.raw} → <span class="cap">${sc.liezi ? esc(t('capped')) + ' ' : ''}${sc.points}</span>`;
    calc = `<div class="sh-calc"><div class="calc-cols">
      <div><h3>${esc(t('huPts'))} <b>${sc.hu}</b></h3><div class="kv">${kv(huList)}</div></div>
      <div><h3>${esc(t('fanPts'))} <b>${sc.fan}</b></h3><div class="kv">${kv(fanList)}</div></div></div>
      <div class="fx">${fx}</div></div>`;
  }
  // 付款表
  // 下一局谁准备好了：和服务器开局的判断一致（点了下一局、电脑、掉线的都不挡）；全桌和观战都看得到
  const isReady = (s: number) => { const x = v.seats[s]; return !!x && (!!v.ready?.[s] || x.bot || !x.online); };
  // 结算时这个座位换了人（顶替电脑进来的新人）：标签写新人的名字，说的是下一局谁坐这
  const who = (s: number) => (v.played?.[s]?.moved ? esc(nameOfSeat(s)) + ' ' : '');
  const readyTag = (s: number) => (v.stage !== 'result' || !v.seats[s] ? '' : isReady(s)
    ? `<b class="rdytag on">${who(s)}✓ ${esc(t('readyTag'))}</b>` : `<b class="rdytag">${who(s)}${esc(t('waitTag'))}</b>`);
  // 名字下面第二行：下一局准备了没有；房主还能请电脑离座（不加宽表格）
  const rdyLine = (s: number, x: any, swapped: boolean) => {
    const rm = v.host && v.stage === 'result' && x?.bot && !swapped ? `<button type="button" class="rmbot" data-act="removeBot" data-seat="${s}" aria-label="${esc(t('removeAI'))}" title="${esc(t('removeAI'))}">${svg('close')}</button>` : '';
    const tag = readyTag(s);
    return tag || rm ? `<span class="rdyline">${tag}${rm}</span>` : '';
  };
  const order = [0, 1, 2, 3].map((i) => ((r.winner ?? me()) + i) % 4);
  const sum = (s: number, kind: string) => r.transfers.filter((x: any) => x.kind === kind && (x.from === s || x.to === s)).reduce((a: number, x: any) => a + (x.to === s ? x.money : -x.money), 0);
  const rows = order.map((s) => {
    const P = r.players?.[s];
    const pts = P ? P.score.points : 0;
    const note = P && s !== r.winner ? P.score.items.map((i: Item) => `${itemText(i)}${i.hu ? ' ' + i.hu : ''}${i.fan ? ` · ${i.fan}${lang === 'zh' ? '番' : ' Fan'}` : ''}`).join(lang === 'zh' ? '，' : '; ') : '';
    const tw = sum(s, 'win'), mu = sum(s, 'diff');
    const x = v.seats[s];
    const swapped = !!v.played?.[s]?.moved; // 服务器按 pid 判断换没换人，改名不算（复审 2）
    const av = swapped ? `<span class="av av-txt" aria-hidden="true">${esc(Array.from(nameOf(s))[0] ?? '')}</span>` : avatar(s);
    return `<tr class="${s === myRow ? 'mine' : ''}${s === r.winner ? ' wr' : ''}"><td class="who"><div>${av}<span>${seatLbl(s)}${s === r.winner ? ` <b class="wtag">${esc(t('winnerTag'))}</b>` : ''}${rdyLine(s, x, swapped)}</span></div></td>
      <td>${pts}${P?.score.liezi ? ` <small>${esc(t('capped'))}</small>` : ''}</td>
      <td class="${tw > 0 ? 'pos' : tw < 0 ? 'neg' : ''}">${tw ? fmt(tw) : '—'}</td>
      <td class="${mu > 0 ? 'pos' : mu < 0 ? 'neg' : ''}">${mu ? fmt(mu) : '—'}</td>
      <td class="tot ${r.money[s] > 0 ? 'pos' : r.money[s] < 0 ? 'neg' : ''}">${fmt(r.money[s])}</td>
      <td class="cum">${x && !swapped ? fmt(x.score) : '—'}</td></tr>${note ? `<tr class="nr"><td colspan="6">${esc(note)}</td></tr>` : ''}`;
  }).join('');
  const transfers = r.transfers.length ? `<h3>${esc(t('payTitle'))}</h3><ul class="xfer">${r.transfers.map((x: any) => {
    const calcTxt = x.liezi ? t('payLiezi', { cap: 400 }) : t('payCalc', { base: x.base, d: x.half ? 20 : 10 });
    return `<li><span>${esc(windShort(windOf(x.from)) + ' ' + nameOf(x.from))} → ${esc(windShort(windOf(x.to)) + ' ' + nameOf(x.to))}</span><span class="muted">${esc(calcTxt)}</span><b>${x.money}</b></li>`;
  }).join('')}</ul>` : '';
  const pay = `<div class="sh-pay"><table class="pay"><thead><tr><th>${esc(t('colSeat'))}</th><th>${esc(t('colPoints'))}</th><th>${esc(t('colToWinner'))}</th><th>${esc(t('colMutual'))}</th><th>${esc(t('colTotal'))}</th><th>${esc(t('colScore'))}</th></tr></thead><tbody>${rows}</tbody></table></div>${transfers ? `<div class="sh-xfer">${transfers}</div>` : ''}`;
  const big = myRow >= 0 ? `<span class="big ${r.money[myRow] >= 0 ? 'pos' : 'neg'}">${fmt(r.money[myRow])}</span>` : '';
  const ai = aiPanel();
  const ready = v.ready?.[v.me];
  const waiting = [0, 1, 2, 3].filter((s) => v.seats[s] && !isReady(s));
  // 「座位」人人都能开：换座、选座在这里（老大 12-12）；房主另外能请电脑离座
  const foot = S.watch ? '' : `<button type="button" class="btn ghost sm" data-act="seats">${svg('seats')}${esc(t('seats'))}</button>
    ${ready ? `<span class="muted">${esc(waiting.length ? t('waitFor', { names: waiting.map(nameOf).join(lang === 'zh' ? '、' : ', ') }) : t('ready'))}</span>` : `<button type="button" class="btn primary" data-act="next">${esc(t('next'))}</button>`}`;
  void L;
  return `<div class="veil"><section class="sheet" role="dialog" aria-label="${esc(t('settleTitle'))}">
    <div class="sh-head">${head}${big}</div>${handHtml}${calc}${pay}${ai}
    <div class="sh-foot">${S.watch ? ib('exit', t('leaveWatch'), 'leave') : ib('exit', t('leave'), 'leave')}${langBtn()}${foot}</div></section></div>`;
}

function aiPanel(): string {
  const v = S.view;
  const lines: string[] = [];
  for (let s = 0; s < 4; s++) {
    const x = v.seats[s];
    if (!x?.bot) continue;
    const u = v.usage?.[s];
    const label = modelLabel(x.ai?.model ?? 'rule', x.ai?.label ?? '');
    let txt: string;
    if (!u || (x.ai?.model ?? 'rule') === 'rule') txt = t('aiFree');
    else {
      txt = [t('aiCalls', { n: u.calls }), t('aiTokens', { i: u.inTok, o: u.outTok }), t('aiCost', { c: u.cost.toFixed(4) }),
        u.calls ? t('aiMs', { ms: Math.round(u.ms / u.calls) }) : '', u.fallbacks ? t('aiFallbacks', { n: u.fallbacks }) : ''].filter(Boolean).join(' · ');
    }
    lines.push(`<li><b>${esc(windShort(windOf(s)) + ' ' + seatName(x.name))}</b> <span class="muted">${esc(label)}</span> ${esc(txt)}</li>`);
  }
  if (!lines.length || !v.seats.some((x: any) => x?.bot && (x.ai?.model ?? 'rule') !== 'rule')) return '';
  const log: any[] = v.aiLog ?? [];
  const actTxt = (a: any) => {
    if (!a) return '';
    if (a.type === 'discard') return `${t('actDiscard')} ${tileName(a.kind)}`;
    const k = (['chi', 'peng', 'gang', 'hu', 'pass'].includes(a.type) ? a.type : 'pass') as Key;
    return a.kind >= 0 && a.type === 'gang' ? `${t(k)} ${tileName(a.kind)}` : t(k);
  };
  const logHtml = log.length ? `<details class="ailog"><summary>${esc(t('aiLogTitle'))} (${log.length})</summary><ol>${log.map((e) => {
    const why = e.fallback ? `${t(('fb_' + e.why) as Key)} · ${t('fbTag')}` : lang === 'zh' ? e.why : e.whyEn || '—';
    return `<li><b>${esc(windShort(windOf(e.seat)) + ' ' + nameOf(e.seat))}</b> ${esc(actTxt(e.act))}${why ? ` — <span class="${e.fallback ? 'fb' : ''}">${esc(why)}</span>` : ''}</li>`;
  }).join('')}</ol></details>` : '';
  return `<div class="sh-ai"><h3>${esc(t('aiTitle'))}</h3><ul>${lines.join('')}</ul>${logHtml}</div>`;
}

// ---------- 掷骰开牌 ----------
const DIE = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
function diceSheet(): string {
  const g = S.view.game;
  const d = g.dice;
  const n = d.d1[0] + d.d1[1], s2 = d.d2[0] + d.d2[1];
  const dw = windLabel(windOf(g.dealer));
  const cw = windLabel(windOf(d.countSeat));
  const flowerK = g.flowerKind;
  const steps = [
    `<span class="dice">${DIE[d.d1[0] - 1]}${DIE[d.d1[1] - 1]}</span>${esc(t('diceDealer', { wind: dw, a: d.d1[0], b: d.d1[1], n }))}`,
    esc(t('diceCount', { n, wind: cw })),
    `<span class="dice">${DIE[d.d2[0] - 1]}${DIE[d.d2[1] - 1]}</span>${esc(t('diceSecond', { wind: cw, a: d.d2[0], b: d.d2[1], s: s2 }))}`,
    esc(t('diceOpen', { wind: cw, n, s: s2, t: n + s2 })),
    esc(t(S.view.tiles === 13 ? 'diceDeal13' : 'diceDeal')),
    g.deTile >= 0 ? `${esc(t('diceDe'))} ${T(g.deTile, 'nod')}` : esc(t('diceNoWilds')),
    esc(t('diceFlower', { flower: tileName(flowerK) })),
  ];
  return `<div class="veil"><section class="sheet dicebox" role="dialog" aria-label="${esc(t('diceTitle'))}">
    <div class="sh-head"><h2>${esc(t('diceTitle'))}</h2></div>
    <ol class="steps">${steps.map((x, i) => `<li style="animation-delay:${i * 0.55}s">${x}</li>`).join('')}</ol>
    <div class="sh-foot"><button type="button" class="btn primary" data-act="skipDice">${esc(t('skip'))}</button></div></section></div>`;
}

// ---------- 规则页 ----------
/** 新手教程：6 页，底下「下次不再显示」，不勾的话下次进房间还会弹 */
function tutSheet(): string {
  const row = (kinds: number[], wildAt: number[] = []) => `<span class="tut-row">${kinds.map((k, i) => {
    const src = `${tileBase()}${lang === 'en' ? 'en/' : ''}${code(k)}.svg`;
    return `<span class="t nod"><img src="${src}" alt="${esc(tileName(k))}" draggable="false">${wildAt.includes(i) ? '<i class="de" aria-hidden="true"></i>' : ''}</span>`;
  }).join('')}</span>`;
  const pages = tutorialPages(lang, row, S.view?.tiles === 13 ? 13 : 16, !noWilds());
  const i = Math.max(0, Math.min(S.tut, pages.length - 1));
  const p = pages[i];
  const last = i === pages.length - 1;
  const dots = pages.map((_, j) => `<i class="${j === i ? 'on' : ''}"></i>`).join('');
  return `<div class="veil"><section class="sheet tut" role="dialog" aria-modal="true" aria-labelledby="tut-t">
    <div class="sh-head"><h2 id="tut-t"><small>${esc(t('tutTitle'))} · ${i + 1}/${pages.length}</small>${esc(p.title)}</h2><span class="head-icons">${ib('close', t('close'), 'tutClose')}</span></div>
    <div class="tut-body">${p.body}</div>
    <div class="tut-foot"><label class="tut-off"><input type="checkbox" data-act="tutOff"${S.tutOff ? ' checked' : ''}> ${esc(t('tutOff'))}</label>
      <span class="tut-dots" aria-hidden="true">${dots}</span>
      <span class="tut-btns">${i > 0 ? `<button type="button" class="btn ghost" data-act="tutPrev">${esc(t('tutPrev'))}</button>` : `<button type="button" class="btn ghost" data-act="tutClose">${esc(t('tutSkip'))}</button>`}
      <button type="button" class="btn primary" data-act="${last ? 'tutClose' : 'tutNext'}">${esc(last ? t('tutDone') : t('tutNext'))}</button></span></div>
  </section></div>`;
}
// ---------- 账号：登录 / 注册、我的战绩 ----------
async function authApi(path: string, body?: Record<string, unknown>): Promise<any> {
  try {
    const r = await fetch('/api/auth/' + path, body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' }
      : { credentials: 'same-origin', cache: 'no-store' });
    return await r.json();
  } catch { return { err: 'net' }; }
}
const authErr = (r: any) => t(('err_' + r.err) as Key, { m: Math.max(1, Math.ceil((r.retryAfter ?? 60) / 60)) });
function acctSheet(): string {
  const reg = S.acctTab === 'register';
  const tab = (k: 'login' | 'register') => `<button type="button" class="seg${S.acctTab === k ? ' on' : ''}" data-act="acctTab" data-v="${k}" aria-pressed="${S.acctTab === k}">${esc(t(k))}</button>`;
  return `<div class="veil"><section class="sheet acct" role="dialog" aria-modal="true" aria-labelledby="acct-t">
    <div class="sh-head"><h2 id="acct-t" class="segs" role="group">${tab('login')}${tab('register')}</h2><span class="head-icons">${ib('close', t('close'), 'closeOverlay')}</span></div>
    <form class="acct-form" onsubmit="return false">
      <label><span>${esc(t('acctName'))}</span><input id="an" data-keep autocomplete="username" maxlength="16" autocapitalize="off" spellcheck="false" placeholder="${esc(t('acctNameHint'))}"></label>
      <label><span>${esc(t('acctPw'))}</span><input id="ap" data-keep type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" maxlength="64" placeholder="${reg ? esc(t('acctPwHint')) : ''}"></label>
      ${reg ? `<p class="acct-note">${esc(t('pwRemember'))}</p>` : ''}
      <p class="acct-err" role="alert">${esc(S.acctErr)}</p>
      <button type="submit" class="btn primary go" data-act="acctGo"${S.acctBusy ? ' disabled' : ''}>${esc(t(reg ? 'register' : 'login'))}</button>
    </form></section></div>`;
}
function meSheet(): string {
  const u = S.user;
  if (!u) return '';
  const h = S.hist;
  const stat = (k: Key, v: string | number) => `<div class="st"><span>${esc(t(k))}</span><b class="num">${v}</b></div>`;
  const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;
  const when = (at: number) => new Date(at).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  const rows = (h?.items ?? []).map((x) => `<tr>
    <td>${esc(when(x.at))}</td><td class="num">${esc(x.room)}</td><td class="num">${x.tiles}${x.wilds === false ? ` · ${esc(t('noWildsTag'))}` : ''}</td>
    <td>${esc(windWord(x.wind))}${x.dealer ? ` <i class="tag">${esc(t('dealer'))}</i>` : ''}</td>
    <td>${esc(t(x.won ? (x.zimo ? 'resZimo' : 'resWin') : 'resLose'))}${x.won ? ` <span class="muted num">${x.points}</span>` : ''}</td>
    <td class="num ${x.net > 0 ? 'up' : x.net < 0 ? 'down' : ''}">${signed(x.net)}</td>
    <td class="mates">${x.mates.map((m: any) => `${esc(seatName(m.name))}${m.bot ? ` <i class="tag">${esc(t('botTag'))}</i>` : ''}`).join('、')}</td></tr>`).join('');
  const table = !h ? '' : h.total === 0 ? `<p class="muted">${esc(t('histEmpty'))}</p>`
    : `<div class="hist-wrap"><table class="rt hist"><thead><tr>${(['hTime', 'hRoom', 'hTiles', 'hSeat', 'hResult', 'hNet', 'hMates'] as Key[]).map((k) => `<th>${esc(t(k))}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
      ${h.pages > 1 ? `<div class="pager">${h.page > 1 ? ib('prev', t('pagePrev'), 'histPage', `data-v="${h.page - 1}"`) : ''}<span class="muted">${esc(t('pageOf', { p: h.page, n: h.pages }))}</span>${h.page < h.pages ? ib('next', t('pageNext'), 'histPage', `data-v="${h.page + 1}"`) : ''}</div>` : ''}`;
  return `<div class="veil"><section class="sheet record" role="dialog" aria-modal="true" aria-labelledby="me-t">
    <div class="sh-head"><h2 id="me-t"><small>${esc(t('myRecord'))}</small>${esc(u.name)}</h2><span class="head-icons">${ib('exit', t('logout'), 'logout')}${ib('close', t('close'), 'closeOverlay')}</span></div>
    <div class="me-body">
      <div class="stats">${stat('totalScore', signed(u.score))}${stat('statGames', u.games)}${stat('statWins', u.wins)}${stat('statZimo', u.zimo)}${stat('statBest', u.best)}</div>
      ${table}
      <div class="pw"><button type="button" class="btn ghost pw-tog" data-act="renToggle" aria-expanded="${S.renOpen}">${esc(t('rename'))}</button>${!S.renOpen ? '' : `<form class="acct-form" onsubmit="return false">
        <label><span>${esc(t('acctName'))}</span><input id="rn2" data-keep autocomplete="username" maxlength="16" autocapitalize="off" spellcheck="false" value="${esc(u.name)}"></label>
        <p class="acct-note">${esc(t('renameAcctNote'))}</p>
        <p class="acct-err" role="alert">${esc(S.renErr)}</p>
        <button type="submit" class="btn primary" data-act="acctRename"${S.acctBusy ? ' disabled' : ''}>${esc(t('renameSave'))}</button></form>`}</div>
      <div class="pw"><button type="button" class="btn ghost pw-tog" data-act="pwToggle" aria-expanded="${S.pwOpen}">${esc(t('changePw'))}</button>${!S.pwOpen ? '' : `<form class="acct-form" onsubmit="return false">
        <label><span>${esc(t('oldPw'))}</span><input id="po" data-keep type="password" autocomplete="current-password" maxlength="64"></label>
        <label><span>${esc(t('newPw'))}</span><input id="pn" data-keep type="password" autocomplete="new-password" maxlength="64" placeholder="${esc(t('acctPwHint'))}"></label>
        <p class="acct-err" role="alert">${esc(S.acctErr)}</p>
        <button type="submit" class="btn primary" data-act="pwGo"${S.acctBusy ? ' disabled' : ''}>${esc(t('changePw'))}</button></form>`}</div>
    </div></section></div>`;
}
/** 账号换了（登录、注册、退出）就加一：换号前发出去、换号后才回来的请求一律作废（dir3 02/04） */
let acctGen = 0;
async function loadHist(page: number) {
  const gen = acctGen;
  const r = await authApi('history?page=' + page);
  if (gen !== acctGen) return;
  if (r.err) { if (r.err === 'noSession') { S.user = null; S.overlay = ''; } toast(authErr(r)); render(); return; }
  S.hist = r;
  render();
}
async function refreshMe() {
  const gen = acctGen;
  const r = await authApi('me');
  if (gen !== acctGen) return; // 这期间登录、退出过：旧响应作废（dir3 04）
  if (r.err === 'net') return; // 断网：留着上次的账号信息，不当成已退出（dir3 03）
  S.user = r.user ?? null;
  if (!S.user && S.overlay === 'me') S.overlay = '';
}

/** 游客改名：首页、房间页、牌桌上点自己的名字（老大 12-12） */
function renameSheet(): string {
  const cur = S.view && S.view.me >= 0 && !S.watch ? S.view.seats[S.view.me]?.name ?? '' : ensureName();
  return `<div class="veil"><section class="sheet rename" role="dialog" aria-modal="true" aria-labelledby="rn-t">
    <div class="sh-head"><h2 id="rn-t">${esc(t('rename'))}</h2><span class="head-icons">${ib('close', t('close'), 'closeOverlay')}</span></div>
    <form class="acct-form" onsubmit="return false">
      <label><span>${esc(t('renamePrompt'))}</span><input id="rn" data-keep maxlength="16" autocomplete="nickname" spellcheck="false" value="${esc(cur)}"></label>
      <p class="acct-err" role="alert">${esc(S.renErr)}</p>
      <button type="submit" class="btn primary go" data-act="renameGo"${S.renPending ? ' disabled' : ''}>${esc(t('renameSave'))}</button></form></section></div>`;
}
const renErrText = (code: string) => t((code === 'nameLen' && !S.user ? 'err_guestLen' : 'err_' + code) as Key, { m: 60 });

/** 自己点「托管」：打牌中、没在托管、不是观战才有（单人局不再自动托管，老大 12-12） */
function autoBtn(): string {
  const v = S.view;
  return v?.stage === 'playing' && v.game && v.game.phase !== 'over' && !S.watch && v.me >= 0 && !v.seats[v.me]?.auto ? ib('bot', t('autoOn'), 'autoOn') : '';
}
/** 选座换座按钮（局与局之间，老大 12-12）：空位「坐这里」，电脑「换到这」直接换，真人「换座」要对方同意 */
function sitBtn(s: number): string {
  const v = S.view;
  if (!v || v.stage === 'playing' || S.watch || v.me < 0 || s === v.me) return '';
  const x = v.seats[s];
  const q = v.swapReq;
  if (x && !x.bot) {
    if (q && q.from === v.me && q.to === s) return `<button type="button" class="btn ghost sm sit" disabled>${esc(t('swapWaiting'))}</button>`;
    return `<button type="button" class="btn ghost sm sit" data-act="sit" data-seat="${s}"${q ? ' disabled' : ''}>${esc(t('swapAsk'))}</button>`;
  }
  return `<button type="button" class="btn ghost sm sit" data-act="sit" data-seat="${s}">${esc(t(x ? 'sitBot' : 'sitHere'))}</button>`;
}
/** 被问换座：弹一张小卡，同意 / 拒绝，倒计时 30 秒 */
function swapAsk(): string {
  const v = S.view;
  const q = v?.swapReq;
  if (!q || q.to !== v.me || S.watch || v.stage === 'playing') return '';
  return `<div class="swapask" role="alertdialog" aria-labelledby="sw-t"><p id="sw-t">${esc(t('swapPrompt', { name: nameOfSeat(q.from) }))} <i class="tcd" data-swap="1"></i></p>
    <div class="row"><button type="button" class="btn ghost" data-act="swapNo">${esc(t('swapNo'))}</button><button type="button" class="btn primary" data-act="swapYes">${esc(t('swapYes'))}</button></div></div>`;
}
function rulesSheet(): string {
  return `<div class="veil"><section class="sheet rules" role="dialog" aria-label="${esc(t('rules'))}">
    <div class="sh-head"><h2>${esc(t('rules'))}</h2><span class="head-icons">${langBtn()}${ib('close', t('close'), 'closeOverlay')}</span></div>
    <div class="rules-body"><p><button type="button" class="btn ghost" data-act="tutOpen">${esc(t('tutOpen'))}</button></p>${lang === 'en' ? `<h2>${esc(t('legend'))}</h2>${legendHTML(!noWilds())}` : ''}${rulesHTML(S.view?.tiles === 13 ? 13 : 16, !noWilds())}</div></section></div>`;
}

// ---------- 快捷语 ----------
/** 设置：桌面四套、牌面三套、语言 */
function settingsPanel(): string {
  const skins = SKINS.map((k) => `<button type="button" class="sw${root.dataset.skin === k ? ' on' : ''}" data-act="setSkin" data-v="${k}" aria-pressed="${root.dataset.skin === k}"><i class="chip chip-${k}"></i><span>${esc(t(('skin_' + k) as Key))}</span></button>`).join('');
  const fins = FINS.map((f) => `<button type="button" class="fin${fin === f ? ' on' : ''}" data-act="setFin" data-v="${f}" aria-pressed="${fin === f}"><span class="fin-tiles fin-${f}">${['m1', 'p5', 'dr'].map((c) => `<img src="${tileBase(f)}${lang === 'en' ? 'en/' : ''}${c}.svg" alt="">`).join('')}</span><span>${esc(t(('fin_' + f) as Key))}</span></button>`).join('');
  return `<section class="pop set-panel" role="dialog" aria-label="${esc(t('settings'))}"><div class="pop-head"><b>${esc(t('settings'))}</b>${ib('close', t('close'), 'closeOverlay')}</div>
    <div class="set-body"><h3>${esc(t('setTable'))}</h3><div class="sw-row">${skins}</div>
    <h3>${esc(t('setTiles'))}</h3><div class="fin-row">${fins}</div>
    <h3>${esc(t('setLang'))}</h3><div class="set-lang">${langBtn()}</div>${autoBtn() ? `<div class="set-auto"><button type="button" class="btn ghost sm" data-act="autoOn">${svg('bot')}${esc(t('autoOn'))}</button></div>` : ''}</div></section>`;
}
function chatPanel(): string {
  return `<section class="pop chat-panel" aria-label="${esc(t('chat'))}"><div class="pop-head"><b>${esc(t('chat'))}</b>
    <span>${ib('close', t('close'), 'closeOverlay')}</span></div>
    <div class="pop-list">${PHRASES.map((_, i) => `<button type="button" data-act="say" data-i="${i}">${esc(phrase(i))}</button>`).join('')}</div></section>`;
}
function emoteImg(i: number, cls = ''): string {
  const e = EMOTES[i];
  return has(`emote-${e.id}.webp`) ? `<img class="${cls}" src="assets/emote-${e.id}.webp" alt="">` : `<span class="emo-glyph ${cls}" aria-hidden="true">${e.glyph}</span>`;
}
function emotePick(): string {
  const s = S.emoteAt;
  if (s < 0 || !S.view?.seats?.[s]) return '';
  const muted = S.muted.has(s);
  return `<section class="pop emote-pick" data-for="${s}" aria-label="${esc(t('throwAt', { name: nameOf(s) }))}"><div class="pop-head"><b>${esc(windShort(windOf(s)) + ' · ' + nameOf(s))}</b>
    <span><button type="button" class="ib${muted ? ' on' : ''}" data-act="muteSeat" data-seat="${s}" aria-pressed="${muted}" aria-label="${esc(muted ? t('unmute') : t('mute'))}" title="${esc(muted ? t('unmute') : t('mute'))}">${svg(muted ? 'mute' : 'sound')}</button>${ib('close', t('close'), 'closeOverlay')}</span></div>
    <div class="emo-grid">${EMOTES.map((_, i) => `<button type="button" data-act="emote" data-i="${i}" aria-label="${esc(emoteLabel(i))}" title="${esc(emoteLabel(i))}">${emoteImg(i)}</button>`).join('')}</div></section>`;
}
function placeEmotePick() {
  const p = $('.emote-pick') as HTMLElement | null;
  if (!p) return;
  const s = Number(p.dataset.for);
  const av = $(`.plate[data-seat="${posOf(s)}"] .av`);
  if (!av) return;
  const r = av.getBoundingClientRect();
  const pw = p.offsetWidth, ph = p.offsetHeight;
  const pos = posOf(s);
  const L = pos === 'right' ? r.left - pw - 10 : pos === 'left' ? r.right + 10 : r.left + r.width / 2 - pw / 2;
  const T2 = pos === 'top' ? r.bottom + 10 : r.top + r.height / 2 - 30;
  p.style.left = clamp(6, L, innerWidth - pw - 6) + 'px';
  p.style.top = clamp(6, T2, innerHeight - ph - 6) + 'px';
}

const center = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; };
const avOf = (s: number) => $(`.plate[data-seat="${posOf(s)}"] .av`);

function bubble(s: number, text: string) {
  const av = avOf(s);
  if (!av) return;
  const { x, y, r } = center(av);
  const p = posOf(s);
  document.querySelectorAll(`.bubble[data-seat="${s}"]`).forEach((b) => b.remove());
  const b = document.createElement('div');
  b.className = 'bubble tail-' + ({ top: 't', left: 'l', right: 'r', bottom: 'b' } as const)[p];
  b.dataset.seat = String(s);
  b.setAttribute('role', 'status');
  b.innerHTML = `<i>${esc(nameOf(s))}</i>${esc(text)}`;
  document.body.appendChild(b);
  const bw = b.offsetWidth, bh = b.offsetHeight, gap = 10;
  let L: number, T2: number;
  if (p === 'top') { L = x - 22; T2 = r.bottom + gap; } else if (p === 'left') { L = r.right + gap; T2 = y - bh / 2; } else if (p === 'right') { L = r.left - gap - bw; T2 = y - bh / 2; } else { L = r.left - 6; T2 = r.top - gap - bh; }
  b.style.left = clamp(6, L, innerWidth - bw - 6) + 'px';
  b.style.top = clamp(6, T2, innerHeight - bh - 6) + 'px';
  setTimeout(() => b.classList.add('out'), 3200);
  setTimeout(() => b.remove(), 3800);
}

function throwEmote(from: number, to: number, i: number) {
  const fa = avOf(from), ta = avOf(to);
  const e = EMOTES[i];
  if (!fa || !ta || !e) return;
  const a = center(fa), b = center(ta);
  const wrap = document.createElement('div');
  wrap.innerHTML = emoteImg(i, 'fly');
  const el = wrap.firstElementChild as HTMLElement;
  document.body.appendChild(el);
  const dx = b.x - a.x, dy = b.y - a.y, lift = Math.min(160, Math.hypot(dx, dy) * 0.35);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frames = reduce ? [{ transform: `translate(${b.x}px, ${b.y}px) translate(-50%,-50%)` }]
    : Array.from({ length: 11 }, (_, k) => {
      const q = k / 10;
      return { transform: `translate(${a.x + dx * q}px, ${a.y + dy * q - lift * 4 * q * (1 - q)}px) translate(-50%,-50%) rotate(${q * 540}deg) scale(${0.7 + 0.3 * q})` };
    });
  el.animate(frames, { duration: reduce ? 1 : 700, easing: 'cubic-bezier(.3,.1,.6,1)', fill: 'forwards' }).onfinish = () => {
    const hit = (e as any).hit;
    if (hit && el instanceof HTMLImageElement && has(`emote-${hit}.webp`)) el.src = `assets/emote-${hit}.webp`;
    el.animate([{ transform: `translate(${b.x}px, ${b.y}px) translate(-50%,-50%) scale(1.5)` }, { transform: `translate(${b.x}px, ${b.y}px) translate(-50%,-50%) scale(1.15)` }], { duration: 220, fill: 'forwards' });
    setTimeout(() => { el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' }).onfinish = () => el.remove(); }, 1000);
  };
}

// ---------- 吃碰杠胡：牌桌中间大字横幅、亮牌弹一下、出牌飞进牌河 ----------
const CALL: Record<string, true> = { chi: true, peng: true, gang: true, agang: true, bgang: true };
let lastDiscKind = -1;
const pend: { fly?: number; pop?: number; grab?: { html: string; r: DOMRect } } = {};
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** 收到新状态：找出这局里还没播过的事件（服务器给最近 6 个，带编号） */
function noteEvents(m: any) {
  const g = m.game;
  const key = m.code + ':' + m.handNo;
  const evs: any[] = g.evs ?? [];
  const top = evs.length ? evs[evs.length - 1].n ?? 0 : 0;
  // 吃碰时念的那张牌：先按最新一张打出的牌对齐（换局、中途进来、后台回来补跳事件时都不念错）
  const lastD = [...evs].reverse().find((e) => e.type === 'discard' && e.tile >= 0);
  if (S.evKey !== key) { S.evKey = key; S.evSeen = top; lastDiscKind = lastD ? kindOf(lastD.tile) : -1; return; } // 中途进来的不补播
  const fresh = evs.filter((e) => (e.n ?? 0) > S.evSeen);
  S.evSeen = Math.max(S.evSeen, top);
  if (fresh.length > 4) { lastDiscKind = lastD ? kindOf(lastD.tile) : lastDiscKind; return; } // 切到后台很久回来，不一口气补播
  for (const e of fresh) {
    if (e.type === 'discard') {
      pend.fly = e.seat;
      audio.clack(e.seat === m.me ? 1 : 0.8);
      // 每张打出去的牌都念出来：「三万」
      if (e.tile >= 0) {
        const k = kindOf(e.tile);
        lastDiscKind = k;
        audio.say(lang, voiceOf(e.seat), 't-' + code(k), tileName(k), femaleSeat(e.seat));
      }
    }
    else if (CALL[e.type]) {
      pend.pop = e.seat;
      // 吃、碰、明杠拿走的是牌河里刚打的那张：记下它现在的位置，重画后让它飞进亮牌里（不然像是凭空没了）
      if ((e.type === 'chi' || e.type === 'peng' || e.type === 'gang') && !fresh.some((x) => x.type === 'discard')) {
        const last = $('.river .t.last');
        if (last) pend.grab = { html: last.outerHTML, r: last.getBoundingClientRect() };
      }
      callout(e.type, e.seat, g);
    }
    else if (e.type === 'hu') {
      callout(g.result?.how === 'zimo' ? 'zimo' : 'hu', e.seat, g);
      S.holdSettle = Date.now() + 2300;
      setTimeout(render, 2350);
    } else if (e.type === 'liuju') {
      callout('liuju', -1, g);
      S.holdSettle = Date.now() + 1500;
      setTimeout(render, 1550);
    }
  }
}
function diceFlash(g: any) {
  const d = g.dice;
  if (!d) return;
  document.querySelectorAll('.callout').forEach((x) => x.remove());
  const el = document.createElement('div');
  el.className = 'callout k-dice';
  el.setAttribute('role', 'status');
  el.innerHTML = `<div class="co-dice" aria-hidden="true">${[...d.d1, ...d.d2].map((n: number) => `<i>${DIE[n - 1]}</i>`).join('')}</div>`
    + `<div class="co-who">${esc(t('diceFlash', { wind: windLabel(windOf(g.dealer)), name: nameOf(g.dealer) }))}</div>`;
  document.body.appendChild(el);
  const b = $('.board');
  const c = b ? center(b) : { x: innerWidth / 2, y: innerHeight / 2 };
  el.style.left = c.x + 'px';
  el.style.top = c.y + 'px';
  setTimeout(() => el.classList.add('out'), 1500);
  setTimeout(() => el.remove(), 1850);
  for (let i = 0; i < 4; i++) setTimeout(() => audio.clack(0.45), i * 70);
}
function callout(type: string, seat: number, g: any) {
  document.querySelectorAll('.callout').forEach((x) => x.remove());
  const word = t(('bn_' + type) as Key);
  const who = seat >= 0 ? `${windLabel(windOf(seat))} · ${nameOf(seat)}` : '';
  let tiles = '';
  if (seat >= 0 && CALL[type]) {
    const ml = g.players[seat].melds;
    const m = ml[ml.length - 1];
    if (m) tiles = m.tiles.map((id: number) => T(id, 'nod')).join('');
  } else if ((type === 'hu' || type === 'zimo') && g.result?.winTile >= 0) tiles = T(g.result.winTile, 'nod');
  const big = type === 'hu' || type === 'zimo';
  const el = document.createElement('div');
  el.className = `callout k-${type}${big ? ' big' : ''}${seat >= 0 && seat === S.view.me && !S.watch ? ' mine' : ''}`;
  el.setAttribute('role', 'status');
  el.innerHTML = `<div class="co-ring" aria-hidden="true"></div><div class="co-word${lang === 'en' ? ' en' : ''}">${esc(word)}</div>`
    + (who ? `<div class="co-who">${esc(who)}</div>` : '') + (tiles ? `<div class="co-tiles">${tiles}</div>` : '');
  document.body.appendChild(el);
  const b = $('.board');
  const c = b ? center(b) : { x: innerWidth / 2, y: innerHeight / 2 };
  el.style.left = c.x + 'px';
  el.style.top = c.y + 'px';
  setTimeout(() => el.classList.add('out'), big ? 1950 : 1250);
  setTimeout(() => el.remove(), big ? 2300 : 1600);
  if (big) audio.gong();
  if (seat >= 0 && CALL_KEY[type]) {
    // 吃碰明杠连着念被拿走的那张：「碰！三万」
    const parts = [{ key: CALL_KEY[type], text: word }];
    if ((type === 'chi' || type === 'peng' || type === 'gang') && lastDiscKind >= 0) parts.push({ key: 't-' + code(lastDiscKind), text: tileName(lastDiscKind) });
    audio.sayMany(lang, voiceOf(seat), parts, femaleSeat(seat));
  }
}
(window as any).__mjCallout = (type: string, seat: number) => callout(type, seat, S.view.game); // 测试用
/** 整页重画以后再播：新出的牌从出牌人头像飞进牌河，新亮的牌弹一下 */
/** 出牌提示放在手牌上方，选中抬起的牌也不挡 */
function placeHint() {
  const h = $('.hint'), hand = $('.hand');
  if (!h || !hand) return;
  const r = hand.getBoundingClientRect();
  const th = (hand.querySelector('.t') as HTMLElement | null)?.getBoundingClientRect().height ?? 40;
  h.style.bottom = Math.max(8, innerHeight - r.top + th * 0.3 + 10) + 'px';
}
function playPending() {
  const fly = pend.fly, pop = pend.pop, grab = pend.grab;
  pend.fly = pend.pop = pend.grab = undefined;
  if (reduceMotion()) return;
  if (grab && pop !== undefined) {
    const box = pop === me() ? $('.me .melds') : $(`.opp-${posOf(pop)} .melds`);
    const meld = box?.lastElementChild as HTMLElement | null;
    if (meld) {
      const tmp = document.createElement('div');
      tmp.innerHTML = grab.html;
      const gh = tmp.firstElementChild as HTMLElement;
      gh.classList.remove('last', 'recent', 'claim');
      gh.classList.add('grab');
      gh.style.cssText = `position:fixed;left:${grab.r.left}px;top:${grab.r.top}px;width:${grab.r.width}px;height:${grab.r.height}px;margin:0;z-index:55;pointer-events:none`;
      document.body.appendChild(gh);
      const a = center(gh), b = center(meld);
      gh.animate([
        { transform: 'none', opacity: 1 },
        { transform: `translate(${(b.x - a.x) * 0.5}px, ${(b.y - a.y) * 0.5 - 30}px) scale(1.25)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${b.x - a.x}px, ${b.y - a.y}px) scale(.85)`, opacity: 0.2 },
      ], { duration: 560, easing: 'cubic-bezier(.3,.7,.3,1)' }).onfinish = () => gh.remove();
    }
  }
  if (fly !== undefined) {
    const tileEl = $('.river .t.last');
    const mine = fly === me() && myFly && performance.now() - myFly.at < 3000 ? myFly : null;
    myFly = null;
    if (tileEl && mine) {
      // 自己打的：从手里那张的位置、原大小飞进牌河，落下时轻轻一弹
      const b = center(tileEl), w = tileEl.getBoundingClientRect().width || 1;
      tileEl.animate([
        { transform: `translate(${mine.x - b.x}px, ${mine.y - b.y}px) scale(${(mine.w / w).toFixed(2)})`, opacity: 1 },
        { transform: 'translate(0, 0) scale(1.12)', opacity: 1, offset: 0.75 },
        { transform: 'none', opacity: 1 },
      ], { duration: 340, easing: 'cubic-bezier(.25,.8,.3,1)' });
    }
    const from = mine ? null : avOf(fly);
    if (tileEl && from) {
      const a = center(from), b = center(tileEl);
      tileEl.animate([
        { transform: `translate(${a.x - b.x}px, ${a.y - b.y}px) scale(1.7)`, opacity: 0.3 },
        { transform: 'translate(0, 0) scale(1.18)', opacity: 1, offset: 0.7 },
        { transform: 'none', opacity: 1 },
      ], { duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }
  if (pop !== undefined) {
    const box = pop === me() ? $('.me .melds') : $(`.opp-${posOf(pop)} .melds`);
    const m = box?.lastElementChild as HTMLElement | null;
    m?.animate([{ transform: 'scale(1.45)', filter: 'brightness(1.5) drop-shadow(0 0 10px rgba(255,214,110,.9))' }, { transform: 'none', filter: 'none' }], { duration: 650, delay: grab ? 420 : 0, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
}

// 配音：付费 TTS 预录的真人声（audio.ts），每个座位按头像男女固定一个声音
const VOICE_OF: Record<number, string> = { 1: 'm2', 3: 'm1', 5: 'm1', 7: 'm2', 2: 'f1', 8: 'f1', 4: 'f2', 6: 'f2' };
const voiceOf = (seat: number) => VOICE_OF[avatarNo(seat)] ?? 'm1';
const femaleSeat = (seat: number) => avatarNo(seat) % 2 === 0;
function playVoice(i: number, seat: number) { audio.say(lang, voiceOf(seat), 'p' + i, phrase(i), femaleSeat(seat)); }
const CALL_KEY: Record<string, string> = { chi: 'chi', peng: 'peng', gang: 'gang', agang: 'gang', bgang: 'gang', hu: 'hu', zimo: 'zimo' };
(window as any).__mjPreload = () => preloadVoices(); // 测试用：再拉一遍配音
let prefetchTimer = 0;
function preloadVoices() {
  const seats = S.view?.seats ?? [];
  const vs = [...new Set([0, 1, 2, 3].filter((i) => seats[i]).map(voiceOf))];
  // 吃碰杠胡五个先拉（几十个小文件）；34 张牌名空闲时每次拉一小批，不在开局一下子发上百个请求（dir4 P2-08）
  audio.preload(lang, vs, ['chi', 'peng', 'gang', 'hu', 'zimo']);
  const rest = vs.flatMap((v) => Array.from({ length: 34 }, (_, k) => [v, 't-' + code(k)] as const));
  clearTimeout(prefetchTimer);
  const l = lang;
  const step = () => {
    const batch = rest.splice(0, 8);
    for (const [v, k] of batch) audio.preload(l, [v], [k]);
    if (rest.length) prefetchTimer = window.setTimeout(step, 400);
  };
  prefetchTimer = window.setTimeout(step, 1500);
}

// ---------- 提示 ----------
let toastTimer: number | undefined;
function toast(msg: string) {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    el.setAttribute('role', 'alert');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el!.classList.remove('on'), 2600);
}

// ---------- 渲染 ----------
function keepInputs(): () => void {
  // 键盘用户：重画前记下聚焦的按钮（按 data-act + data-v/i），重画后还给它，不然每翻一页焦点就丢
  const ae = document.activeElement as HTMLElement | null;
  const focusSel = ae && ae !== document.body && ae.dataset?.act && !ae.matches('input')
    ? `[data-act="${ae.dataset.act}"]${ae.dataset.v ? `[data-v="${ae.dataset.v}"]` : ''}${ae.dataset.i ? `[data-i="${ae.dataset.i}"]` : ''}` : '';
  const saved = Array.from(document.querySelectorAll<HTMLInputElement>('input[data-keep]')).map((i) => ({ id: i.id, v: i.value, f: document.activeElement === i, s: i.selectionStart, e: i.selectionEnd }));
  return () => {
    for (const x of saved) {
      const i = document.getElementById(x.id) as HTMLInputElement | null;
      if (!i) continue;
      i.value = x.v;
      if (x.f) { i.focus(); try { i.setSelectionRange(x.s, x.e); } catch { /* 密码框 */ } }
    }
    if (focusSel && (document.activeElement === document.body || !document.activeElement)) (document.querySelector(focusSel) as HTMLElement | null)?.focus();
  };
}

/** 手机竖着拿：这游戏横屏玩，提示转过来（平板竖着也能玩，不拦） */
function phonePortrait() { return innerHeight > innerWidth && Math.min(innerWidth, innerHeight) < 600 && matchMedia('(pointer: coarse)').matches; }
function rotateSheet(): string {
  return `<div class="rotate" role="dialog" aria-modal="true" aria-labelledby="rot-t"><div class="rot-in">
    <svg class="rot-ph" viewBox="0 0 64 64" aria-hidden="true"><rect x="20" y="8" width="24" height="44" rx="5"/><path d="M48 40a18 18 0 0 1-14 14"/><path d="M38 50l-4 4 4 4"/></svg>
    <h2 id="rot-t">${esc(t('rotateTitle'))}</h2><p>${esc(t('rotateBody'))}</p>
    <button type="button" class="btn ghost" data-act="keepPortrait">${esc(t('rotateKeep'))}</button></div></div>`;
}
let renderLater = false;
function render() {
  // 拖牌中途不重画（重画会把手里那张牌换掉，iPad 上拖到一半就断了）
  // 但离开牌局（回大厅、结算、退出）时拖影必须收掉，不然会一直悬浮在别的界面上
  const inGame = S.screen !== 'home' && !!S.view?.game;
  if (drag?.ghost && inGame) { renderLater = true; return; }
  renderLater = false;
  if (drag && !inGame) cancelDrag();
  sweepGhosts();
  const restore = keepInputs();
  layout();
  const app = $('#app')!;
  let html = '';
  if (S.screen === 'home' || !S.view) {
    html = home() + (S.overlay === 'rename' ? renameSheet() : S.overlay === 'rules' ? rulesSheet() : S.overlay === 'tut' ? tutSheet() : S.overlay === 'acct' ? acctSheet() : S.overlay === 'me' ? meSheet() : '');
    // 点了开房/加入、第一份状态还没到就断了：也要提示正在重连，不然像没反应（dir3 12）
    if (S.screen === 'room' && S.conn && S.status !== 'open') html += `<div class="netbar" role="status">${esc(S.status !== 'connecting' ? t('err_noRoom') : S.conn.retrying ? t('reconnecting') : t('connecting'))}</div>`;
  } else {
    const v = S.view;
    html = tableView();
    if (v.stage !== 'lobby' && phonePortrait() && !S.keepPortrait) html += rotateSheet();
    else if (S.overlay === 'rename') html += renameSheet();
    else if (S.overlay === 'me' && S.user) html += meSheet();
    else if (S.overlay === 'tut') html += tutSheet();
    else if (S.overlay === 'rules') html += rulesSheet();
    else if (v.stage === 'lobby' || S.overlay === 'seats') html += seatsPanel();
    else if (S.overlay === 'dice' && v.game) html += diceSheet();
    else if (v.stage === 'result' && v.game?.result && Date.now() >= S.holdSettle) html += settleSheet();
    if (S.overlay === 'chat' && !S.watch) html += chatPanel();
    if (S.overlay === 'settings') html += settingsPanel();
    html += emotePick();
    html += swapAsk();
    if (S.status !== 'open') html += `<div class="netbar" role="status">${esc(S.status === 'connecting' ? t('reconnecting') : t('err_noRoom'))}</div>`;
    else if (S.queued) html += `<div class="netbar queue" role="status">${esc(t('queuedNote'))}</div>`;
  }
  // 增量更新，不整页重建（iPad 闪白，老大 12-12）
  morphHTML(app, html);
  restore();
  placeEmotePick();
  fitTopRow();
  playPending();
  placeHint();
  tick();
}

/** 对家那一排（名牌 + 牌背 + 亮牌）放不下时把牌背叠起来，不让它往左压到房间信息、往右压到图标 */
function fitTopRow() {
  const box = $('.opp-top');
  const backs = box?.querySelector('.backs') as HTMLElement | null;
  if (!box || !backs) return;
  const tiles = backs.querySelectorAll('.t');
  if (tiles.length < 2) return;
  backs.style.removeProperty('--topov');
  backs.classList.remove('squeeze');
  const kids = Array.from(box.children) as HTMLElement[];
  const gap = parseFloat(getComputedStyle(box).columnGap) || 0;
  const pad = parseFloat(getComputedStyle(box).paddingLeft) + parseFloat(getComputedStyle(box).paddingRight);
  const need = kids.reduce((a, k) => a + k.getBoundingClientRect().width, 0) + gap * (kids.length - 1) + pad;
  const over = need - box.clientWidth + 14; // 多留一点给伸出名牌的朱印和光圈
  if (over <= 0) return;
  const tw = (tiles[0] as HTMLElement).getBoundingClientRect().width;
  const cur = (tiles[1] as HTMLElement).getBoundingClientRect().left - (tiles[0] as HTMLElement).getBoundingClientRect().left;
  // 每张牌的可见宽度最少留 22%，再不够就让它被裁掉
  const step = Math.max(tw * 0.22, cur - (over + 4) / (tiles.length - 1));
  backs.style.setProperty('--topov', (step - tw).toFixed(1) + 'px');
  backs.classList.add('squeeze');
}

// 倒计时只改数字，不整页重画
function tick() {
  const now = Date.now();
  // 名牌上的倒计时（全桌可见）
  document.querySelectorAll<HTMLElement>('.tcd[data-cd]').forEach((b) => {
    const at = S.turnAt[Number(b.dataset.cd)] ?? 0;
    const n = at ? Math.max(0, Math.ceil((at - now) / 1000)) : 0;
    b.textContent = n ? String(n) : '';
    b.classList.toggle('hot', n > 0 && n <= 10);
  });
  const sw = document.querySelector<HTMLElement>('.tcd[data-swap]');
  if (sw && S.swapAt) sw.textContent = String(Math.max(0, Math.ceil((S.swapAt - now) / 1000)));
  // 单人局干等：剩 1 分钟提醒一次（顶部条，放在 #app 外面，重画不碰它）
  const vl = S.voidAt && S.screen === 'room' && S.view?.stage === 'playing' ? S.voidAt - now : 0;
  let vb = document.getElementById('voidbar');
  if (vl > 0 && vl <= 60_000) {
    if (!vb) { vb = document.createElement('div'); vb.id = 'voidbar'; vb.className = 'netbar voidbar'; vb.setAttribute('role', 'alert'); document.body.appendChild(vb); }
    vb.textContent = t('voidWarn', { n: Math.ceil(vl / 1000) });
  } else vb?.remove();
  const el = $('#cd');
  if (!el) return;
  const left = S.deadlineAt ? Math.max(0, Math.ceil((S.deadlineAt - Date.now()) / 1000)) : 0;
  el.textContent = left ? String(left) : '';
}
setInterval(tick, 500);

// ---------- 网络 ----------
function connect(room: string, watch: boolean) {
  S.conn?.close();
  S.watch = watch;
  S.screen = 'room';
  S.view = null;
  // 换房间：静音、表情选择、选中的牌、吃牌选择都是上一个房间的，清掉
  S.muted = new Set<number>(); S.emoteAt = -1; S.sel = -1; S.chiOpen = false;
  if (S.overlay === 'chat' || S.overlay === 'seats' || S.overlay === 'dice') S.overlay = '';
  lastDiscKind = -1;
  const name = store('mj-name');
  S.conn = new Conn(room, (): Record<string, string> => (watch ? { watch: '1' } : { pid, name: store('mj-name') || name }), onMsg, (st) => {
    S.status = st;
    if (st === 'open' && !S.watch) {
      // 重连以后把名字带上（服务器按 pid 认人）
    }
    if (S.view || S.screen === 'room') render(); // 第一份状态还没到也要画连接状态（dir3 12）
  });
  render();
}

/** 观众人数变了：人数徽标本来就在（有人看 → 还有人看）就只改数字，不重建整页（dir4 P2-07） */
function patchWatchers(prev: number, n: number): boolean {
  if ((prev > 0) !== (n > 0)) return false; // 有的徽标要出现或消失：整页画
  const els = document.querySelectorAll<HTMLElement>('.watching');
  if (!els.length) return false;
  for (const el of els) {
    const num = el.querySelector('.num');
    if (!num) return false;
    num.textContent = String(n);
    if (el.hasAttribute('title')) el.setAttribute('title', t('watchers', { n }));
    if (el.hasAttribute('aria-label')) el.setAttribute('aria-label', S.watch ? t('watching') + ' · ' + t('watchers', { n }) : t('watchers', { n }));
  }
  return true;
}
function onMsg(m: any) {
  if (m.t === 'state') {
    const prev = S.view;
    if (S.queued && m.me >= 0) { S.queued = false; S.watch = false; }
    // 改名等服务器确认：我的名字换了才存进浏览器、关掉改名框
    if (S.renPending && m.me >= 0) {
      const nm = m.seats?.[m.me]?.name;
      if (nm && nm !== prev?.seats?.[m.me]?.name) {
        if (!S.user) store('mj-name', nm);
        S.renPending = ''; if (S.overlay === 'rename') S.overlay = '';
        toast(t('renameDone'));
      }
    }
    S.view = m;
    if (Array.isArray(m.models)) S.models = m.models;
    const g = m.game;
    // 新手：第一次进房间弹一下教程（没勾「下次不再显示」的话，每次打开网页进房间都会弹）
    if (!prev && !S.watch && !S.tutShown && store('mj-tut-off') !== '1' && !S.overlay) { S.tutShown = true; S.tut = 0; S.overlay = 'tut'; }
    if (prev?.code !== m.code) {
      const q = new URLSearchParams();
      q.set('room', m.code);
      if (S.watch && !S.queued) q.set('watch', '1'); // 排队的人刷新要重新排，不能变成纯观战（复审 3）
      if (S.urlLang) q.set('lang', S.urlLang);
      history.replaceState(null, '', '?' + q.toString());
    }
    // 新的一局：清选择；开局还没人出牌时放掷骰开牌
    if (g && prev?.game?.seq !== undefined && (prev.handNo !== m.handNo)) { S.sel = -1; S.chiOpen = false; }
    if (g && m.stage === 'playing') {
      const key = m.code + ':' + m.handNo;
      // 亲眼看着换局的（上一条是准备、结算或上一局）一定放；中途重连进来的只在还没人出牌时放
      const sawSwitch = !!prev && prev.code === m.code && (prev.stage !== 'playing' || prev.handNo !== m.handNo);
      const fresh = g.players.every((p: any) => p.discards.length === 0 && p.melds.length === 0);
      if (S.diceKey !== key) {
        S.diceKey = key;
        // 不再弹掷骰窗口挡着（老大：点了下一局就直接开打），只在牌桌中间闪一下骰子
        if (sawSwitch || fresh) { setTimeout(() => diceFlash(g), 60); preloadVoices(); }
      }
    }
    if (g) noteEvents(m);
    if (S.overlay === 'dice' && (!g || m.stage !== 'playing')) S.overlay = '';
    if (S.overlay === 'seats' && m.stage === 'playing') S.overlay = '';
    if (g) {
      const myTurn = g.phase === 'play' && g.turn === m.me;
      if (!myTurn) S.sel = -1;
      if (g.phase !== 'claim' && g.phase !== 'robkong') S.chiOpen = false;
      S.deadlineAt = g.deadline ? Date.now() + g.deadline : 0;
      S.turnAt = [0, 1, 2, 3].map((i) => (g.turnLeft?.[i] ? Date.now() + g.turnLeft[i] : 0));
      if (S.sel >= 0 && !g.legal?.discard?.includes(S.sel)) S.sel = -1;
    } else { S.deadlineAt = 0; S.turnAt = [0, 0, 0, 0]; }
    S.voidAt = m.voidLeft ? Date.now() + m.voidLeft : 0;
    S.swapAt = m.swapReq ? Date.now() + m.swapReq.left : 0;
    render();
  } else if (m.t === 'watchers') {
    // 观战人数变了：服务器只发人数，不重发整桌状态
    if (S.view && typeof m.n === 'number' && S.view.watchers !== m.n) {
      const prev = S.view.watchers;
      S.view.watchers = m.n;
      if (!patchWatchers(prev, m.n)) render();
    }
  } else if (m.t === 'chat') {
    if (S.muted.has(m.seat)) return;
    bubble(m.seat, phrase(m.p));
    playVoice(m.p, m.seat);
  } else if (m.t === 'emote') {
    if (S.muted.has(m.seat)) return;
    throwEmote(m.seat, m.to, m.e);
  } else if (m.t === 'notice') {
    // 等太久这局作废（老大 12-12）
    if (m.key === 'handVoid') { S.voidAt = 0; document.getElementById('voidbar')?.remove(); toast(t('handVoid')); }
    else if (m.key === 'swapDeclined' || m.key === 'swapTimeout') toast(t(m.key));
  } else if (m.t === 'queued') {
    // 坐不下：服务器把这条连接当观战，这局打完（或者有位子了）通知入座
    S.watch = true; S.queued = true;
    render();
  } else if (m.t === 'seated') {
    // 轮到入座：用自己的 pid 重新连，服务器认出是这个座位
    const code = S.view?.code ?? S.conn?.room;
    S.queued = false;
    if (code) connect(code, false);
  } else if (m.t === 'joined') {
    if (typeof m.name === 'string') toast(t('joinedNote', { name: seatName(m.name) }));
  } else if (m.t === 'err' && S.renPending && S.overlay === 'rename' && ['nameLen', 'nameReserved', 'emptyName', 'accountName', 'nameSame'].includes(m.msg)) {
    // nameSame：清洗后和现在的名字一样（全角、零宽字符），直接关掉，不然「保存」一直灰着（复审 4）
    S.renPending = '';
    if (m.msg === 'nameSame') S.overlay = ''; else S.renErr = renErrText(m.msg);
    render();
  } else if (m.t === 'err') {
    toast(errText(m.msg));
    // 打牌被拒（比如刚好超时）：手里先藏起来的那张放回来
    document.querySelectorAll('.hand .t.going').forEach((x) => x.classList.remove('going'));
    if (m.code === 'noroom' || m.code === 'full' || m.msg === 'left') {
      S.conn?.close();
      S.conn = null;
      S.view = null;
      S.screen = 'home';
      history.replaceState(null, '', location.pathname + (S.urlLang ? '?lang=' + S.urlLang : ''));
      render();
    }
  }
}
let diceTimer: number | undefined;

function send(m: object): boolean {
  if (S.conn?.send(m)) return true;
  toast(t('reconnecting'));
  return false;
}

// ---------- 操作 ----------
/** 不用起名字：第一次来随机给一个「玩家 NNN」（英文界面显示 Player NNN），之后在房间里可以改 */
function ensureName(): string {
  return store('mj-name') || store('mj-name', (lang === 'zh' ? '玩家' : 'Player ') + (100 + Math.floor(Math.random() * 900)));
}
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(t('copied'));
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    toast(ok ? t('copied') : t('err_copy'));
  }
}
const link = (watch: boolean) => `${location.origin}/?room=${S.view.code}${watch ? '&watch=1' : ''}&lang=${lang}`;

function discard(id: number) {
  // 断线发不出去：牌留在手里、照样能点，只提示在重连（dir3 07）
  if (!send({ t: 'act', a: { type: 'discard', tile: id } })) return;
  S.sel = -1;
  // 手里那张立刻收起来，不等服务器回话（不重画整页，免得一抖）
  const el = $(`.hand .t[data-id="${id}"]`);
  if (el) el.classList.add('going');
}

const ACTS: Record<string, (el: HTMLElement) => void> = {
  quick() { ensureName(); connect('new', false); },
  acct() { S.overlay = 'acct'; S.acctTab = 'login'; S.acctErr = ''; render(); $<HTMLInputElement>('#an')?.focus(); },
  acctTab(el) { S.acctTab = el.dataset.v === 'register' ? 'register' : 'login'; S.acctErr = ''; render(); },
  async acctGo() {
    if (S.acctBusy) return;
    const name = ($<HTMLInputElement>('#an')?.value ?? '').trim(), password = $<HTMLInputElement>('#ap')?.value ?? '';
    S.acctBusy = true; S.acctErr = ''; render();
    const r = await authApi(S.acctTab, { name, password });
    S.acctBusy = false;
    if (r.user) {
      acctGen++; S.hist = null;
      S.user = r.user; S.overlay = ''; S.acctErr = '';
      for (const id of ['an', 'ap']) { const i = $<HTMLInputElement>('#' + id); if (i) i.value = ''; }
    } else S.acctErr = authErr(r);
    render();
  },
  pwToggle() { S.pwOpen = !S.pwOpen; S.acctErr = ''; render(); if (S.pwOpen) $<HTMLInputElement>('#po')?.focus(); },
  me() { S.overlay = 'me'; S.acctErr = ''; S.renErr = ''; S.hist = null; S.pwOpen = false; S.renOpen = false; render(); void loadHist(1); void refreshMe().then(render); },
  histPage(el) { void loadHist(Number(el.dataset.v) || 1); },
  async logout() {
    // 退出请求没成功（断网等）：不能假装退出了，服务器上的登录还在（dir3 01）
    const r = await authApi('logout', {});
    if (r.err || !r.ok) { toast(authErr(r.err ? r : { err: 'net' })); render(); return; }
    acctGen++; S.hist = null;
    S.user = null; S.overlay = ''; render();
  },
  async pwGo() {
    if (S.acctBusy) return;
    const old = $<HTMLInputElement>('#po')?.value ?? '', password = $<HTMLInputElement>('#pn')?.value ?? '';
    S.acctBusy = true; S.acctErr = ''; render();
    const r = await authApi('password', { old, password });
    S.acctBusy = false;
    if (r.user) {
      S.acctErr = '';
      for (const id of ['po', 'pn']) { const i = $<HTMLInputElement>('#' + id); if (i) i.value = ''; }
      toast(t('pwChanged'));
    } else S.acctErr = authErr(r);
    render();
  },
  create() { ensureName(); connect('new', false); },
  join() {
    const q = new URLSearchParams(location.search).get('room') ?? '';
    const c = /^[1-9]\d{4}$/.test(q) ? q : ($<HTMLInputElement>('#code')?.value ?? '').trim();
    if (!/^[1-9]\d{4}$/.test(c)) { toast(t('err_badCode')); return; }
    ensureName();
    connect(c, false);
  },
  renameOpen(el) {
    // 登录用户改账号名：在「我的战绩」里
    if (S.user) { ACTS.me(el); S.renOpen = true; render(); $<HTMLInputElement>('#rn2')?.focus(); return; }
    S.overlay = 'rename'; S.renErr = ''; S.renPending = ''; S.emoteAt = -1; render();
    const i = $<HTMLInputElement>('#rn'); i?.focus(); i?.select();
  },
  async renameGo() {
    if (S.renPending) return;
    const n = ($<HTMLInputElement>('#rn')?.value ?? '').trim();
    const seated = S.view && S.view.me >= 0 && !S.watch && S.screen === 'room';
    if (seated) {
      // 房间里：服务器校验，确认（状态里我的名字换了）才存进浏览器（dir3 C12：被拒的名字不能存）
      if (n === S.view.seats[S.view.me]?.name) { S.overlay = ''; render(); return; }
      S.renPending = n; S.renErr = ''; render();
      send({ t: 'rename', name: n });
      return;
    }
    S.renPending = n; S.renErr = ''; render();
    const r = await authApi('guestname', { name: n });
    S.renPending = '';
    if (typeof r.name === 'string') { store('mj-name', r.name); S.overlay = ''; toast(t('renameDone')); } else S.renErr = renErrText(r.err ?? 'net');
    render();
  },
  renToggle() { S.renOpen = !S.renOpen; S.renErr = ''; render(); if (S.renOpen) $<HTMLInputElement>('#rn2')?.focus(); },
  async acctRename() {
    if (S.acctBusy) return;
    const gen = acctGen;
    const name = $<HTMLInputElement>('#rn2')?.value ?? '';
    S.acctBusy = true; S.renErr = ''; render();
    const r = await authApi('rename', { name });
    S.acctBusy = false;
    if (gen !== acctGen) return;
    if (r.user) {
      S.user = r.user; S.renOpen = false; toast(t('renameDone'));
      // 正坐在房间里：让服务器按新账号名更新座位，全桌马上看到
      if (S.screen === 'room' && S.view?.me >= 0 && !S.watch) send({ t: 'acctSync' });
    } else S.renErr = renErrText(r.err ?? 'net');
    render();
  },
  pace(el) { send({ t: 'pace', v: el.dataset.v }); },
  tiles(el) { send({ t: 'tiles', v: Number(el.dataset.v) }); },
  wilds(el) { send({ t: 'wilds', v: el.dataset.v === '1' }); },
  lang() {
    setLang(lang === 'zh' ? 'en' : 'zh', true);
    document.title = t('title');
    document.querySelectorAll('.bubble').forEach((b) => b.remove());
    render();
  },
  rules() { S.overlay = 'rules'; S.emoteAt = -1; render(); },
  closeOverlay() { S.overlay = ''; S.emoteAt = -1; S.chiOpen = false; render(); },
  seats() { S.overlay = 'seats'; render(); },
  chat() { S.overlay = S.overlay === 'chat' ? '' : 'chat'; S.emoteAt = -1; render(); },
  sound() { audio.unlock(); audio.setSound(!audio.prefs.sound); render(); if (audio.prefs.sound) { audio.clack(); if (S.view?.game) preloadVoices(); } },
  music() { audio.unlock(); audio.setMusic(!audio.prefs.music); render(); },
  keepPortrait() { S.keepPortrait = true; render(); },
  tutOff() { S.tutOff = !S.tutOff; render(); },
  tutNext() { S.tut++; render(); },
  tutPrev() { S.tut = Math.max(0, S.tut - 1); render(); },
  tutOpen() { S.tut = 0; S.overlay = 'tut'; render(); },
  tutClose() { store('mj-tut-off', S.tutOff ? '1' : '0'); S.overlay = ''; render(); },
  settings() { S.overlay = S.overlay === 'settings' ? '' : 'settings'; S.emoteAt = -1; render(); },
  setSkin(el) { const v = el.dataset.v!; if (!(SKINS as readonly string[]).includes(v)) return; root.dataset.skin = v; store('mj-skin', v); render(); },
  setFin(el) { const v = el.dataset.v!; if (!(FINS as readonly string[]).includes(v)) return; fin = v; root.dataset.tiles = v; store('mj-tiles', v); render(); },
  hideHint() { store('mj-hint-off', '1'); $('.hint')?.remove(); },
  unauto() { send({ t: 'unauto' }); },
  autoOn() { send({ t: 'auto' }); },
  sit(el) { send({ t: 'sit', seat: Number(el.dataset.seat) }); },
  swapYes() { send({ t: 'swapAns', ok: true }); },
  swapNo() { send({ t: 'swapAns', ok: false }); },
  say(el) { send({ t: 'say', p: Number(el.dataset.i) }); S.overlay = ''; render(); },
  emotePick(el) { S.emoteAt = Number(el.dataset.seat); if (S.overlay === 'chat') S.overlay = ''; render(); },
  emote(el) { const to = S.emoteAt; S.emoteAt = -1; render(); send({ t: 'emote', e: Number(el.dataset.i), to }); },
  muteSeat(el) {
    const s = Number(el.dataset.seat);
    if (S.muted.has(s)) S.muted.delete(s); else S.muted.add(s);
    document.querySelectorAll(`.bubble[data-seat="${s}"]`).forEach((b) => b.remove());
    render();
  },
  leave() {
    if (S.view?.stage === 'playing' && !S.watch && !confirm(t('leaveConfirm'))) return;
    document.querySelectorAll('.bubble').forEach((b) => b.remove()); // 别把桌上的气泡带回首页
    if (!S.watch) send({ t: 'leave' });
    S.conn?.close();
    S.conn = null;
    S.view = null;
    S.screen = 'home';
    S.overlay = '';
    history.replaceState(null, '', location.pathname + (S.urlLang ? '?lang=' + S.urlLang : ''));
    render();
    // 从邀请链接直接进的房间，启动时没问过账号：回首页补问一次（dir3 05）
    void refreshMe().then(() => { if (S.screen === 'home') render(); });
  },
  addBot(el) { send({ t: 'addBot', seat: Number(el.dataset.seat) }); },
  removeBot(el) { send({ t: 'removeBot', seat: Number(el.dataset.seat) }); },
  unlock() {
    const i = $<HTMLInputElement>('#pass');
    const c = (i?.value ?? '').trim();
    if (!c) { i?.focus(); return; }
    send({ t: 'unlock', code: c });
    if (i) i.value = '';
  },
  copyInvite() { copy(link(false)); },
  copyWatch() { copy(link(true)); },
  start() { send({ t: 'start' }); },
  next() { send({ t: 'next' }); },
  skipDice() { S.overlay = ''; clearTimeout(diceTimer); render(); },
  hu() { send({ t: 'act', a: { type: 'hu' } }); },
  peng() { send({ t: 'act', a: { type: 'peng' } }); },
  pass() { send({ t: 'act', a: { type: 'pass' } }); S.chiOpen = false; },
  dismiss() { S.dismissed = S.view.game.seq; render(); },
  chiBack() { S.chiOpen = false; render(); },
  gang(el) { send({ t: 'act', a: { type: 'gang', kind: Number(el.dataset.kind) } }); },
  chi(el) {
    const C = S.view.game.legal?.claim;
    if (!C) return;
    // 多种吃法：主按钮只负责打开选择；弹层开着时再点它不能直接吃第一种（老大看到的「自动挑了一种」）
    if (C.chi.length > 1 && !el.closest('.chi-pick')) { if (!S.chiOpen) { S.chiOpen = true; render(); } return; }
    const pair = C.chi[Number(el.dataset.i) || 0];
    if (!pair) return;
    S.chiOpen = false;
    send({ t: 'act', a: { type: 'chi', tiles: pair } });
  },
};

// ---------- 出牌：单击只选中；双击（两次点同一张，350ms 内）打出；拖向牌桌超过阈值松手打出；选中后 Enter/空格打出 ----------
function canDiscard(id: number): string | null {
  const g = S.view?.game;
  if (!g || S.watch) return 'notYourTurn';
  if (!(g.phase === 'play' && g.turn === S.view.me && g.legal)) return 'notYourTurn';
  if (!g.legal.discard.includes(id)) return 'chiBan';
  return null;
}
function tryDiscard(id: number, el?: HTMLElement | null): boolean {
  const err = canDiscard(id);
  if (err) {
    toast(errText(err));
    el?.classList.remove('shake'); void el?.offsetWidth; el?.classList.add('shake');
    return false;
  }
  discard(id);
  return true;
}
function selectTile(id: number) {
  S.sel = S.sel === id ? -1 : id;
  render();
}

let lastTap = { id: -1, at: 0, key: '' };
/** 两下点击要在同一个牌局时刻（同一局、同一步、轮到同一人）才算双击：别人回合点的一下不能和自己回合的一下凑成双击（dir3 08） */
const tapKey = () => { const g = S.view?.game; return g ? `${S.view.handNo}:${g.seq}:${g.phase}:${g.turn}` : ''; };
interface Drag { id: number; x0: number; y0: number; el: HTMLElement; ghost: HTMLElement | null; th: number; over: boolean; pointer: number; vy: number; lt: number; ly: number }
let drag: Drag | null = null;
const DRAG_START = 8;

/** 过阈值：往上拖超过一张牌高，或者往上甩（速度快、拖过半张牌）就打出去 */
function overDrop(d: Drag, _x: number, y: number): boolean {
  const up = d.y0 - y;
  return up > d.th * 1.0 || (up > d.th * 0.45 && d.vy < -0.55);
}
/** 自己打出的牌从哪儿飞到牌河：记下手里那张（或拖着的那张）的位置 */
let myFly: { x: number; y: number; w: number; at: number } | null = null;
function noteFly(r: DOMRect) { myFly = { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, at: performance.now() }; }
function endDrag() {
  if (!drag) return;
  drag.ghost?.remove();
  drag.el.classList.remove('dragging');
  $('.board')?.classList.remove('drop-on');
  drag = null;
  if (renderLater) render();
}

/** 收掉没人管的拖影（带「松手打出」提示的就是还在拖的，飞走/弹回动画里的已经去掉提示，会自己删） */
function sweepGhosts() {
  for (const tip of document.querySelectorAll('body > .t.ghost > .drop-tip')) {
    const gh = tip.parentElement!;
    if (gh !== drag?.ghost) gh.remove();
  }
}
document.addEventListener('pointerdown', (e) => {
  // 第二根手指落下（或上一次拖拽没收到抬手）：先把上一张收回原位，不然它的拖影会孤零零挂在屏幕上
  if (drag && drag.pointer !== e.pointerId) cancelDrag();
  const el = (e.target as Element).closest<HTMLElement>('.hand .t[data-id]');
  if (!el || S.watch || !S.view?.game || e.button > 0) return;
  e.preventDefault();
  drag = { id: Number(el.dataset.id), x0: e.clientX, y0: e.clientY, el, ghost: null, th: el.getBoundingClientRect().height, over: false, pointer: e.pointerId, vy: 0, lt: e.timeStamp, ly: e.clientY };
});
document.addEventListener('pointermove', (e) => {
  const d = drag;
  if (!d || e.pointerId !== d.pointer) return;
  // 鼠标在窗口外松开收不到 pointerup：按键已经松了就当拖拽取消
  if (e.pointerType === 'mouse' && e.buttons === 0) { cancelDrag(); return; }
  const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
  if (!d.ghost) {
    if (Math.hypot(dx, dy) < DRAG_START) return;
    const r = d.el.getBoundingClientRect();
    const gh = d.el.cloneNode(true) as HTMLElement;
    gh.className = 't ghost';
    gh.removeAttribute('role'); gh.removeAttribute('tabindex');
    gh.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;--w:${r.width}px;margin:0;z-index:60;pointer-events:none`;
    gh.insertAdjacentHTML('beforeend', `<b class="drop-tip">${esc(t('dropTip'))}</b>`);
    document.body.appendChild(gh);
    d.ghost = gh;
    d.el.classList.add('dragging');
  }
  e.preventDefault();
  const dt = e.timeStamp - d.lt;
  if (dt > 0) { d.vy = d.vy * 0.4 + ((e.clientY - d.ly) / dt) * 0.6; d.lt = e.timeStamp; d.ly = e.clientY; }
  const lift = Math.min(1.12, 1 + Math.max(0, -dy) / (d.th * 8));
  d.ghost.style.transform = `translate(${dx}px, ${dy}px) scale(${lift.toFixed(3)})`;
  const over = overDrop(d, e.clientX, e.clientY);
  if (over !== d.over) {
    d.over = over;
    d.ghost.classList.toggle('armed', over);
    $('.board')?.classList.toggle('drop-on', over);
  }
}, { passive: false });
function pointerUp(e: PointerEvent) {
  const d = drag;
  if (!d || e.pointerId !== d.pointer) return;
  if (d.ghost) {
    const over = e.type === 'pointerup' && overDrop(d, e.clientX, e.clientY);
    const gh = d.ghost;
    d.ghost = null;
    endDrag();
    if (over && !canDiscard(d.id)) {
      noteFly(gh.getBoundingClientRect());
      // 先把手里那张藏起来，牌河那边接着飞进去
      document.body.appendChild(gh);
      gh.querySelector('.drop-tip')?.remove();
      const b = $('.board');
      const c = b ? center(b) : { x: innerWidth / 2, y: innerHeight / 2 };
      const r = gh.getBoundingClientRect();
      const tx = e.clientX - d.x0 + (c.x - r.left - r.width / 2), ty = e.clientY - d.y0 + (c.y - r.top - r.height / 2);
      gh.animate([{ transform: gh.style.transform, opacity: 1 }, { transform: `translate(${tx * 0.5}px, ${ty * 0.5}px) scale(.8)`, opacity: 0 }], { duration: 160, easing: 'ease-in' }).onfinish = () => gh.remove();
      discard(d.id);
      return;
    }
    if (over) tryDiscard(d.id, $(`.hand .t[data-id="${d.id}"]`));
    // 没过阈值或不能打：牌弹回原位
    document.body.appendChild(gh);
    gh.querySelector('.drop-tip')?.remove();
    gh.animate([{ transform: gh.style.transform }, { transform: 'translate(0,0)' }], { duration: 180, easing: 'ease-out' }).onfinish = () => gh.remove();
    gh.style.transform = 'translate(0,0)';
    return;
  }
  endDrag();
  if (e.type !== 'pointerup') return;
  const now = performance.now();
  if (lastTap.id === d.id && now - lastTap.at < 350 && lastTap.key === tapKey()) {
    lastTap = { id: -1, at: 0, key: '' };
    const cur = $(`.hand .t[data-id="${d.id}"]`);
    if (!canDiscard(d.id) && cur) noteFly(cur.getBoundingClientRect());
    tryDiscard(d.id, cur);
    return;
  }
  lastTap = { id: d.id, at: now, key: tapKey() };
  selectTile(d.id);
}
function cancelDrag() {
  const d = drag;
  if (!d) return;
  const gh = d.ghost;
  d.ghost = null;
  gh?.remove();
  endDrag();
}
window.addEventListener('blur', cancelDrag);
// iPad Safari 双击放大、双指缩放会让整页抖一下：牌桌上一律拦掉（输入框照常）
const notField = (e: Event) => !(e.target as Element)?.closest?.('input, textarea, select');
document.addEventListener('dblclick', (e) => { if (notField(e)) e.preventDefault(); }, { passive: false });
for (const ev of ['gesturestart', 'gesturechange'] as const) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener('visibilitychange', () => { if (document.hidden) cancelDrag(); });
document.addEventListener('pointerup', pointerUp);
document.addEventListener('pointercancel', pointerUp);

const CLOSE_ON_VEIL = new Set(['rules', 'tut', 'acct', 'me', 'rename']);
document.addEventListener('click', (e) => {
  const target = e.target as Element;
  const a = target.closest<HTMLElement>('[data-act]');
  if (a) {
    if ((a as HTMLButtonElement).disabled) return;
    // 勾选框不拦默认动作：重画不再换节点，拦了浏览器会在事件结束后把勾撤回去
    if (!a.matches('input[type="checkbox"], input[type="radio"]')) e.preventDefault();
    ACTS[a.dataset.act!]?.(a);
    return;
  }
  // 点空白处收起弹层
  if (S.emoteAt >= 0 && !target.closest('.pop')) { S.emoteAt = -1; render(); }
  // 规则、教程、登录、战绩：点遮罩（弹窗外面）关；设置：点面板外面关。结算、大厅、掷骰这些牌局里的面板不关（老大 12-12）
  if (target.classList.contains('veil') && CLOSE_ON_VEIL.has(S.overlay)) { if (S.overlay === 'tut') ACTS.tutClose(target as HTMLElement); else ACTS.closeOverlay(target as HTMLElement); return; }
  if (S.overlay === 'settings' && !target.closest('.set-panel')) ACTS.closeOverlay(target as HTMLElement);
});
// 吃牌选择：鼠标放上去或手指按住某种吃法，手里那两张一起亮
const chiHl = (el: Element | null) => {
  const ids = (el?.closest<HTMLElement>('.chi-pick button[data-pair]')?.dataset.pair ?? '').split(',').filter(Boolean);
  document.querySelectorAll('.hand .t.chi-hl').forEach((x) => x.classList.remove('chi-hl'));
  for (const id of ids) document.querySelector(`.hand .t[data-id="${id}"]`)?.classList.add('chi-hl');
};
document.addEventListener('pointerover', (e) => { if (S.chiOpen) chiHl(e.target as Element); });
document.addEventListener('focusin', (e) => { if (S.chiOpen) chiHl(e.target as Element); });
document.addEventListener('keydown', (e) => {
  const el = e.target as HTMLElement;
  if ((e.key === 'Enter' || e.key === ' ') && el.matches?.('.hand .t[data-id]')) {
    e.preventDefault();
    if (S.overlay || S.emoteAt >= 0) return; // 弹窗开着：底下的牌桌不响应键盘（dir3 09）
    const id = Number(el.dataset.id);
    if (S.sel === id) tryDiscard(id, el); else selectTile(id);
    return;
  }
  // 桌面：选中一张后按 Enter 或空格打出
  if ((e.key === 'Enter' || e.key === ' ') && S.sel >= 0 && S.screen === 'room' && !S.overlay && S.emoteAt < 0 && !(el.matches?.('input, select, button, textarea, label'))) { e.preventDefault(); tryDiscard(S.sel); return; }
  // 吃牌选择开着：1/2/3 选吃法，Esc 返回
  if (S.chiOpen && !S.overlay && S.emoteAt < 0 && !(el.matches?.('input, select, textarea'))) {
    if (e.key === 'Escape') { e.preventDefault(); ACTS.chiBack(el); return; }
    const b = /^[1-9]$/.test(e.key) ? document.querySelector<HTMLElement>(`.chi-pick button[data-i="${Number(e.key) - 1}"]`) : null;
    if (b) { e.preventDefault(); ACTS.chi(b); return; }
  }
  // Esc 关教程也要记住「下次不再显示」
  if (e.key === 'Escape' && S.overlay === 'tut') { ACTS.tutClose(el); return; }
  if (e.key === 'Escape' && (S.overlay || S.emoteAt >= 0) && S.overlay !== 'dice') ACTS.closeOverlay(el);
  if (e.key === 'Enter' && el.id === 'code') { e.preventDefault(); ACTS.join(el); }
  if (e.key === 'Enter' && el.id === 'pass') { e.preventDefault(); ACTS.unlock(el); }
});
document.addEventListener('change', (e) => {
  const el = e.target as HTMLSelectElement;
  const k = el.dataset.change;
  if (!k) return;
  const s = Number(el.dataset.seat);
  const x = S.view.seats[s];
  const model = k === 'model' ? el.value : x?.ai?.model ?? 'rule';
  const persona = k === 'persona' ? el.value : x?.ai?.persona ?? PERSONAS[0];
  send({ t: 'setAI', seat: s, model, persona });
});

// iPad/iPhone：第一次点屏幕或按键时打开声音（之前浏览器一律静音）
// 每次都试（不是只试第一次）：按下那一刻 iPad 不认，要等手指抬起
for (const ev of ['pointerup', 'touchend', 'keydown', 'click'] as const) document.addEventListener(ev, () => audio.unlock(), { capture: true, passive: true });
(window as any).__mjAudio = () => ({ state: audio.state(), unlocked: audio.isUnlocked(), prefs: { ...audio.prefs } });

let raf = 0;
addEventListener('resize', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) S.conn?.kick(); });
addEventListener('online', () => S.conn?.kick());

// ---------- 启动 ----------
setLang(detectLang());
document.title = t('title');
{
  const q = new URLSearchParams(location.search);
  const room = q.get('room') ?? '';
  if (/^[1-9]\d{4}$/.test(room) && q.get('watch') === '1') connect(room, true);
  else if (/^[1-9]\d{4}$/.test(room)) { ensureName(); connect(room, false); }
  else { render(); void refreshMe().then(() => { if (S.screen === 'home') render(); }); }
}
