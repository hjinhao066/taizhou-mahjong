// 客户端：开始页、房间准备、牌桌、结算、规则页、观战、快捷语音和表情。
// 牌桌的 DOM 结构和 class 照设计会话的 design/mockup/table.js，样式直接用它的 table.css。
import { homeSide } from './homeside';
import { morphHTML } from './morph';
import { EMOTES, MEMORY_FIRST, QUICK_IDS, VOICED_COUNT } from '../engine/chat';
import { PERSONAS } from '../server/ai/catalog';
import {
  code, detectLang, emoteLabel, errText, itemText, lang, modelLabel, personaLabel, phrase, seatName, setLang, t,
  tileName, windLabel, windShort, windWord, type Item, type Key,
} from './i18n';
import { Conn, type Status } from './net';
import { legendHTML, rulesHTML } from './rules';
import * as audio from './audio';
import { tutorialPages } from './tutorial';
import { dotMarks, tingBar } from './ting';
import { fitDismissed, dismissFit, lostTopNow, safeInsets } from './fit';
import { initStats } from './stats';
import { holdReload, initPwa, refreshBtn, refreshSetting, refreshNow } from './pwa';
import { closeQr, qrButton, qrPanel, toggleQr } from './share';
import { flowerTip, isWildBan, whiteAsLabel, wildBanText, wildIntro, wildTipEnd, wildTipSetting } from './wild';
import { rulesLink } from './deeplink';
import { labelHtml, labelsOn, legendDue, legendOff, legendShown, setLabels, setLegendOff, tileFull } from './tilelabel';
import { clearStreakFx, headerRengDan, histStreak, initStreakFx, plateStreak, settleStreakHead, statBestStreak, streakFx } from './streak';
import { editWish, sendWish, syncWish, wishForm } from './wish';
import { clearRuleLight, fiveBusy, initSettle, keepScroll, settleSheet, toggleFive, toggleSeat, wantRule } from './settle';
import { AV_N, avPreset, avUpload, avUploadSrc, shrinkPhoto } from './avatars';
import { SCENES, CLOTHS, SKINS, FINS, BACKS, MATCH, DEFAULT_FIN, toFinish, toBack, backOf, nextLook, lookId, readFavorites, mergeFavorites, type Look, type Favorites } from './looks';
import { handKey } from './hand-key';
import { syncCue } from './turncue';
import { AIM, aimDy, fxSize, hit as giftHit, type GiftId } from './giftfx';
import { giftSound, giftSoundInto } from './giftsound';
import { howtoCard } from './howto';
import { ring, type Side } from './river-core';
/** 写实牌河用：牌桌宽高折成几张牌宽（layout() 里算，和 .board 的 --bw/--bh 一致） */
let boardTr = { w: 15, h: 15 };
import { claimTap, dropTile, initHand, longPressTile, noteDiscard, syncHand } from './handplay';
import { reviewBack, reviewFail, reviewPick, reviewReset, reviewSend, reviewState, reviewToggle } from './hand-review';
import { fiveFoot, fiveHandLabel, fiveOn, fiveReportShown, fiveSeg, fiveSkipArmed } from './five-ui';
import { copyFive, shareFive } from './five-share';

declare const ASSETS: string[]; // 构建时写进页面：assets/ 里实际有的可选图片

// ---------- 小工具 ----------
const $ = <E extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as E | null;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const kindOf = (id: number) => id >> 2;
const clamp = (a: number, v: number, b: number) => Math.max(a, Math.min(v, b));
const fmt = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US');
const has = (f: string) => typeof ASSETS !== 'undefined' && ASSETS.includes(f);
const root = document.documentElement;
const appearance = matchMedia('(prefers-color-scheme: dark)');
const syncAppearance = () => { root.dataset.theme = appearance.matches ? 'dark' : 'light'; };
syncAppearance();
appearance.addEventListener('change', syncAppearance);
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
  star: '<path d="M12 2.5l3 6 6.6 1-4.8 4.7 1.1 6.6-5.9-3.1-5.9 3.1 1.1-6.6L2.4 9.5l6.6-1z"/>',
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
  share: '<path d="M12 15V3"/><path d="M7.5 7.5L12 3l4.5 4.5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
};
const svg = (k: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
const ib = (icon: string, label: string, act: string, extra = '') =>
  `<button class="ib" type="button" data-act="${act}" aria-label="${esc(label)}" title="${esc(label)}" ${extra}>${svg(icon)}</button>`;

// ---------- 状态 ----------
type View = any;
const S = {
  pointSeat: -1,
  screen: 'home' as 'home' | 'room',
  view: null as View,
  conn: null as Conn | null,
  status: 'closed' as Status,
  watch: false,
  /** 局中进来坐不下：先观战，这局打完自动入座（老大 12-12） */
  queued: false,
  /** 改名：错误提示、等服务器确认的新名字、「我的战绩」里的改名表单开没开 */
  renErr: '', renPending: '' as string, renOpen: false,
  /** 头像（avatars.ts）：上传中；这条连接上已经报过的头像（服务器拒了也不反复发） */
  avBusy: false, avSent: '',
  /** 登录状态问过服务器了（问清之前不报头像，免得把账号里上传的照片当成空的冲掉，复审 24-1） */
  meKnown: false,
  sel: -1,
  keepPortrait: false,
  chiOpen: false,
  dismissed: -1, // 自己回合点了「过」（不胡不杠）的 seq
  overlay: '' as '' | 'rules' | 'chat' | 'seats' | 'dice' | 'settings' | 'tut' | 'acct' | 'me' | 'rename' | 'avatar' | 'legend',
  // 账号：登录了才有；游客照旧
  user: null as null | { name: string; score: number; games: number; wins: number; zimo: number; best: number; av: string },
  acctTab: 'login' as 'login' | 'register',
  acctErr: '',
  acctBusy: false,
  pwOpen: false,
  hist: null as null | { items: any[]; total: number; page: number; pages: number },
  /** 服务器最近一次发来的模型目录（打牌中的状态不带） */
  models: [] as any[],
  legendAuto: false,
  tut: 0, tutOff: store('mj-tut-off') === '1', tutShown: false,
  emoteAt: -1,
  muted: new Set<number>(),
  diceKey: '',
  deadlineAt: 0,
  /** 每家真人出牌/吃碰的截止时刻（本机时钟）；单人局作废时刻 */
  turnAt: [0, 0, 0, 0] as number[], voidAt: 0, swapAt: 0,
  urlLang: new URLSearchParams(location.search).get('lang') ?? '',
  evKey: '', // 已播报的牌局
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

// ---------- 桌面和牌材分别保存，旧选择继续有效 ----------
const savedFin = store('mj-tiles'), savedBack = store('mj-back');
let fin: Look[1] = toFinish(savedFin) ?? DEFAULT_FIN;
let back: Look[2] = toBack(savedBack) ?? 'match';
// 下架牌材、旧图案牌背换成新值后写回，下次不用再换。
if (savedFin && savedFin !== fin) store('mj-tiles', fin);
if (savedBack && savedBack !== back) store('mj-back', back);
function applyFinish() {
  root.dataset.tiles = fin;
  root.dataset.back = backOf(fin, back);
}
applyFinish();
const savedSkin = store('mj-skin') || 'moon';
root.dataset.skin = SKINS.find(s => s === savedSkin) ?? 'jade';

const looksKey = 'mj-looks';
let favorites = readFavorites(store(looksKey));
let savedFavorites = favorites;
let savingLooks = false;
let looksOpen = false;
let sessionOnly = false;
function currentLook(): Look {
  return [SKINS.find(s => s === root.dataset.skin) ?? 'jade', fin, back];
}
let lookSessionOnly = false;
function persistLook() {
  // 沿用原来的三个键。浏览器只接受了部分写入时恢复原搭配，页面上仍可继续试用。
  const fields = ['mj-skin', 'mj-tiles', 'mj-back'];
  const values = currentLook();
  const saved: [string, string | null][] = [];
  try {
    for (const [i, k] of fields.entries()) {
      const before = localStorage.getItem(k);
      if (before === values[i]) continue;
      localStorage.setItem(k, values[i]);
      saved.push([k, before]);
    }
    lookSessionOnly = false;
  } catch {
    lookSessionOnly = true;
    for (const [k, old] of saved.reverse()) {
      try {
        if (old === null) localStorage.removeItem(k);
        else localStorage.setItem(k, old);
      } catch { /* 存储被彻底禁用 */ }
    }
  }
}
function applyLook([skin, tiles, reverse]: Look) {
  root.dataset.skin = skin;
  fin = tiles;
  back = reverse;
  applyFinish();
  persistLook();
}
function saveFavorites(next: Favorites) {
  favorites = next;
  if (!favorites.sets.length) looksOpen = false;
  updateThemeNote();
  // 页面先响应。拿到锁后再读一遍，避免把另一页在 storage 通知前的选择覆盖掉。
  if (savingLooks) return;
  savingLooks = true;
  const commit = () => {
    removeEventListener('pagehide', commit);
    if (!savingLooks) return;
    try {
      const latest = readFavorites(localStorage.getItem(looksKey) ?? '');
      const merged = mergeFavorites(savedFavorites, favorites, latest);
      localStorage.setItem(looksKey, JSON.stringify(merged));
      savedFavorites = favorites = merged;
      sessionOnly = false;
    } catch { sessionOnly = true; }
    savingLooks = false;
    if (!favorites.sets.length) looksOpen = false;
    if (S.overlay === 'settings') updateThemeNote();
  };
  try {
    if (navigator.locks) {
      // 点完立即刷新时，锁回调可能来不及执行。在旧页面销毁前同步合并一次。
      addEventListener('pagehide', commit, { once: true });
      void navigator.locks.request(looksKey, commit).catch(commit);
      return;
    }
  } catch { /* 禁用存储时锁也可能不可用 */ }
  commit();
}
addEventListener('storage', e => {
  if ((e.key !== looksKey && e.key !== null) || sessionOnly || savingLooks || e.storageArea !== localStorage) return;
  savedFavorites = favorites = readFavorites(store(looksKey));
  if (!favorites.sets.length) looksOpen = false;
  if (S.overlay === 'settings') updateThemeNote();
});
let rotateThemes = store('mj-rotate-themes') !== '0';
let seenHands = store('mj-theme-hands').split(',').filter(Boolean).slice(-12);
let pickedRoom = store('mj-theme-pick');
function nextTheme(code: string) {
  if (!seenHands.length || pickedRoom === code) return null;
  return nextLook(currentLook(), favorites);
}
function enterTheme(v: {code: string; handNo: number; gid?: string}) {
  // 重连、刷新、重复广播不消耗下一套。局号可能因作废而复用，优先用本局的记录号。
  const key = v.gid || v.code + ':' + v.handNo;
  if (seenHands.includes(key)) return;
  // 第一次打开保留老玩家的选择。新玩家的默认搭配就是第一套。
  const next = rotateThemes && nextTheme(v.code);
  if (next) applyLook(next);
  if (pickedRoom) {
    pickedRoom = '';
    store('mj-theme-pick', '');
  }
  seenHands = [...seenHands.slice(-11), key];
  store('mj-theme-hands', seenHands.join(','));
}
function themeNote() {
  if (!rotateThemes) return t('themeFixed');
  const lobby = S.view.stage === 'lobby';
  const [skin, tiles, reverse] = nextTheme(S.view.code) ?? currentLook();
  const text = t(lobby ? 'themeOpening' : 'themeNext', { skin: t(`skin_${skin}`), tiles: t(`fin_${tiles}`) });
  return reverse === 'match' ? text : text + ' · ' + t(`back_${reverse}`);
}
function updateThemeNote() {
  const note = $('.theme-next');
  if (note) note.textContent = themeNote();
  const shelf = $('.looks');
  if (shelf) morphHTML(shelf, lookControls());
}
function lookPreview([skin, tiles, reverse]: Look) {
  const art = SCENES.some(s => s === skin) ? ' illustrated' : '';
  return `<span class="look-cover chip chip-${skin}${art}" aria-hidden="true" data-skin="${skin}" data-tiles="${tiles}" data-back="${backOf(tiles, reverse)}">
    <span class="sample bk"><img src="${tileBase}back.svg" alt=""></span><span class="sample"><img src="${tileBase}dr.svg" alt=""></span>
  </span>`;
}
function lookControls() {
  const look = currentLook(), id = lookId(look);
  const { sets, only } = favorites;
  const selected = sets.some(s => lookId(s) === id);
  const label = t(selected ? 'unsaveLook' : 'saveLook');
  const count = t(only && rotateThemes ? 'cyclingSaved' : 'savedLooks', { n: sets.length });
  let html = `<div class="look-tools">
    <button type="button" data-act="saveLook" aria-pressed="${selected}" title="${esc(label)}" aria-label="${esc(label)}">
      ${lookPreview(look)}${svg('star')}<b>${esc(t(selected ? 'lookSaved' : 'saveLook'))}</b>
    </button>
    ${sets.length ? `<button type="button" data-act="showLooks" aria-expanded="${looksOpen}">${esc(count)}${svg('next')}</button>` : ''}
  </div>`;
  if (sessionOnly || lookSessionOnly) html += `<div class="looks-warning" role="status">${esc(t('lookLocal'))}</div>`;
  if (looksOpen && sets.length) {
    const rows = sets.map(s => {
      const [skin, tiles, reverse] = s;
      const name = t(`skin_${skin}`);
      const material = t(`fin_${tiles}`) + ' · ' + (reverse === 'match' ? t('matchBack') : t(`back_${reverse}`));
      const remove = t('removeLook', { name: name + ' · ' + material });
      return `<div class="look-item" data-key="${lookId(s)}">
        <button type="button" data-act="useLook" data-v="${lookId(s)}" aria-pressed="${id === lookId(s)}">
          ${lookPreview(s)}<span><b>${esc(name)}</b><span>${esc(material)}</span></span>
        </button>
        <button type="button" data-act="removeLook" data-v="${lookId(s)}" title="${esc(remove)}" aria-label="${esc(remove)}">${svg('star')}</button>
      </div>`;
    }).join('');
    html += `<div class="look-list">${rotateThemes ? `<label class="theme-switch"><span>${esc(t('onlyLooks'))}</span><input type="checkbox" data-act="onlyLooks"${only ? ' checked' : ''}></label>` : ''}${rows}</div>`;
  }
  return html;
}

// 八副牌共用矢量牌字。切换时只替换贴图，保留手牌节点与选中状态。
const tileBase = 'tiles/ink/';
// 100% 对应当前设备能容纳的最大单排手牌，用户还可以在三档之间微调。
const handPresets = { small: 86, normal: 100, large: 130 } as const;
const handSizes = Object.keys(handPresets) as (keyof typeof handPresets)[];
function readHandSize(value = ''): number {
  const preset = handSizes.find(k => k === value);
  if (preset) return handPresets[preset];
  const n = Number(value);
  return Number.isInteger(n) && n >= 80 && n <= 150 ? n : 100;
}
let handSize = readHandSize(store('mj-hand-size'));
// 牌河：整齐（默认）/ 写实
root.dataset.river = store('mj-river') === 'nat' ? 'nat' : 'tidy';

// ---------- 牌 ----------
function T(id: number, cls = '', label?: string, inner = ''): string {
  if (id < 0) return B(cls);
  const k = kindOf(id);
  const g = S.view?.game;
  const de = g && k === g.deKind && !cls.includes('nod');
  // 13 张版白板顶替得原来那张（RULES.md 6）：角上小字写它当哪张，读屏读「白板当五万」
  const wa = g && k === 33 && (g.whiteAs ?? -1) >= 0 ? g.whiteAs : -1;
  // 牌面统一用一套图，英文角标由 labelHtml 叠上去（能开关）；英文悬停 / 长按看全名（12-13）
  const src = `${tileBase}${code(k)}.svg`;
  const full = lang === 'en' ? ` data-name="${esc(tileFull(k))}" title="${esc(tileFull(k))}"` : '';
  return `<span class="t ${cls}" data-id="${id}"${full}${label ? ` role="button" tabindex="0" aria-label="${esc(label)}"` : ''}><img src="${src}" alt="${esc(wa >= 0 ? whiteAsLabel(wa) : tileName(k))}" draggable="false">${labelHtml(k)}${de ? '<i class="de" aria-hidden="true"></i>' : ''}${wa >= 0 ? `<i class="wa" aria-hidden="true">${esc(tileName(wa))}</i>` : ''}${inner}</span>`;
}
const B = (cls = '') => `<span class="t bk ${cls}" aria-hidden="true"><img src="${tileBase}back.svg" alt="" draggable="false"></span>`;
/** 这局（打牌中按这局本身，没开局按房间设置）是不是无赖子版（RULES.md 7） */
const noWilds = () => (S.view?.game ? S.view.game.wilds === false : S.view?.wilds === false);
const sortTiles = (ids: number[], deKind: number) => ids.slice().sort((a, b) => {
  const ka = kindOf(a), kb = kindOf(b);
  const was = S.view?.game?.whiteAs ?? -1, key = (k: number) => (k === deKind ? -1 : k === 33 && was >= 0 ? was + 0.5 : k); // 白板顶替时排在它当的那张旁边
  const wa = key(ka), wb = key(kb);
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
  // 自己选了内置头像的先占上（老大 12-13：可以自选，两个人选同一个也照给）
  for (let i = 0; i < 4; i++) { const p = avPreset(seats[i]?.av); if (p) { taken.add(p); got[i] = p; } }
  // 再给电脑按性格配，再给真人按名字配
  for (const bots of [true, false]) {
    for (let i = 0; i < 4; i++) {
      const x = seats[i];
      if (!x || !!x.ai !== bots || got[i]) continue;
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
  // 上传的照片：加载不出来（删了、断网）就换回自动配的那张
  const up = avUpload(S.view?.seats?.[s]?.av);
  if (up) return `<img class="av" src="${avUploadSrc(up)}" data-fb="assets/avatar-${n}.webp" alt="">`;
  if (has(`avatar-${n}.webp`)) return `<img class="av" src="assets/avatar-${n}.webp" alt="">`;
  const x = S.view?.seats?.[s];
  const ch = x ? Array.from(seatName(x.name))[0] ?? '' : '';
  return `<span class="av av-txt" aria-hidden="true">${esc(ch)}</span>`;
}

// ---------- 布局尺寸（照设计稿 layout()） ----------
let meFixedUsed = 0;
/** 只量不跟牌宽缩放的部分。手牌和副露都由 layout 一次算完，避免把副露扣两遍。 */
function meFixed(): number {
  const me = document.querySelector<HTMLElement>('.me');
  if (!me || root.dataset.orient !== 'landscape') return 0;
  const cs = getComputedStyle(me), gap = parseFloat(cs.columnGap) || 0;
  let w = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 4;
  for (const c of me.children) {
    if (c.classList.contains('hand')) continue;
    const style = getComputedStyle(c);
    if (style.position === 'absolute') continue;
    w += gap + parseFloat(style.marginRight);
    if (!c.classList.contains('melds')) w += (c as HTMLElement).offsetWidth;
  }
  return w;
}
function layout() {
  // 尺寸按扣掉安全区后的宽高算（.scene 有 env(safe-area-*) 的 padding）；iPhone 横屏左右各 62pt，不扣手牌会被切掉（老大 12-12）
  const sa = safeInsets();
  const W = innerWidth - sa.l - sa.r, H = innerHeight - sa.t - sa.b;
  const portrait = innerHeight > innerWidth;
  // 同一局大多数状态只改变牌的内容。避免把相同属性重新写到根节点，触发全桌样式重算。
  const orient = portrait ? 'portrait' : 'landscape';
  if (root.dataset.orient !== orient) root.dataset.orient = orient;
  const compact = H < 520 ? '1' : '0', tight = !portrait && W < 1120 ? '1' : '0';
  if (root.dataset.compact !== compact) root.dataset.compact = compact;
  if (root.dataset.tight !== tight) root.dataset.tight = tight;
  // 安全区也算在内。窄横屏把对家挪到工具栏下方，局中不随碰杠次数跳行。
  const separate = !portrait && W < 1120 && !!S.view?.game;
  if (root.dataset.split !== String(+separate)) root.dataset.split = String(+separate);
  const ui = portrait ? 1 : clamp(1, H / 520, 1.5);
  const v: Record<string, number> = {};
  const g = S.view?.game;
  const P = g?.players?.[me()];
  const handN = P ? P.handCount : 16;
  let fullTr = 0;
  if (!portrait) {
    v.top = clamp(44, H * 0.075, 64);
    // 始终保留摸牌位和 .45 张的分隔。吃进来的横牌宽 4/3，副露牌间 1px、组间 4px。
    const base = handN % 3 === 2 ? handN - 1 : handN;
    const phone = compact === '1';
    // 高度充足的全面屏下角不在灵动岛所在的中段，底部留出圆角，顶栏、侧家仍避开整个安全区。
    const corner = phone && H >= 390 && sa.b >= 16;
    v.extraL = corner ? Math.max(0, sa.l - 24) : 0;
    v.extraR = corner ? Math.max(0, sa.r - 24) : 0;
    const gap = phone ? 1 : 2;
    let meldUnits = 0, meldGaps = 0;
    for (const [i, meld] of (P?.melds ?? []).entries()) {
      meldUnits += (meld.tiles.length + (meld.type === 'chi' ? 1 / 3 : 0)) * 0.72;
      meldGaps += meld.tiles.length - 1 + (i ? 4 : 0);
    }
    const fixed = meFixed() || 48 + 98 * ui;
    meFixedUsed = fixed;
    const space = W + v.extraL + v.extraR - fixed - meldGaps;
    const available = space - (base + 1) * gap;
    const one = Math.max(1, Math.min(available / (base + 1.45 + meldUnits), H * 0.125, 72));
    // 分排时副露保持原宽。手牌按最大张数平分，摸牌和占位符都留在第二排。
    const desired = one * handSize / 100;
    const room = available - one * meldUnits;
    const wrap = handSize > 100 && base > 1 && desired * (base + 1.45) > room + 1;
    const rows = wrap ? '2' : '1';
    if (root.dataset.handRows !== rows) root.dataset.handRows = rows;
    const cols = Math.ceil((base + 1) / 2);
    const twoRowCap = Math.max(one, (H - v.top - (separate ? 46 : 0) - 116) / 3.32);
    v.th = wrap ? Math.min(desired, twoRowCap, room / (cols + 0.5)) : Math.min(desired, H * 0.18);
    v.meldSize = Math.min(one, v.th) * 0.72;
    v.rackWidth = (cols + 0.5) * v.th + cols * gap + 1;
    v.bottom = v.th * (wrap ? 3.32 : 4 / 3 + 0.2) + (phone ? 10 : 16);
    v.side = clamp(96, W * 0.12, 210);
    v.toprow = separate ? Math.max(46, v.top) : 0;
    const midH = H - v.top - v.toprow - v.bottom;
    const frame = root.dataset.dir === 'b' ? 2.6 : 0;
    // 横屏上下牌河一行 12 张、两行；左右牌河一列 6 张（app.css 的 --rn / --cn），高度只要 12.2 张牌宽
    const trOf = (h: number) => Math.min((h - 14) / ((H < 520 ? 12.1 : 12.6) + frame), (W - 2 * v.side - 20) / (16.6 + frame), 56);
    // 我的名牌（和挨着它的聊天按钮、花）比底下一行高、往上伸：伸到牌桌底下那段让出来（meUp 由 render 后实测，见 meUpNow）
    const tr0 = fullTr = trOf(midH);
    bwFull = tr0 * 6 + 2 * (tr0 * (H < 520 ? 0.2 : 0.45) + 3 * tr0 * 4 / 3 + 6);
    v.tr = Math.max(tr0 * 0.55, trOf(midH - meUp)); // 最多让到原来的 55%，矮屏不会算出负的牌河
    v.meup = meUp;
    v.tm = Math.min(clamp(16, v.tr * 1.05, 40), (v.top - 10) * 0.75);
    v.actrow = 0;
  } else {
    if (root.dataset.handRows !== '1') root.dataset.handRows = '1';
    v.meup = 0;
    v.top = 44;
    // 竖屏保持每排九张，最大档也要给八个间隙和两侧留边。
    const normal = Math.min((W - 32) / 9.3, 60);
    v.th = Math.min(normal * handSize / 100, (W - 34) / 9, 66);
    v.side = clamp(40, W * 0.1, 96);
    const stacked = W <= 440;
    v.toprow = stacked ? 94 : 26 * 4 / 3 + 18;
    v.actrow = 84;
    v.bottom = 50 + 2 * v.th * (4 / 3 + 0.13) + v.th * 0.32 + 18;
    // 竖屏左右牌河一列 9 张、两列（app.css 的 --cn），宽度只要 12.2 张牌宽
    const midP = H - v.top - v.toprow - v.bottom;
    v.tr = Math.min((W - 2 * v.side - 14) / (12.6 + (root.dataset.dir === 'b' ? 2.6 : 0)), (midP - 14) / 15.4, 34);
    v.tm = clamp(16, v.tr * 1.05, 26);
    v.toprow = stacked ? 58 + v.tm * 4 / 3 : Math.max(48, v.tm * 4 / 3 + 18);
  }
  // 照 HANDOFF 第 3 节：牌河离中控台 d = 0.45×tr，矮横屏 0.2×tr
  v.board = v.tr * 6 + 2 * (v.tr * (!portrait && H < 520 ? 0.2 : 0.45) + 3 * v.tr * 4 / 3 + 6);
  const rd = v.tr * (!portrait && H < 520 ? 0.2 : 0.45);
  const sideCols = portrait ? 2 : 3, rows = portrait ? 3 : 2;
  v.bw = v.tr * 6 + 2 * (rd + sideCols * v.tr * 4 / 3 + 6);
  v.bh = v.tr * 6 + 2 * (rd + rows * v.tr * 4 / 3 + 6);
  if (!portrait && g) {
    // 盘心与手牌不跟着弃牌数跳动。早期只需一行，牌多后逐步缩小并向外换行。
    const count = Math.max(1, ...g.players.map((p: any) => p.discards.length));
    const height = H - v.top - v.toprow - v.bottom - meUp;
    const width = W - 2 * (v.side + 54);
    if (root.dataset.river === 'tidy') {
      const across = Math.min(12, count), down = Math.min(6, count);
      const bands = Math.ceil(count / across), stacks = Math.ceil(count / down);
      // 名牌、聊天按钮让位之前也算一次实际牌河宽度，不能再用固定的 14 张牌宽估算。
      const fit = (tr: number, h: number) => {
        const offset = tr * 2.275 + 7;
        const face = Math.min(
          tr * (1 + (root.dataset.handRows === '2' || tr < 16 ? 1.46 : 0.91) * Math.max(0, 1 - (count - 3) / 16)),
          ((h / 2 - offset - 3) / bands - 2) / 1.44,
          (h - 8) / down - 2,
          (width - 16 - 2 * across - 4 * stacks) / (across + 8 * stacks / 3),
          (width / 2 - offset - 2 * stacks) / (stacks * 4 / 3), 72);
        const w = Math.max(6, Math.floor(face * 10) / 10);
        const x = Math.max(offset, (across * (w + 2) - 1) / 2 + 4);
        return { w, x, offset, bw: 2 * (x + stacks * (w * 4 / 3 + 2)) };
      };
      const actual = fit(v.tr, height);
      bwFull = fit(fullTr, height + meUp).bw;
      v.riverFace = actual.w;
      v.riverSpan = across * (v.riverFace + 2) - 1;
      v.riverStack = down * (v.riverFace + 2) - 1;
      v.riverY = actual.offset;
      v.riverX = actual.x;
      v.bw = actual.bw;
      v.bh = Math.max(v.riverStack, 2 * (actual.offset + bands * (v.riverFace * 1.44 + 2)));
    } else {
      // 扇区多利用横屏左右空位，给写实模式开局的大牌留足旋转空间。
      v.bw = Math.max(v.bw, Math.min(width, 19 * v.tr));
      bwFull = Math.max(bwFull, Math.min(width, 19 * fullTr));
    }
  }
  boardTr = { w: v.bw / v.tr, h: v.bh / v.tr };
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
  const side = homeSide(lang, svg, { lang: t('langToggleAria'), rules: t('rules') }, lang === 'zh' ? '规则' : 'Rules');
  const acts = room
    ? `<div class="go-row"><button type="submit" class="btn primary go" data-act="join">${esc(t('join'))} ${room}</button>${side}</div>`
    : `<div class="go-row"><button type="submit" class="btn primary go" data-act="quick">${esc(t('quickStart'))}</button>${side}</div>
       <div class="join"><input id="code" data-keep inputmode="numeric" pattern="[0-9]*" maxlength="5" placeholder="${esc(t('roomCode'))}" aria-label="${esc(t('roomCode'))}"><button type="button" class="btn jade" data-act="join">${esc(t('join'))}</button></div>`;
  const title = esc(t('title'));
  const logo = lang === 'en' ? title.replace(/ (\S+)$/, ' <strong>$1</strong>') : title;
  const who = S.user
    ? `<button type="button" class="plate acct" data-act="me" aria-label="${esc(t('myRecord') + ' · ' + S.user.name)}" title="${esc(t('myRecord'))}"><b class="nm">${esc(S.user.name)}</b><span class="sc num">${S.user.score > 0 ? '+' : ''}${S.user.score}</span></button>`
    : `<button type="button" class="plate gname" data-act="renameOpen" aria-label="${esc(t('rename') + ' · ' + seatName(ensureName()))}" title="${esc(t('rename'))}"><b class="nm">${esc(seatName(ensureName()))}</b>${svg('edit')}</button><button type="button" class="btn ghost acct-in" data-act="acct" data-short="${esc(t('login'))}">${esc(t('acctEntry'))}</button>`;
  // 选游戏（DDZ.md 4.1）：麻将 / 斗地主。放在标题上面，不挤顶栏（顶栏竖屏已经放满）
  const games = `<nav class="games" aria-label="${esc(lang === 'zh' ? '选游戏' : 'Choose a game')}"><a href="/" aria-current="page"><img class="brand-mark" src="/mahjong.svg?v=tide" alt="">${esc(lang === 'zh' ? '麻将' : 'Mahjong')}</a><a href="/ddz">${esc(lang === 'zh' ? '斗地主' : 'Dou Dizhu')}</a></nav>`;
  const avBtn = `<button type="button" class="avpick" data-act="avatarOpen" aria-label="${esc(t('avatarPick'))}" title="${esc(t('avatarPick'))}"><img src="${esc(myAvSrc())}" alt=""></button>`;
  return `<div class="home coast"><div class="bar">${avBtn}${who}${ib('rule', t('rules'), 'rules')}${langBtn()}${refreshBtn()}</div>
    <div class="hero">${games}<h1 class="logo-h wordmark">${logo}</h1>
      <form class="acts" onsubmit="return false">
        ${acts}
      </form></div>${room ? '' : howtoCard(lang)}</div>`;
}

// ---------- 牌桌 ----------
function plate(s: number, turnSeats: number[], withFl = true): string {
  const x = S.view.seats[s];
  const p = posOf(s);
  const isMe = s === S.view.me;
  const muted = S.muted.has(s) ? `<i class="mutebadge" title="${esc(t('mutedBadge'))}" aria-label="${esc(t('mutedBadge'))}">${svg('mute')}</i>` : '';
  const w = windOf(s);
  const mark = lang === 'zh' ? windShort(w) : 'ESWN'[w];
  const dealer = s === dealerNow();
  const seatLabel = lang === 'en'
    ? (dealer ? `${mark} D · ${windWord(w)} · ${t('dealer')}` : windWord(w))
    : mark + (dealer ? ' ' + t('dealer') : '');
  const inner = `${avatar(s)}<i class="seal" aria-label="${esc(windWord(w))}">${mark}</i>${dealer ? ` <i class="dlr" title="${esc(t('dealer'))}" aria-label="${esc(t('dealer'))}">${lang === 'zh' ? '庄' : 'D'}</i>` : ''}${muted}`;
  const canThrow = !S.watch && !isMe && x;
  const av = canThrow
    ? `<button type="button" class="avw avb" data-act="emotePick" data-seat="${s}" aria-label="${esc(t('throwAt', { name: nameOf(s) }) + ' · ' + seatLabel)}" title="${esc(t('throwAt', { name: nameOf(s) }))}">${inner}</button>`
    : isMe && !S.watch && x
      ? `<button type="button" class="avw avme" data-act="avatarOpen" aria-label="${esc(t('avatarPick') + ' · ' + seatLabel)}" title="${esc(t('avatarPick'))}">${inner}</button>`
      : `<span class="avw">${inner}</span>`;
  const ting = S.view.game?.tenpai?.[s] && S.view.game?.phase !== 'over' ? `<i class="tingtag" title="${esc(t('tenpaiTip'))}" aria-label="${esc(t('tenpaiTip'))}">${esc(t('tenpai'))}</i>` : '';
  const tags = ting + plateStreak(S.view, s) + [x?.online === false ? t('offline') : '', x?.auto ? t('auto') : ''].filter(Boolean).map((z) => `<i class="tag">${esc(z)}</i>`).join('')
    + (!isMe && turnSeats.includes(s) && S.view.game?.phase === 'play' && !S.turnAt[s] ? '<i class="think" aria-hidden="true"><b></b><b></b><b></b></i>' : '')
    // 真人还剩几秒：全桌都看得见（老大 12-12），数字由 tick() 每半秒改
    + (S.turnAt[s] ? `<i class="tcd" data-cd="${s}" role="timer" aria-label="${esc(t('timeLeft'))}"></i>` : '');
  const nm = `${esc(nameOf(s))}${lang === 'en' ? ` <span class="en"><span class="wl">${windWord(w)}</span><span class="ws" aria-hidden="true">${'ESWN'[w]}</span></span>` : ''}`;
  const rename = t('rename') + ' · ' + nameOf(s) + (lang === 'en' ? ' ' + windWord(w) : '');
  return `<div class="plate${turnSeats.includes(s) ? ' turn' : ''}" data-seat="${p}">${av}
    <div class="pi"><span class="nm">${isMe && !S.watch ? `<button type="button" class="nmbtn" data-act="renameOpen" aria-label="${esc(rename)}" title="${esc(t('rename'))}">${nm}</button>` : `<span>${nm}</span>`}${withFl ? flowersOf(s) : ''}${tags}</span>
    <span class="sc ${(x?.score ?? 0) >= 0 ? 'pos' : 'neg'}" title="${esc(t('totalScore'))}"><small>${esc(t('tableScore'))}</small> ${fmt(x?.score ?? 0)}</span>${pubChip(s)}</div>${isMe && !S.watch ? chatBtn() : ''}</div>`;
}
/** 快捷语按钮：紧挨着自己的名牌（老大 12-12：原来在顶栏，每次要把手伸到屏幕顶上） */
const chatBtn = () => ib('chat', t('chat'), 'chat', `aria-expanded="${S.overlay === 'chat'}" data-chatb="1"`).replace('class="ib"', 'class="ib chatb"');
/** 明面牌点：亮出来的碰、明杠和花算出的点数（暗杠、手里暗刻不算） */
function pubChip(s: number): string {
  const g = S.view.game;
  const n = g && g.phase !== 'over' ? g.pub?.[s] ?? 0 : 0;
  if (!n) return '';
  const label = `${esc(t('pub'))} <b>${n}</b>`;
  if (!g.pubDetails?.[s]) return `<span class="pub">${label}</span>`;
  return `<button type="button" class="pub" data-act="tilePoints" data-v="${s}" aria-expanded="${S.pointSeat === s}" title="${esc(t('pubTip'))}" aria-label="${esc(nameOf(s) + ' · ' + t('pubHeading') + ' ' + n)}">${label}</button>`;
}

// 数字和算式都来自服务器同一次公开计分，绝不从手牌推算。
function pointPeek(): string {
  const g = S.view?.game, seat = S.pointSeat;
  const sc = g?.pubDetails?.[seat];
  if (S.overlay || !sc || S.view?.stage !== 'playing' || !g.pub?.[seat]) { S.pointSeat = -1; return ''; }
  const rows = sc.items.map((it: Item) => `<div><span>${esc(itemText(it))}</span><b>+${it.hu ?? 0}${it.fan ? ' · +' + it.fan + (lang === 'zh' ? ' 番' : ' Fan') : ''}</b></div>`).join('');
  const sum = sc.items.map((it: Item) => it.hu ?? 0).join(' + ');
  const round = sc.liezi ? t('capped') : sc.points !== sc.raw ? t('pubRound') : '';
  return `<section class="point-peek" aria-label="${esc(t('pubHeading'))}" data-key="point-peek">
    <header><strong>${esc(nameOf(seat))} · ${esc(t('pubHeading'))}</strong>${ib('close', t('close'), 'hidePoints')}</header>
    ${rows}<div class="point-eq">(${sum}) × ${2 ** sc.fan} = ${sc.raw}${round ? ` → ${sc.points}` : ''}</div>
    ${round ? `<small>${esc(round)}</small>` : ''}<p>${esc(t('pubNote'))}</p></section>`;
}
function placePoints() {
  const panel = $('.point-peek'), trigger = $(`[data-act=tilePoints][data-v="${S.pointSeat}"]`);
  if (!panel || !trigger) return;
  const r = trigger.getBoundingClientRect(), safe = safeInsets();
  const x = r.left + r.width / 2 - panel.offsetWidth / 2;
  const y = r.top > panel.offsetHeight + 12 ? r.top - panel.offsetHeight - 6 : r.bottom + 6;
  panel.style.left = clamp((safe.l + 8), x, innerWidth - panel.offsetWidth - (safe.r + 8)) + 'px';
  panel.style.top = clamp((safe.t + 8), y, innerHeight - panel.offsetHeight - (safe.b + 8)) + 'px';
}
/** 亮出的花：一张花牌 + 张数 */
function flowersOf(s: number): string {
  const g = S.view.game;
  if (!g || g.flowerKind < 0) return ''; // 13 张版没有花
  const n = g.players[s].flowers.length;
  const k = g.flowerKind;
  // 老大 12-13：小白板牌面 + 数字，0 张淡化；悬停 / 长按看「已亮白板 1 张（+4 胡 +1 番）」
  const lbl = flowerTip(n, k, lang, g.rules?.hu?.flower, g.rules?.fan?.flower);
  return `<span class="fl${n ? '' : ' zero'}" role="img" data-tip="${esc(lbl)}" title="${esc(lbl)}" aria-label="${esc(lbl)}">${T(k * 4, 'nod')}<b aria-hidden="true">×${n}</b></span>`;
}
// 亮出的牌组（老大 12-13）：吃按从小到大排，吃进来的那张横过来放（侧家本来就横着，那张就竖起来）；
// 碰、明杠照旧三四张一排；暗杠三张背面一张正面（别人看时服务器只给背面，局后才亮）
function meldsOf(s: number, rot = ''): string {
  const P = S.view.game.players[s];
  const turned = rot ? '' : 'sd';
  return P.melds.map((m: any) => {
    if (m.type === 'agang') {
      const ids: number[] = m.tiles;
      return `<div class="meld agang">${ids.map((id, i) => (i === 2 && id >= 0 ? T(id, `${rot} up`) : B(rot))).join('')}</div>`;
    }
    if (m.type === 'chi') {
      const ids = [...(m.tiles as number[])].sort((a, b) => a - b);
      const cl = m.claimed ?? -1;
      return `<div class="meld chi">${ids.map((id) => T(id, id === cl ? `${turned} took` : rot)).join('')}</div>`;
    }
    return `<div class="meld">${m.tiles.map((id: number) => T(id, rot)).join('')}</div>`;
  }).join('');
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
  const nat = root.dataset.river === 'nat';
  const riv = (p: Pos, cls: string) => {
    const s = seatAt(p);
    const d: number[] = g.players[s].discards;
    // 写实：每张牌按「房间号:局号:座位」和牌 id 算位置、角度（river-core.ts），DOM 顺序仍按出牌先后（读屏顺序不变）
    // 第二版：整张牌桌是一层，四家各占自己那一侧的扇区，顺着方位盘外沿铺成一圈（river-core.ts ring）
    const P = nat ? ring(d, `${S.view.code}:${S.view.handNo}:${s}`, p as Side, boardTr,
      root.dataset.orient === 'landscape' ? (root.dataset.handRows === '2' ? 2.12 : 1.72) : 1) : null;
    const tiles = d.map((id, i) => {
      const isLast = last && last.seat === s && i === d.length - 1;
      // 每家刚打的那张都点个小光点，全桌最新的一张再加箭头
      const recent = i === d.length - 1 && !isLast ? ' recent' : '';
      const html = T(id, `${cls}${isLast ? ' last' : ''}${recent}${isLast && claiming ? ' claim' : ''}`);
      const sp = P?.spots[i];
      return sp ? html.replace('<span ', `<span style="left:${(sp.x * 100).toFixed(2)}%;top:${(sp.y * 100).toFixed(2)}%;rotate:${sp.rot}deg" `) : html;
    }).join('');
    return { tiles, style: P ? ` style="--k:${P.k}"` : '' };
  };
  const rv = (p: Pos, cls: string) => { const r = riv(p, cls); return `<div class="river r-${p[0]}"${r.style}>${r.tiles}</div>`; };
  // 方位盘四边标风向，金边和中心印记指向当前出牌人
  const K: Record<Pos, string> = { bottom: 'pb', top: 'pt', left: 'pl', right: 'pr' };
  const ANG: Record<Pos, number> = { bottom: 180, top: 0, left: 270, right: 90 };
  const TW = (w: number) => (lang === 'en' ? 'ESWN'[w] : '東南西北'[w]);
  const winds = POS.map((p) => `<span class="dw ${K[p]}${turn.includes(seatAt(p)) ? ' on' : ''}">${TW(windOf(seatAt(p)))}</span>`).join('');
  const turnPos = POS.find((p) => seatAt(p) === g.turn) ?? 'bottom';
  const turnName = g.phase === 'play' ? windLabel(windOf(g.turn)) : '';
  return `<main class="mid"><div class="board">
    ${rv('top', '')}
    ${rv('left', 'sd')}
    ${rv('right', 'sd ccw')}
    ${rv('bottom', '')}
    <div class="dial"${turnName ? ` role="img" aria-label="${esc(t('turnOf', { wind: turnName }))}"` : ' aria-hidden="true"'}>
      <i class="dial-arc" style="--a:${ANG[turnPos]}deg"></i>${winds}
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
  const tw = myTurn ? dotMarks(S.view) : null; // 打了能听的牌头上一个金点（老大 12-12）；张张都能听就不点
  const one = (id: number, extra = '') => {
    const ok = myTurn && L.discard.includes(id);
    const m = ok && tw?.has(kindOf(id));
    return T(id, `${id === S.sel ? 'sel' : ''} ${extra} ${ok ? 'can' : ''}${m ? ' tw' : ''}`, myTurn ? t('discardAria', { tile: tileName(kindOf(id)) }) + (m ? t('twAria') : '') : undefined, m ? '<i class="twd" aria-hidden="true"></i>' : '');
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

/** 英文按钮小解释：[按钮下的短句, 悬停整句] */
const EN_HINT: Partial<Record<Key, [string, string]>> = {
  chi: ['make a run', 'Chow: take this tile to make a run (3 in a row)'],
  peng: ['3 of a kind', 'Pung: take this tile to make three of a kind'],
  gang: ['4 of a kind', 'Kong: make four of a kind'],
  hu: ['win the hand', 'Win: this tile completes your hand'],
};
function actions(): string {
  const g = S.view.game;
  if (S.watch || !g || g.phase === 'over' || S.overlay === 'dice') return '';
  // 超时进了托管：电脑替你打，一个大按钮收回来
  if (S.view.seats[S.view.me]?.auto) return `<div class="actions autobar" role="group"><span class="auto-note">${esc(t('autoNote'))}</span><div class="abw"><button type="button" class="ab primary unauto" data-act="unauto">${esc(t('unauto'))}</button></div></div>`;
  const L = g.legal;
  if (!L) return '';
  // 英文：吃碰杠胡按钮下面一句小解释（老大 12-13），悬停看整句；多种杠时那一行留给牌名
  const btn = (k: Key, act: string, primary = false, extra = '', label?: string, sub = '', pick = '') => {
    const h = lang === 'en' && !sub ? EN_HINT[k] : undefined;
    const tip = label ?? (h ? h[1] : t(k));
    return `<div class="abw"><button type="button" class="ab${primary ? ' primary' : ''}${k === 'pass' ? ' pass' : ''}${lang === 'en' ? ' ab-en' : ''}" data-act="${act}" ${extra} aria-label="${esc(label ?? t(k))}" title="${esc(tip)}"${h ? ` aria-description="${esc(h[1])}"` : ''}>${esc(t(k))}</button>${sub ? `<span class="en">${esc(sub)}</span>` : h ? `<span class="en hint" aria-hidden="true">${esc(h[0])}</span>` : ''}${pick}</div>`;
  };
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
  // 牌名换成牌面小图（老大 12-13：「上家打出 [六条]」）；图的 alt 是牌名，读屏照样读出「上家打出 六条」
  const noteTx = src && rel ? t(g.discard ? 'claimFrom' : 'robFrom', { who: t(rel as Key), tile: '\u0000' }).split('\u0000') : [];
  const note = src && rel ? `<div class="claim-note" role="status">${esc(noteTx[0] ?? '')}${T(src.tile, 'nod cn-t')}${esc(noteTx[1] ?? '')}</div>` : '';
  const parts = [
    C.chi.length ? btn('chi', 'chi', false, 'data-i="0"') : '',
    C.peng ? btn('peng', 'peng') : '',
    C.gang ? btn('gang', 'gang', false, `data-kind="${claimTile >= 0 ? kindOf(claimTile) : -1}"`) : '',
    C.hu ? btn('hu', 'hu', true) : '',
  ].join('');
  return `<div class="actions claim" role="group">${note}${parts}${btn('pass', 'pass')}${chiPick}</div>`;
}

/** 右上角两个开关：背景音乐、打牌声音（音效 + 配音），各管各的 */
function musicSlider(id: string): string {
  const value = audio.musicVolume();
  return `<div class="music-volume"><label for="${id}">${esc(t('musicVolume'))}</label>
    <input id="${id}" type="range" min="0" max="100" value="${value}" aria-valuetext="${value}%">
    <output for="${id}">${value}%</output></div>`;
}
let musicDismissed = false;
function soundBtns(): string {
  const m = audio.prefs.music, s = audio.prefs.sound;
  return `<div class="music-dock${musicDismissed ? ' dismissed' : ''}"><button type="button" class="ib snd${m ? ' on' : ''}" data-act="music" aria-pressed="${m}" aria-label="${esc(m ? t('musicOff') : t('musicOn'))}" aria-controls="music-pop">${svg(m ? 'music' : 'musicOff')}</button><div class="music-fly" id="music-pop">${musicSlider('music-quick')}</div></div>`
    + `<button type="button" class="ib snd${s ? ' on' : ''}" data-act="sound" aria-pressed="${s}" aria-label="${esc(s ? t('soundOff') : t('soundOn'))}" title="${esc(s ? t('soundOff') : t('soundOn'))}">${svg(s ? 'sound' : 'mute')}</button>`;
}
function header(turn: number[]): string {
  const v = S.view;
  const icons = S.watch
    ? `<div class="icons">${soundBtns()}${guideBtn()}${ib('gear', t('settings'), 'settings')}${refreshBtn()}${ib('exit', t('leaveWatch'), 'leave')}</div>`
    : `<div class="icons">${soundBtns()}${autoBtn()}${guideBtn()}${ib('gear', t('settings'), 'settings')}${refreshBtn()}${ib('exit', t('leave'), 'leave')}</div>`;
  const watchBadge = S.watch
    ? `<span class="watching" aria-label="${esc(t('watching') + ' · ' + t('watchers', { n: v.watchers }))}">${svg('eye')}${esc(t('watching'))}<b class="num">${v.watchers}</b></span>`
    : v.watchers > 0 ? `<span class="watching" title="${esc(t('watchers', { n: v.watchers }))}" aria-label="${esc(t('watchers', { n: v.watchers }))}">${svg('eye')}<b class="num">${v.watchers}</b></span>` : '';
  const g = v.game;
  const wall = g ? `<span class="wallc" title="${esc(t('wallTitle'))}" aria-label="${esc(t('wallAria', { n: g.wallLeft }))}">${svg('wall')}<b class="num">${g.wallLeft}</b></span>` : '';
  const deLbl = g ? t('wildIs', { tile: tileName(g.deKind) }) : '';
  const de = g && g.deKind >= 0 ? `<span class="dehd" title="${esc(deLbl)}" aria-label="${esc(deLbl)}">${T(g.deTile, 'nod')}<b>${lang === 'zh' ? '得<i>·</i>赖' : 'Wild'}</b></span>` : '';
  const room = `<div class="room"><b>${esc(fiveOn(v) ? fiveHandLabel(v) : t('hand', { n: Math.max(1, v.handNo) }))}</b><span class="vtag" title="${esc(t(v.tiles === 13 ? 'tiles_13' : 'tiles_16'))}">${esc(t('tilesTag', { n: v.tiles === 13 ? 13 : 16 }))}</span>${noWilds() ? `<span class="vtag nw">${esc(t('noWildsTag'))}</span>` : ''}${headerRengDan(v)}${de}<span class="code">${esc(t('room', { code: v.code }))}</span>${wall}${watchBadge}</div>`;
  if (root.dataset.orient === 'portrait' || root.dataset.split === '1') return `<header class="top">${room}${icons}</header>${v.game ? oppTop(turn) : ''}`;
  return `<header class="top">${room}${v.game ? oppTop(turn) : '<div class="spacer"></div>'}${icons}</header>`;
}

function tableView(): string {
  const v = S.view;
  const g = v.game;
  if (!g) return `<div class="bg">${ORN}</div><div class="scene">${header([])}</div>`;
  const turn: number[] = g.phase === 'play' ? [g.turn] : g.waiting ?? [];
  const hint = !S.watch && g.phase === 'play' && g.turn === v.me && S.sel < 0 && v.handNo <= 1 && S.overlay === '' && S.dismissed !== -2 && store('mj-hint-off') !== '1'
    ? `<div class="hint" role="status"><span>${esc(t('yourTurn'))}</span><button type="button" class="hint-x" data-act="hideHint" aria-label="${esc(t('hintOff'))}" title="${esc(t('hintOff'))}">${svg('close')}</button></div>` : '';
  // 有碰/胡/杠按钮的时候不放听牌条：这时候要看清按钮（找虫 12-13：条压住「上家打出东风」和碰胡按钮）
  const acts = actions();
  return `<div class="bg">${ORN}</div><div class="scene">${header(turn)}${oppSide('left', turn)}${oppSide('right', turn)}
    ${board(turn)}${meFooter(turn)}${hint}${S.watch || S.chiOpen || S.overlay || acts ? '' : tingBar(S.view, S.sel, T)}</div>${acts}`;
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
    const w = windWord((s - v.dealer + 4) % 4);
    if (!x) {
      return `<div class="seat-row empty" data-key="seat-${s}"><span class="wd">${esc(w)}</span><span class="who muted">${esc(host ? t('empty') : t('waitingJoin'))}</span>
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
    return `<div class="seat-row${s === v.me ? ' mine' : ''}${x.bot ? ' bot' : ''}" data-key="seat-${s}"><span class="wd">${esc(w)}</span>${avatar(s)}${s === v.me ? `<button type="button" class="who nmbtn" data-act="renameOpen" title="${esc(t('rename'))}">${esc(seatName(x.name))}</button>` : `<span class="who">${esc(seatName(x.name))}</span>`}${ren}${tags}${s === v.dealer ? `<i class="dlr" title="${esc(t('dealer'))}" aria-label="${esc(t('dealer'))}">${lang === 'zh' ? '庄' : 'D'}</i>` : ''}${ai ? `<span class="ai">${ai}</span>` : ''}${sitBtn(s)}</div>`;
  }).join('');
  const unlock = host && anyPaid
    ? v.aiUnlocked
      ? `<p class="muted ok">${esc(t('unlocked'))}</p>`
      : `<form class="unlock" onsubmit="return false"><input id="pass" data-keep type="password" autocomplete="off" placeholder="${esc(t('passcodePh'))}" aria-label="${esc(t('passcode'))}"><button type="submit" class="btn ghost sm" data-act="unlock"${($<HTMLInputElement>('#pass')?.value ?? '').trim() ? '' : ' disabled'}>${esc(t('unlock'))}</button></form>`
    : '';
  const share = (act: string, icon: string, label: string) =>
    `<button type="button" class="btn ghost sm" data-act="${act}" title="${esc(label)}" aria-label="${esc(label)}">${svg(icon)}${esc(label)}</button>`;
  const links = `<div class="links">${share('copyInvite', 'link', t('invite'))}${share('copyWatch', 'eye', t('watchLink'))}${qrButton()}</div>`;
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
  const canStart = host && inLobby;
  const fill = canStart && v.seats.includes(null);
  const roomCode = `<h2><span>${esc(t('room', { code: '' }))}</span>${esc(v.code)}</h2>${v.watchers ? `<span class="watching">${svg('eye')}<b class="num">${v.watchers}</b></span>` : ''}`;
  const start = `<button type="button" class="btn primary go" data-act="start">${esc(t('start'))}</button>
    ${fill ? `<span class="muted fill-note">${esc(t('emptyAuto'))}</span>` : ''}`;
  return `<div class="veil"><section class="sheet lobby${canStart ? ' hosting' : ''}" role="dialog" aria-label="${esc(t('seats'))}">
    <div class="sh-head">${canStart ? start : roomCode}
      <span class="head-icons">${inLobby ? '' : ib('close', t('close'), 'closeOverlay')}${inLobby ? ib('rule', t('rules'), 'rules') + langBtn() + refreshBtn() + ib('exit', t('leave'), 'leave') : ''}</span></div>
    <div class="lobby-body" data-keep-scroll="lobby:${esc(v.code)}">
      ${qrPanel(link(false), v.code)}
      <div class="seat-list">${canStart ? `<h3 class="seat-title">${fill ? `<span class="seat-ready">${esc(t('emptyAuto'))}</span>` : ''}<span>${esc(t('seatOptions'))}</span></h3>` : ''}${rows}</div>
      <div class="lobby-options">
        ${inLobby ? `<button type="button" class="theme-entry" data-act="themeSettings">${svg('gear')}<span>${esc(t('themeEntry'))}</span></button>` : ''}${tilesRow}${wildsRow}${paceRow}${fiveSeg(v, host && inLobby)}${unlock}</div>
    </div>
    <div class="sh-foot" data-key="lobby-foot">${canStart ? roomCode : ''}${links}${inLobby && !host ? `<span class="muted">${esc(t('waitHost'))}</span>` : ''}</div></section></div>`;
}

// ---------- 结算（页面在 settle.ts，老大 12-12 重做） ----------
initSettle({ S, me, windOf, nameOfSeat, avatar, T, sortTiles, ib, svg, langBtn, aiPanel, headExtra: settleStreakHead, footExtra: refreshBtn });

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
    flowerK >= 0 ? esc(t('diceFlower', { flower: tileName(flowerK) })) : (g.whiteAs ?? -1) >= 0 ? esc(whiteAsLabel(g.whiteAs)) : esc(t('diceNoFlower')),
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
    const src = `${tileBase}${code(k)}.svg`;
    return `<span class="t nod"><img src="${src}" alt="${esc(tileName(k))}" draggable="false">${labelHtml(k)}${wildAt.includes(i) ? '<i class="de" aria-hidden="true"></i>' : ''}</span>`;
  }).join('')}</span>`;
  const pages = tutorialPages(lang, row, S.view?.tiles === 13 ? 13 : 16, !noWilds());
  const i = Math.max(0, Math.min(S.tut, pages.length - 1));
  const p = pages[i];
  const last = i === pages.length - 1;
  const dots = pages.map((_, j) => `<i class="${j === i ? 'on' : ''}"></i>`).join('');
  return `<div class="veil"><section class="sheet tut" role="dialog" aria-modal="true" aria-labelledby="tut-t">
    <div class="sh-head"><h2 id="tut-t"><small>${esc(t('tutTitle'))} · ${i + 1}/${pages.length}</small>${esc(p.title)}</h2><span class="head-icons">${ib('close', t('close'), 'tutClose')}</span></div>
    <div class="tut-body" data-key="lesson-${i}">${p.body}</div>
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
    <td>${esc(t(x.won ? (x.zimo ? 'resZimo' : 'resWin') : 'resLose'))}${x.won ? ` <span class="muted num">${x.points}</span>` : ''}${histStreak(x)}</td>
    <td class="num ${x.net > 0 ? 'up' : x.net < 0 ? 'down' : ''}">${signed(x.net)}</td>
    <td class="mates">${x.mates.map((m: any) => `${esc(seatName(m.name))}${m.bot ? ` <i class="tag">${esc(t('botTag'))}</i>` : ''}`).join('、')}</td></tr>`).join('');
  const table = !h ? '' : h.total === 0 ? `<p class="muted">${esc(t('histEmpty'))}</p>`
    : `<div class="hist-wrap"><table class="rt hist"><thead><tr>${(['hTime', 'hRoom', 'hTiles', 'hSeat', 'hResult', 'hNet', 'hMates'] as Key[]).map((k) => `<th>${esc(t(k))}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
      ${h.pages > 1 ? `<div class="pager">${h.page > 1 ? ib('prev', t('pagePrev'), 'histPage', `data-v="${h.page - 1}"`) : ''}<span class="muted">${esc(t('pageOf', { p: h.page, n: h.pages }))}</span>${h.page < h.pages ? ib('next', t('pageNext'), 'histPage', `data-v="${h.page + 1}"`) : ''}</div>` : ''}`;
  return `<div class="veil"><section class="sheet record" role="dialog" aria-modal="true" aria-labelledby="me-t">
    <div class="sh-head"><h2 id="me-t"><small>${esc(t('myRecord'))}</small>${esc(u.name)}</h2><span class="head-icons">${ib('exit', t('logout'), 'logout')}${ib('close', t('close'), 'closeOverlay')}</span></div>
    <div class="me-body">
      <div class="stats">${stat('totalScore', signed(u.score))}${stat('statGames', u.games)}${stat('statWins', u.wins)}${stat('statZimo', u.zimo)}${stat('statBest', u.best)}${statBestStreak(u)}</div>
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
  S.meKnown = true;
  syncAv();
  if (!S.user && S.overlay === 'me') S.overlay = '';
}

/** 游客改名：首页、房间页、牌桌上点自己的名字（老大 12-12） */
// ---------- 头像（老大 12-13）----------
/** 我选的头像：登录了以账号为准（换设备也跟着），游客存在浏览器里 */
// 游客只认内置头像：退出登录后浏览器里留着的上传头像（u…）游客用不了
const myAv = (): string => (S.user ? S.user.av ?? '' : avPreset(store('mj-av')) ? store('mj-av')! : '');
/** 入座后把我选的头像报给房间（每条连接报一次；服务器拒了也不反复发）。登录状态没问清前不报 */
function syncAv() {
  const m = S.view;
  if (!m || S.screen !== 'room' || S.watch || m.me < 0 || !(S.meKnown || S.user)) return;
  const v = myAv();
  if ((m.seats?.[m.me]?.av ?? '') !== v && S.avSent !== v) { S.avSent = v; send({ t: 'avatar', v }); }
}
const hashAv = (name: string) => (Array.from(name).reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7) % 8) + 1;
function myAvSrc(): string {
  const av = myAv(), up = avUpload(av), p = avPreset(av);
  if (up) return avUploadSrc(up);
  return `assets/avatar-${p || hashAv(S.user?.name ?? ensureName())}.webp`;
}
function avatarSheet(): string {
  const cur = myAv();
  const cell = (v: string, img: string, label: string) =>
    `<button type="button" class="avc${cur === v ? ' on' : ''}" data-act="avatarSet" data-v="${v}" aria-pressed="${cur === v}" aria-label="${esc(label)}"${S.avBusy ? ' disabled' : ''}>${img}</button>`;
  const autoN = hashAv(S.user?.name ?? ensureName());
  const cells = [cell('', `<img src="assets/avatar-${autoN}.webp" alt=""><i class="avauto">${esc(t('avatarAuto'))}</i>`, t('avatarAuto'))];
  const up = avUpload(S.user?.av);
  if (up) cells.push(cell(S.user!.av, `<img src="${avUploadSrc(up)}" alt="">`, t('avatarMine')));
  for (let n = 1; n <= AV_N; n++) if (has(`avatar-${n}.webp`)) cells.push(cell(`p${n}`, `<img src="assets/avatar-${n}.webp" alt="" loading="lazy">`, t('avatarN', { n })));
  const upload = S.user
    ? `<label class="btn ghost avup${S.avBusy ? ' busy' : ''}">${svg('edit')}<span>${esc(S.avBusy ? t('avatarUploading') : t('avatarUpload'))}</span><input id="avfile" type="file" accept="image/*" hidden${S.avBusy ? ' disabled' : ''}></label>`
    : `<p class="avnote">${esc(t('avatarLoginToUpload'))}</p>`;
  return `<div class="veil"><section class="sheet avsheet" role="dialog" aria-modal="true" aria-labelledby="av-t">
    <div class="sh-head"><h2 id="av-t">${esc(t('avatarPick'))}</h2><span class="head-icons">${ib('close', t('close'), 'closeOverlay')}</span></div>
    <div class="avgrid" role="group" aria-label="${esc(t('avatarPick'))}">${cells.join('')}</div>
    <div class="avfoot">${upload}</div></section></div>`;
}
/** 选好了：游客存浏览器；登录的存进账号（服务器确认了才算）；在房间里就告诉全桌 */
async function setMyAv(v: string, user?: typeof S.user) {
  if (user) S.user = user;
  else if (S.user) {
    S.avBusy = true; render();
    const r = await authApi('avatar', { av: v });
    S.avBusy = false;
    if (!r.user) { toast(authErr(r)); render(); return; }
    S.user = r.user;
  }
  store('mj-av', v);
  if (S.screen === 'room' && S.view && S.view.me >= 0 && !S.watch) { S.avSent = v; send({ t: 'avatar', v }); }
  S.overlay = ''; toast(t('avatarSaved')); render();
}
async function uploadAv(file: File) {
  if (!S.user || S.avBusy) return;
  S.avBusy = true; render();
  let r: any;
  try {
    const blob = await shrinkPhoto(file);
    const res = await fetch('/api/auth/avatarImg', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob, credentials: 'same-origin' });
    r = await res.json().catch(() => ({ err: 'net' }));
  } catch (e) { r = { err: String((e as Error)?.message) === 'tooBig' ? 'badAvatar' : 'badPhoto' }; }
  S.avBusy = false;
  if (!r.user) { toast(authErr(r)); render(); return; }
  await setMyAv(r.user.av, r.user);
}
document.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  if (el?.id === 'avfile' && el.files?.[0]) { const f = el.files[0]; el.value = ''; void uploadAv(f); }
});
// 上传的照片加载失败：换回自动配的那张（不在 HTML 里写 onerror）
document.addEventListener('error', (e) => {
  const el = e.target as HTMLImageElement;
  if (el?.tagName === 'IMG' && el.classList.contains('zimo-art')) el.hidden = true;
  if (el?.tagName === 'IMG' && el.dataset.fb && el.src.indexOf(el.dataset.fb) < 0) el.src = el.dataset.fb;
}, true);

function renameSheet(): string {
  const cur = S.view && S.view.me >= 0 && !S.watch ? S.view.seats[S.view.me]?.name ?? '' : ensureName();
  return `<div class="veil"><section class="sheet rename" role="dialog" aria-modal="true" aria-labelledby="rn-t">
    <div class="sh-head"><h2 id="rn-t">${esc(t('rename'))}</h2><span class="head-icons">${ib('close', t('close'), 'closeOverlay')}</span></div>
    <form class="acct-form" onsubmit="return false">
      <label><span>${esc(t('renamePrompt'))}</span><input id="rn" data-keep maxlength="16" autocomplete="nickname" spellcheck="false" value="${esc(seatName(cur))}"></label>
      <p class="acct-err" role="alert">${esc(S.renErr)}</p>
      <button type="submit" class="btn primary go" data-act="renameGo"${S.renPending ? ' disabled' : ''}>${esc(t('renameSave'))}</button></form></section></div>`;
}
const renErrText = (code: string) => t((code === 'nameLen' && !S.user ? 'err_guestLen' : 'err_' + code) as Key, { m: 60 });

/** 自己点「托管」：打牌中、没在托管、不是观战才有（单人局不再自动托管，老大 12-12） */
function autoBtn(): string {
  const v = S.view;
  if (v?.game?.legal?.hu || (v?.game?.legal?.claim?.hu && !v.game.legal.responded)) return '';
  return v?.stage === 'playing' && v.game && v.game.phase !== 'over' && !S.watch && v.me >= 0 && !v.seats[v.me]?.auto ? ib('bot', t('autoOn'), 'autoOn') : '';
}
/** 选座换座按钮（局与局之间，老大 12-12）：空位「坐这里」，电脑「换到这」直接换，真人「换座」要对方同意 */
function sitBtn(s: number): string {
  const v = S.view;
  if (!v || v.stage === 'playing' || S.watch || v.me < 0) return '';
  if (s === v.me) {
    // 单人房第一局开局前：自己的座位「留在这」，点了算选定、开局不随机；选定后换成小标记（规则会话 12-14）
    if (v.seatPick === 'set') return `<i class="tag">${esc(t('seatSet'))}</i>`;
    if (v.seatPick !== 'open') return '';
    return `<button type="button" class="btn ghost sm sit" data-act="sit" data-seat="${s}" data-version="${v.seatVersion}" data-key="sit-${v.seatVersion}-${s}">${esc(t('stayHere'))}</button>`;
  }
  const x = v.seats[s];
  const q = v.swapReq;
  if (x && !x.bot) {
    if (!x.online) return '';
    if (q && q.from === v.me && q.to === s) return `<button type="button" class="btn ghost sm sit" disabled>${esc(t('swapWaiting'))}</button>`;
    return `<button type="button" class="btn ghost sm sit" data-act="sit" data-seat="${s}" data-version="${v.seatVersion}" data-key="sit-${v.seatVersion}-${s}"${q ? ' disabled' : ''}>${esc(t('swapAsk'))}</button>`;
  }
  return `<button type="button" class="btn ghost sm sit" data-act="sit" data-seat="${s}" data-version="${v.seatVersion}" data-key="sit-${v.seatVersion}-${s}">${esc(t(x ? 'sitBot' : 'sitHere'))}</button>`;
}
/** 被问换座：弹一张小卡，同意 / 拒绝，倒计时 30 秒 */
function swapAsk(): string {
  const v = S.view;
  const q = v?.swapReq;
  if (!q || q.to !== v.me || S.watch || S.status !== 'open' || v.stage === 'playing') return '';
  const wind = (seat: number) => windWord((seat - v.dealer + 4) % 4);
  const id = esc(q.id ?? '');
  return `<div class="swap-veil" data-key="swap-${id}">
    <section class="swapask" role="alertdialog" aria-modal="true" aria-labelledby="sw-t" aria-describedby="sw-winds">
      <div class="swap-head"><p id="sw-t">${esc(t('swapPrompt', { name: nameOfSeat(q.from) }))}</p>
        <span class="tcd" role="timer" aria-label="${esc(t('timeLeft'))}" data-swap="1"></span></div>
      <div id="sw-winds">${esc(t('you'))} · ${wind(q.to)} → ${wind(q.from)}</div>
      <div class="row"><button type="button" class="btn ghost" data-act="swapNo" data-request="${id}">${esc(t('swapNo'))}</button>
      <button type="button" class="btn primary" data-act="swapYes" data-request="${id}">${esc(t('swapYes'))}</button></div>
    </section></div>`;
}

let expiredSwap = '';
let beforeSwap: HTMLElement | null = null;
function syncSwapFocus(app: HTMLElement) {
  const modal = app.querySelector<HTMLElement>('.swap-veil');
  if (modal && !beforeSwap) beforeSwap = document.activeElement as HTMLElement;
  for (const child of app.children) {
    if (child instanceof HTMLElement && child !== modal) child.inert = !!modal;
  }
  if (modal && !modal.contains(document.activeElement)) {
    modal.querySelector<HTMLElement>('[data-act="swapNo"]')?.focus({ preventScroll: true });
  } else if (!modal && beforeSwap) {
    // morph 已撤掉背景的 inert。请求期间可能已经开局或换页。
    if (beforeSwap.isConnected) beforeSwap.focus({ preventScroll: true });
    beforeSwap = null;
  }
}
function answerSwap(el: HTMLElement, ok: boolean) {
  const id = el.dataset.request || undefined;
  if (!S.view?.swapReq || id !== S.view.swapReq.id || Date.now() >= S.swapAt) return;
  send({ t: 'swapAns', ok, id });
}
function rulesSheet(): string {
  return `<div class="veil"><section class="sheet rules" role="dialog" aria-label="${esc(t('rules'))}" data-keep-scroll="rules">
    <div class="sh-head"><h2>${esc(t('rules'))}</h2><span class="head-icons">${langBtn()}${ib('close', t('close'), 'closeOverlay')}</span></div>
    <div class="rules-body"><p><button type="button" class="btn ghost" data-act="tutOpen">${esc(t('tutOpen'))}</button></p>${lang === 'en' ? `<h2>${esc(t('legend'))}</h2>${legendHTML(!noWilds())}` : ''}${rulesHTML(S.view?.tiles === 13 ? 13 : 16, !noWilds())}</div></section></div>`;
}

// ---------- 快捷语 ----------
/** 准备页手选搭配后，开局先用这套，下一局才轮换。 */
function markPicked() {
  if (S.view?.stage === 'lobby') {
    pickedRoom = S.view.code;
    store('mj-theme-pick', pickedRoom);
  }
}
function selectSwatch(el: HTMLElement) {
  persistLook();
  markPicked();
  updateThemeNote();
  for (const button of el.closest('.set-panel')!.querySelectorAll(`button[data-act="${el.dataset.act}"]`)) {
    button.classList.toggle('on', button === el);
    button.setAttribute('aria-pressed', String(button === el));
  }
}

function settingsPanel(): string {
  const swatch = (k: typeof SKINS[number]) => `<button type="button" class="sw${root.dataset.skin === k ? ' on' : ''}" data-act="setSkin" data-v="${k}" aria-pressed="${root.dataset.skin === k}"><i class="chip chip-${k}" data-skin="${k}"></i><span>${esc(t(`skin_${k}`))}</span></button>`;
  const fins = FINS.map((f) => {
    return `<button type="button" class="fin${fin === f ? ' on' : ''}" data-act="setFin" data-v="${f}" aria-pressed="${fin === f}">
      <span class="fin-tiles" data-tiles="${f}" data-back="${MATCH[f]}">
        <span class="sample bk"><img src="${tileBase}back.svg" alt=""></span>
        <span class="sample"><img src="${tileBase}dr.svg" alt=""></span>
      </span><span>${esc(t(`fin_${f}`))}</span></button>`;
  }).join('');
  const backs = (['match', ...BACKS] as const).map(f => {
    const label = f === 'match' ? t('matchBack') : t(`back_${f}`);
    return `<button type="button" class="sw${back === f ? ' on' : ''}" data-act="setBack" data-v="${f}" aria-pressed="${back === f}">
      <i data-back="${f === 'match' ? MATCH[fin] : f}" aria-hidden="true"></i><span>${esc(label)}</span></button>`;
  }).join('');
  return `<section class="pop set-panel" data-keep-scroll="settings" role="dialog" aria-label="${esc(t('settings'))}"><div class="pop-head"><b>${esc(t('settings'))}</b>
    <label class="theme-switch"><span>${esc(t('themeRotate'))}</span><input type="checkbox" data-act="rotateThemes"${rotateThemes ? ' checked' : ''}></label>
    ${ib('close', t('close'), 'closeOverlay')}</div>
    <div class="set-body">
    <div class="hand-size"><h3 id="hand-size-label">${esc(t('setHandSize'))}</h3>
      <div class="segs" role="group" aria-labelledby="hand-size-label">${handSizes.map(k => `<button type="button" class="seg${handSize === handPresets[k] ? ' on' : ''}" data-act="setHandSize" data-v="${k}" aria-pressed="${handSize === handPresets[k]}">${esc(t(`handSize_${k}`))}</button>`).join('')}</div>
    </div>
    <div class="hand-custom"><label for="hand-zoom">${esc(t('handCustom'))}</label>
      <input type="range" id="hand-zoom" min="80" max="150" step="1" value="${handSize}">
      <output for="hand-zoom">${handSize}%</output></div>
    ${musicSlider('music-settings')}
    <div class="theme-row"><h3>${esc(t('setTable'))}</h3><span class="theme-next" role="status">${esc(themeNote())}</span></div><div class="sw-row scenes">${SCENES.map(swatch).join('')}</div>
    <div class="sw-row cloths">${CLOTHS.map(swatch).join('')}</div>
    <h3>${esc(t('setTiles'))}</h3><div class="fin-row">${fins}</div>
    <h3>${esc(t('setBack'))}</h3><div class="sw-row back-row">${backs}</div>
    <div class="looks">${lookControls()}</div>
    <h3>${esc(t('setRiver'))}</h3><div class="segs set-river" role="group" aria-label="${esc(t('setRiver'))}">${(['tidy', 'nat'] as const).map((k) => `<button type="button" class="seg${root.dataset.river === k ? ' on' : ''}" data-act="setRiver" data-v="${k}" aria-pressed="${root.dataset.river === k}">${esc(t(('river_' + k) as Key))}</button>`).join('')}</div>
    <h3>${esc(t('setLang'))}</h3><div class="set-lang">${langBtn()}</div>${tileLabelSetting()}
    <h3>${esc(t('setPlay'))}</h3>${autoBtn() ? `<div class="set-auto"><button type="button" class="btn ghost sm" data-act="autoOn">${svg('bot')}${esc(t('autoOn'))}</button></div>` : ''}${wildTipSetting()}${wishForm()}${refreshSetting()}</div></section>`;
}
/** 设置：牌面角标开关（英文默认开、中文默认关），英文再给一个打开牌面图例的入口 */
function tileLabelSetting(): string {
  return `<h3>${esc(t('setLabels'))}</h3><label class="set-check"><input type="checkbox" data-tlabel${labelsOn() ? ' checked' : ''}><span>${esc(t('showLabels'))}</span></label>`
    + (lang === 'en' ? `<div class="set-legend"><button type="button" class="btn ghost sm" data-act="legendOpen">${svg('help')}${esc(t('legend'))}</button></div>` : '');
}
/** 英文牌面图例弹窗：第一次进英文牌桌弹一次，设置和规则页里也能打开 */
function legendSheet(): string {
  return `<div class="veil"><section class="sheet legend-sheet" role="dialog" aria-label="${esc(t('legend'))}">
    <div class="sh-head"><h2>${esc(t('legend'))}</h2><span class="head-icons">${ib('close', t('close'), 'closeOverlay')}</span></div>
    ${legendHTML(!noWilds())}
    <div class="sh-foot"><label class="set-check"><input type="checkbox" data-legend-off${legendOff() ? ' checked' : ''}><span>${esc(t('noMoreLegend'))}</span></label><button type="button" class="btn primary" data-act="closeOverlay">${esc(t('gotIt'))}</button></div></section></div>`;
}
document.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  if (el?.matches?.('[data-tlabel]')) { setLabels(el.checked); render(); }
  else if (el?.matches?.('[data-legend-off]')) setLegendOff(el.checked);
});
function chatPanel(): string {
  return `<section class="pop chat-panel" aria-label="${esc(t('chat'))}"><div class="pop-head"><b>${esc(t('chat'))}</b>
    <span>${ib('close', t('close'), 'closeOverlay')}</span></div>
    <div class="pop-list">${QUICK_IDS.map((i) => `<button type="button" data-act="say" data-i="${i}">${esc(phrase(i))}</button>`).join('')}</div></section>`;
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
/** 快捷语面板从名牌旁的按钮往上展开：不挡手牌，也不挡手牌上方的「轮到你出牌」 */
function placeChat() {
  const p = $('.chat-panel') as HTMLElement | null;
  const btn = $('.chatb');
  if (!p || !btn) return;
  const r = btn.getBoundingClientRect();
  const hand = $('.me .hand')?.getBoundingClientRect();
  const cue = document.getElementById('turncue');
  const cr = cue && !cue.hidden && getComputedStyle(cue).display !== 'none' ? cue.getBoundingClientRect() : null;
  let bottom = Math.min(r.top, hand?.top ?? r.top) - 8; // 面板底边：在按钮和手牌上面
  const pw = Math.min(300, innerWidth - 16);
  const left = clamp(8, r.left, innerWidth - pw - 8);
  // 和提示条左右有重叠：面板整个放到提示条上面
  if (cr && left < cr.right && left + pw > cr.left) bottom = Math.min(bottom, cr.top - 8);
  // 吃碰胡杠、托管这些按钮也一样：左右重叠就放到它们上面（找虫二轮：竖屏面板盖住「吃」「过」）
  for (const b of document.querySelectorAll<HTMLElement>('.actions .ab, .actions .claim-note')) {
    const br = b.getBoundingClientRect();
    if (br.width && left < br.right && left + pw > br.left && br.top < bottom) bottom = Math.min(bottom, br.top - 8);
  }
  const top0 = Math.max(8, $('.top')?.getBoundingClientRect().bottom ?? 8);
  p.style.cssText = `top:auto;right:auto;left:${left}px;bottom:${innerHeight - bottom}px;width:${pw}px;max-height:${Math.max(120, Math.min(440, bottom - top0))}px`;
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
  if (S.view.stage === 'result') placeResultChat();
  setTimeout(() => b.classList.add('out'), 3200);
  setTimeout(() => b.remove(), 3800);
}

// 结算时桌上的头像已被遮住，接话移到底栏的空位，避开题字、胡牌和下一局。
// 五局赛结算（成绩单、分享、排名都在内容里）：只留最新一条，且只放底栏空隙；放不下就藏起来，声音早已放过，不受影响。
function placeResultChat() {
  const all = [...document.querySelectorAll<HTMLElement>('.bubble:not(.out)')];
  const foot = $('.settle .sh-foot');
  const series = fiveOn(S.view);
  const b = series ? all[all.length - 1] : all[0];
  if (!b || !foot) return;
  if (series) for (const o of all) if (o !== b) o.remove();
  b.style.display = '';
  if (series) b.style.left = '0px'; // 先放到最左再量：贴着右边时 fixed 的可用宽度变窄，会误判成文字溢出
  const left = foot.firstElementChild!.getBoundingClientRect().right;
  const right = foot.children[1]?.getBoundingClientRect().left ?? foot.getBoundingClientRect().right;
  const box = foot.getBoundingClientRect();
  const fits = right - left >= b.offsetWidth + 12;
  // 长英文会溢出气泡、底栏因提示换行（children[1] 已不是按钮）、底栏高度不够：藏起来，不压按钮
  if (series && (!fits || b.scrollWidth > b.clientWidth || b.offsetHeight > box.height || foot.querySelector('.five-skip-hint'))) { b.style.display = 'none'; return; }
  b.className = 'bubble result-chat';
  b.style.left = Math.round((fits ? left + right : innerWidth) / 2 - b.offsetWidth / 2) + 'px';
  b.style.top = Math.round(fits ? box.bottom - b.offsetHeight : box.top - b.offsetHeight - 5) + 'px';
}

function throwEmote(from: number, to: number, i: number) {
  const fa = avOf(from), ta = avOf(to);
  const e = EMOTES[i];
  if (!fa || !ta || !e) return;
  const id = e.id as GiftId;
  const a = center(fa), t = center(ta), s = fxSize(ta.getBoundingClientRect().width), ady = aimDy(id, t.y, s);
  const b = { x: t.x, y: t.y + ady };
  const wrap = document.createElement('div');
  wrap.innerHTML = emoteImg(i, 'fly');
  const el = wrap.firstElementChild as HTMLElement;
  document.body.appendChild(el);
  const dx = b.x - a.x, dy = b.y - a.y, lift = Math.min(160, Math.hypot(dx, dy) * 0.35);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frames = reduce ? [{ transform: `translate(${b.x}px, ${b.y}px) translate(-50%,-50%)` }]
    : Array.from({ length: 11 }, (_, k) => {
      const q = k / 10;
      // 杯子、乌云、爱心飞的时候不转（只轻轻摆），别的照旧翻滚
      const r = AIM[id].spin ? q * 540 : Math.sin(q * Math.PI * 2) * 10;
      return { transform: `translate(${a.x + dx * q}px, ${a.y + dy * q - lift * 4 * q * (1 - q)}px) translate(-50%,-50%) rotate(${r}deg) scale(${0.7 + 0.3 * q})` };
    });
  el.style.width = el.style.height = `${Math.round(s * 1.1)}px`;
  el.animate(frames, { duration: reduce ? 1 : 700, easing: 'cubic-bezier(.3,.1,.6,1)', fill: 'forwards' }).onfinish = () => {
    // 命中：各道具自己的动画 + 音效（giftfx.ts / giftsound.ts），结束后连飞过来的图一起删掉
    // 飞行中离桌（clearTableEffects 已把图摘掉）：动画照样跑完，这里不能再把命中层和音效加到首页上（找虫 12-13）
    if (!el.isConnected) return;
    giftHit(id, el, { x: t.x, y: t.y, s, dy: ady, av: ta, to }, reduce);
    giftSound(id);
  };
}
(window as any).__mjEmote = (from: number, to: number, i: number) => throwEmote(from, to, i); // 测试用：任意座位扔给任意座位
(window as any).__mjGiftSfx = (c: BaseAudioContext, out: AudioNode, i: number, t0: number) => { if (EMOTES[i]) giftSoundInto(c, out, EMOTES[i].id as GiftId, t0); }; // 录演示视频的声轨用

// ---------- 吃碰杠胡：牌桌中间大字横幅、亮牌弹一下、出牌飞进牌河 ----------
const CALL: Record<string, true> = { chi: true, peng: true, gang: true, agang: true, bgang: true };
const pend: { fly?: number; pop?: number; grab?: { html: string; r: DOMRect; w?: number; h?: number; rot?: number } } = {};
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** 收到新状态：找出这局里还没播过的事件（服务器给最近 6 个，带编号） */
function noteEvents(m: any) {
  const g = m.game;
  const key = handKey(m);
  const evs: any[] = g.evs ?? [];
  const top = evs.length ? evs[evs.length - 1].n ?? 0 : 0;
  if (S.evKey !== key) { S.evKey = key; S.evSeen = top; return; } // 中途进来的不补播
  const fresh = evs.filter((e) => (e.n ?? 0) > S.evSeen);
  S.evSeen = Math.max(S.evSeen, top);
  if (fresh.length > 4) return; // 切到后台很久回来，不一口气补播
  for (const e of fresh) {
    if (e.type === 'discard') {
      pend.fly = e.seat;
      audio.clack(e.seat === m.me ? 1 : 0.8);
      // 每张打出去的牌都念出来：「三万」
      if (e.tile >= 0) {
        const k = kindOf(e.tile);
        audio.say(lang, voiceOf(e.seat), 't-' + code(k), tileName(k), femaleSeat(e.seat));
      }
    }
    else if (CALL[e.type]) {
      pend.pop = e.seat;
      // 吃、碰、明杠拿走的是牌河里刚打的那张：记下它现在的位置，重画后让它飞进亮牌里（不然像是凭空没了）
      if ((e.type === 'chi' || e.type === 'peng' || e.type === 'gang') && !fresh.some((x) => x.type === 'discard')) {
        const last = $('.river .t.last');
        // 写实牌河的牌转了角度：外框比牌大，记下没转时的大小和角度，飞出去的那张照原样转着走
        if (last) { const el = last as HTMLElement, r = el.getBoundingClientRect(); pend.grab = { html: el.outerHTML, r, w: el.offsetWidth, h: el.offsetHeight, rot: parseFloat(el.style.rotate) || 0 }; }
      }
      callout(e.type, e.seat, g);
    }
    else if (e.type === 'hu') {
      callout(g.result?.how === 'zimo' ? 'zimo' : 'hu', e.seat, g);
      const sk = streakFx(g); // 连庄 / 破庄特效（src/client/streak.ts）
      S.holdSettle = Date.now() + Math.max(2300, sk);
      setTimeout(render, Math.max(2300, sk) + 50);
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
    + `<div class="co-who">${esc(t('diceFlash', { wind: windWord(windOf(g.dealer)), name: nameOf(g.dealer) }))}</div>`;
  document.body.appendChild(el);
  const b = $('.board');
  const c = b ? center(b) : { x: innerWidth / 2, y: innerHeight / 2 };
  el.style.left = c.x + 'px';
  el.style.top = c.y + 'px';
  setTimeout(() => el.classList.add('out'), 1500);
  setTimeout(() => el.remove(), 1850);
  for (let i = 0; i < 4; i++) setTimeout(() => { if (el.isConnected) audio.clack(0.45); }, i * 70);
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
    // 吃碰杠只喊一个词（老大 12-13）：被拿走的那张刚打出来时已经报过牌名，再念一遍很乱；接着那家打牌照常报牌名
    const parts = [{ key: CALL_KEY[type], text: word }];
    audio.sayMany(lang, voiceOf(seat), parts, femaleSeat(seat));
  }
}
(window as any).__mjCallout = (type: string, seat: number) => callout(type, seat, S.view.game); // 测试用
initStreakFx({ center: () => { const b = $('.board'); return b ? center(b) : { x: innerWidth / 2, y: innerHeight / 2 }; }, nameOf: (s) => `${windLabel(windOf(s))} · ${S.view?.played?.[s] ? seatName(S.view.played[s].name) : nameOf(s)}`, voiceOf: (s) => voiceOf(s), femaleSeat: (s) => femaleSeat(s), reduceMotion: () => reduceMotion() });
/** 整页重画以后再播：新出的牌从出牌人头像飞进牌河，新亮的牌弹一下 */
/** 出牌提示放在手牌上方，选中抬起的牌也不挡 */
function placeHint() {
  const h = $('.scene > .hint'), hand = $('.hand'), tb = $('.ting');
  if ((!h && !tb) || !hand) return;
  const r = hand.getBoundingClientRect();
  const th = (hand.querySelector('.t') as HTMLElement | null)?.getBoundingClientRect().height ?? 40;
  // 按 .scene（fixed inset:0）的框量，和 fixed 定位同一个坐标系；iOS 横着打开再转一圈后 visualViewport.offsetTop 是 -62，
  // 用 innerHeight 减会差 62pt，提示压到手牌上（模拟器实测）
  const sc = ($('.scene') ?? document.documentElement).getBoundingClientRect();
  const bottom = Math.max(8, sc.bottom - r.top + th * 0.3 + 10) + 'px';
  // 听牌条：贴着手牌左边、在抬起的牌上面；竖屏手牌上面还有一行名牌，放到名牌上面
  if (tb) {
    const row = root.dataset.orient === 'portrait' ? $('.me .row1') : null;
    const a = row ? row.getBoundingClientRect() : r;
    const left = Math.max(8, a.left - sc.left);
    tb.style.bottom = row ? Math.max(8, sc.bottom - a.top + 8) + 'px' : bottom;
    tb.style.left = left + 'px'; tb.style.maxWidth = Math.max(160, sc.width - left - 8) + 'px';
    fitTing(tb);
  }
  if (h) {
    // 放不下就先折成两行窄条再试；还是只能压到按钮、名牌或顶栏，就不显示（老大 12-14：568×320 英文整条顶到顶栏、盖住音乐音效）
    h.classList.remove('wrap'); h.hidden = false;
    h.style.bottom = bottom;
    if (root.dataset.handRows === '2') {
      // 两排大牌的上方是牌河，把新手提示放在左下空处，放不下就让出牌桌。
      const left = Math.max(safeInsets().l, ($('.me')?.getBoundingClientRect().left ?? 0)) + 6;
      const plate = $('.me > .plate')?.getBoundingClientRect();
      const width = r.left - left - 12;
      if (!plate || width < 145) { h.hidden = true; return; }
      h.classList.add('wrap');
      h.style.cssText = `left:${left}px;transform:none;max-width:${width}px;bottom:${sc.bottom - plate.top + 10}px`;
      if (h.getBoundingClientRect().top < r.top || !avoidControls(h, sc)) h.hidden = true;
      return;
    }
    // 开局大牌可能伸到提示条下面，优先让出牌面。左右空处都放不下再收起。
    if (root.dataset.orient === 'landscape') {
      const hr = h.getBoundingClientRect();
      const cards = [...document.querySelectorAll('.river .t')].map(el => el.getBoundingClientRect());
      if (cards.some(b => b.bottom > hr.top && b.left < hr.right && b.right > hr.left)) {
        const left = ($('.opp-left .cols')?.getBoundingClientRect().right ?? sc.left) + 8;
        const width = Math.min(...cards.filter(b => b.bottom > hr.top - 55).map(b => b.left)) - left - 10;
        if (width < 130) { h.hidden = true; return; }
        h.classList.add('wrap');
        h.style.cssText = `left:${left}px;transform:none;max-width:${width}px;bottom:${bottom}`;
      }
    }
    if (!avoidControls(h, sc) && root.dataset.orient === 'landscape') { h.classList.add('wrap'); h.style.bottom = bottom; if (!avoidControls(h, sc)) h.hidden = true; } // 竖屏照旧
  }
}
/** 提示条自动避让（12-13：390 竖屏英文提示条压住聊天按钮和自己的名牌，点不到）：压到名牌、按钮、可点的东西或听牌条，
 *  就挪到它们上面；最多挪 4 次（挪上去又碰到别的再挪） */
/** 往上让开按钮、名牌；让开了返回 true，最后还压着什么（或被顶进顶栏）返回 false */
function avoidControls(h: HTMLElement, sc: DOMRect): boolean {
  const big = sc.width * sc.height * 0.25;
  const els = [...document.querySelectorAll<HTMLElement>('.scene .plate, .scene button, .scene [data-act], .scene > .ting')]
    .filter((e) => !h.contains(e) && !e.closest('.hand') && e.offsetParent !== null)
    .map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.width * r.height < big);
  const topBar = document.querySelector('.scene > .top')?.getBoundingClientRect().bottom ?? sc.top;
  const clear = () => {
    const hr = h.getBoundingClientRect();
    return { hr, hit: els.filter((r) => r.left < hr.right - 1 && hr.left < r.right - 1 && r.top < hr.bottom - 1 && hr.top < r.bottom - 1) };
  };
  for (let k = 0; k < 4; k++) {
    const { hr, hit } = clear();
    if (!hit.length) return hr.top >= topBar - 1;
    // 往上让，但不超过牌桌顶（找虫 12-13：最多挪 4 次，没有上限会被顶出屏）
    h.style.bottom = Math.min(Math.max(8, sc.bottom - Math.min(...hit.map((r) => r.top)) + 6), Math.max(8, sc.height - hr.height - 8)) + 'px';
  }
  const { hr, hit } = clear();
  return !hit.length && hr.top >= topBar - 1;
}
/** 宽条压到自己牌河就从后往前收，收掉的算进「+N」，最少留一种（找虫 12-13：等 9 种的条盖住 12 张牌河里的 9 张） */
function fitTing(tb: HTMLElement) {
  const items = [...tb.querySelectorAll<HTMLElement>('.tw-i')];
  const more = tb.querySelector<HTMLElement>('.tw-more');
  const base = Number(more?.dataset.base ?? 0);
  const setMore = (n: number) => { if (more) { more.style.display = n > 0 ? '' : 'none'; more.textContent = '+' + n; } };
  items.forEach((x) => { x.style.display = ''; });
  setMore(base);
  const river = [...document.querySelectorAll('.river.r-b .t')].map((e) => e.getBoundingClientRect());
  const hit = () => { if (!river.length) return false; const b = tb.getBoundingClientRect(); return river.some((r) => r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom); };
  let n = items.length;
  const over = () => tb.scrollWidth > tb.clientWidth + 1; // 窄屏（iPhone SE 横屏）摆不下也收
  while (n > 1 && (hit() || over())) { items[--n].style.display = 'none'; setMore(base + items.length - n); }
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
      const gw = grab.w || grab.r.width, gHt = grab.h || grab.r.height;
      gh.style.cssText = `position:fixed;left:${grab.r.left + (grab.r.width - gw) / 2}px;top:${grab.r.top + (grab.r.height - gHt) / 2}px;width:${gw}px;height:${gHt}px;--w:${gh.classList.contains('sd') ? gHt : gw}px;rotate:${grab.rot ?? 0}deg;margin:0;z-index:55;pointer-events:none`;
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
    const nat = root.dataset.river === 'nat' && tileEl;
    if (nat) {
      // 写实：从出牌那一侧滑进来，冲过头一点再回弹停稳（约 360ms）。牌本身用 rotate 属性转了角度，
      // transform 是在转过的坐标里算的，所以位移要先反向转回去，才是屏幕上的方向
      const from = mine ? { x: mine.x, y: mine.y } : avOf(fly) ? center(avOf(fly)!) : null;
      if (from) {
        const b = center(tileEl), a = (-(parseFloat(tileEl.style.rotate) || 0) * Math.PI) / 180;
        const rot = (x: number, y: number) => `${(x * Math.cos(a) - y * Math.sin(a)).toFixed(1)}px, ${(x * Math.sin(a) + y * Math.cos(a)).toFixed(1)}px`;
        const dx = from.x - b.x, dy = from.y - b.y, len = Math.hypot(dx, dy) || 1, ox = (-dx / len) * 7, oy = (-dy / len) * 7;
        tileEl.animate([
          { transform: `translate(${rot(dx, dy)}) rotate(-10deg) scale(1.15)`, opacity: mine ? 1 : 0.4 },
          { transform: `translate(${rot(ox, oy)}) rotate(3deg) scale(1.02)`, opacity: 1, offset: 0.68 },
          { transform: `translate(${rot(-ox * 0.3, -oy * 0.3)}) rotate(-1deg)`, offset: 0.86 },
          { transform: 'none', opacity: 1 },
        ], { duration: 360, easing: 'cubic-bezier(.22,.75,.3,1)' });
      }
    }
    if (tileEl && mine && !nat) {
      // 自己打的：从手里那张的位置、原大小飞进牌河，落下时轻轻一弹
      const b = center(tileEl), w = tileEl.getBoundingClientRect().width || 1;
      tileEl.animate([
        { transform: `translate(${mine.x - b.x}px, ${mine.y - b.y}px) scale(${(mine.w / w).toFixed(2)})`, opacity: 1 },
        { transform: 'translate(0, 0) scale(1.12)', opacity: 1, offset: 0.75 },
        { transform: 'none', opacity: 1 },
      ], { duration: 340, easing: 'cubic-bezier(.25,.8,.3,1)' });
    }
    const from = mine || nat ? null : avOf(fly);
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
function playVoice(i: number, seat: number) {
  // 快捷语 22 句加电脑接话 3 句都有真人配音（12-13 补录）
  if (i >= VOICED_COUNT) return;
  audio.say(lang, voiceOf(seat), 'p' + i, phrase(i), femaleSeat(seat));
}
const CALL_KEY: Record<string, string> = { chi: 'chi', peng: 'peng', gang: 'gang', agang: 'gang', bgang: 'gang', hu: 'hu', zimo: 'zimo' };
(window as any).__mjPreload = () => preloadVoices(); // 测试用：再拉一遍配音
let prefetchTimer = 0;
function preloadVoices() {
  const seats = S.view?.seats ?? [];
  const vs = [...new Set([0, 1, 2, 3].filter((i) => seats[i]).map(voiceOf))];
  // 发牌后先让浏览器下载、解码手牌。中途需要的语音仍由 say() 立即拉取。
  const room = S.view?.code;
  const active = () => S.view?.code === room && S.view?.stage === 'playing' && lang === l && audio.prefs.sound;
  const rest = vs.flatMap((v) => Array.from({ length: 34 }, (_, k) => [v, 't-' + code(k)] as const));
  clearTimeout(prefetchTimer);
  const l = lang;
  const step = () => {
    if (!active()) return;
    const batch = rest.splice(0, 8);
    for (const [v, k] of batch) audio.preload(l, [v], [k]);
    if (rest.length) prefetchTimer = window.setTimeout(step, 400);
  };
  prefetchTimer = window.setTimeout(() => {
    if (!active()) return;
    audio.preload(l, vs, ['chi', 'peng', 'gang', 'hu', 'zimo']);
    prefetchTimer = window.setTimeout(step, 1200);
  }, 300);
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

/** 横着打开主屏幕图标时 iOS 在顶上让出一条（网页画不到）：提示竖过来再横回去。转好了自己消失（src/client/fit.ts） */
function fitHint(): string {
  if (!lostTopNow() || fitDismissed()) return '';
  return `<div class="fit-hint" role="status"><button type="button" class="fit-ic" data-act="fitOpen" aria-label="${esc(t('fitHint'))}" title="${esc(t('fitHint'))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="3" width="8" height="14" rx="1.6"/><path d="M19 13a7 7 0 0 1-5 6.6"/><path d="M15.5 21.5L14 19.6l2.2-1.2"/></svg></button><span>${esc(t('fitHint'))}</span><button type="button" class="hint-x" data-act="hideFit" aria-label="${esc(t('close'))}" title="${esc(t('close'))}">${svg('close')}</button></div>`;
}
/** 手机竖着拿：这游戏横屏玩，提示转过来（平板竖着也能玩，不拦） */
function phonePortrait() { return innerHeight > innerWidth && Math.min(innerWidth, innerHeight) < 600 && matchMedia('(pointer: coarse)').matches; }
function rotateSheet(): string {
  return `<div class="rotate" role="dialog" aria-modal="true" aria-labelledby="rot-t"><div class="rot-in">
    <svg class="rot-ph" viewBox="0 0 64 64" aria-hidden="true"><rect x="20" y="8" width="24" height="44" rx="5"/><path d="M48 40a18 18 0 0 1-14 14"/><path d="M38 50l-4 4 4 4"/></svg>
    <h2 id="rot-t">${esc(t('rotateTitle'))}</h2><p>${esc(t('rotateBody'))}</p>
    <button type="button" class="btn ghost" data-act="keepPortrait">${esc(t('rotateKeep'))}</button></div></div>`;
}
/** 关键一手：只在需要时把 sel 滚进结算 .st-body 的可视区（不动整页）；放不下就让上沿对齐 */
function hrReveal(sel: string) {
  const el = document.querySelector(sel), box = el?.closest<HTMLElement>('.st-body');
  if (!el || !box) return;
  const a = el.getBoundingClientRect(), b = box.getBoundingClientRect();
  if (a.top < b.top) box.scrollTop -= b.top - a.top;
  else if (a.bottom > b.bottom) box.scrollTop += Math.min(a.bottom - b.bottom, a.top - b.top);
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
  const restoreScroll = keepScroll();
  layout();
  const app = $('#app')!;
  let html = '';
  if (S.screen === 'home' || !S.view) {
    html = home() + fitHint() + (S.overlay === 'avatar' ? avatarSheet() : S.overlay === 'rename' ? renameSheet() : S.overlay === 'rules' ? rulesSheet() : S.overlay === 'tut' ? tutSheet() : S.overlay === 'acct' ? acctSheet() : S.overlay === 'me' ? meSheet() : '');
    // 点了开房/加入、第一份状态还没到就断了：也要提示正在重连，不然像没反应（dir3 12）
    if (S.screen === 'room' && S.conn && S.status !== 'open') html += `<div class="netbar" role="status">${esc(S.status !== 'connecting' ? t('err_noRoom') : S.conn.retrying ? t('reconnecting') : t('connecting'))}</div>`;
  } else {
    const v = S.view;
    // 第一次进英文牌桌：开打前（房间页、教程关掉之后）弹一次牌面图例。不在对局中弹：出牌有倒计时，挡着会误事。
    // 这个标签页只弹一次；勾了「Don't show again」就不再弹，设置里和规则页还能打开
    if (!S.overlay && !S.watch && v.stage === 'lobby' && legendDue()) { S.overlay = 'legend'; S.legendAuto = true; legendShown(); }
    html = tableView() + fitHint();
    // 五局赛的成绩单竖着也能看、能分享，不要求转横；回去打牌照旧提醒
    if (v.stage !== 'lobby' && phonePortrait() && !S.keepPortrait && !fiveReportShown(v)) html += rotateSheet();
    else if (S.overlay === 'rename') html += renameSheet();
    else if (S.overlay === 'avatar' && !S.watch) html += avatarSheet();
    else if (S.overlay === 'me' && S.user) html += meSheet();
    else if (S.overlay === 'tut') html += tutSheet();
    else if (S.overlay === 'rules') html += rulesSheet();
    else if (S.overlay === 'legend') html += legendSheet();
    else if (v.stage === 'lobby' || S.overlay === 'seats') html += seatsPanel();
    else if (S.overlay === 'dice' && v.game) html += diceSheet();
    else if (v.stage === 'result' && v.game?.result && Date.now() >= S.holdSettle) html += settleSheet();
    if (S.overlay === 'chat' && !S.watch) html += chatPanel();
    if (S.overlay === 'settings') html += settingsPanel();
    html += pointPeek();
    html += emotePick();
    html += swapAsk();
    if (S.status !== 'open') html += `<div class="netbar" role="status">${esc(S.status === 'connecting' ? t('reconnecting') : t('err_noRoom'))}</div>`;
    else if (S.queued) html += `<div class="netbar queue" role="status">${esc(t('queuedNote'))}</div>`;
  }
  // 增量更新，不整页重建（iPad 闪白，老大 12-12）
  morphHTML(app, html);
  if (S.overlay === 'settings') syncWish();
  if (S.view?.stage === 'result') placeResultChat();
  restore();
  restoreScroll();
  if (beforeSwap || S.view?.swapReq) syncSwapFocus(app);
  placeEmotePick();
  const measured = meFixed();
  if (measured && Math.abs(measured - meFixedUsed) > 1) layout(); // 名牌、花和副露变化时同一帧重算
  fitTopRow();
  fitSides();
  const up = meUpNow();
  if (Math.abs(up - meUp) > 1) { meUp = up; layout(); fitSides(); }
  placeFit();
  playPending();
  placeHint();
  tick();
  const tv = S.screen === 'home' ? null : S.view;
  const autoPlay = syncHand(tv, S.watch); // 吃碰高亮、预打（handplay.ts）
  syncCue(tv, S.watch, autoPlay); // 轮到你提示（turncue.ts）
  placeChat();
  if (S.pointSeat >= 0) placePoints();
}

/** 横屏左右两家（老大 12-14 第二、三张截图）：副露和暗牌放在名牌内侧（CSS 绝对定位，左家在名牌右边、右家在名牌左边）。
 * 这里实测：往下碰到我这一行（名牌、聊天、花、副露、手牌）就在它上面收住（--cb），往里碰到牌桌（牌河、方位盘）就整体缩小（--cs）。
 * 我的名牌比底下一行高、往上伸：矮屏让完以后左家那一列只剩不到 120px，就把我的名牌改成头像在左的横排，不再往上伸（meflat）。 */
function fitSides() {
  const land = root.dataset.orient === 'landscape';
  const fitOne = (side: HTMLElement) => {
    const cols = side.querySelector<HTMLElement>('.cols');
    if (!cols) return Infinity;
    cols.style.removeProperty('--cb'); cols.style.removeProperty('--cs');
    if (!land) return Infinity;
    const s = side.getBoundingClientRect(), left = side.classList.contains('opp-left');
    let floor = innerHeight - 4;
    for (let k = 0; k < 2; k++) { // 收矮以后副露会多分一列、变宽，再量一遍
      const c = cols.getBoundingClientRect();
      for (const el of document.querySelectorAll('.me > .plate, .me > .plate > *, .me > .fl, .me .t')) {
        const r = el.getBoundingClientRect();
        if (r.width && r.right > c.left - 2 && r.left < c.right + 2) floor = Math.min(floor, r.top - 4);
      }
      cols.style.setProperty('--cb', Math.max(6, Math.ceil(s.bottom - floor)) + 'px');
    }
    const board = $('.board')?.getBoundingClientRect(), c = cols.getBoundingClientRect();
    if (board && c.width) {
      const room = left ? board.left - 4 - c.left : c.right - (board.right + 4);
      // 矮屏副露换列后可能伸出 flex 容器，按最外侧那张牌的边界缩放。
      let extent = c.width;
      for (const tile of cols.querySelectorAll('.meld .t')) {
        const r = tile.getBoundingClientRect();
        extent = Math.max(extent, left ? r.right - c.left : c.right - r.left);
      }
      if (room < extent) cols.style.setProperty('--cs', String(Math.max(.4, room / extent).toFixed(3)));
    }
    return floor - c.top;
  };
  const sides = [...document.querySelectorAll<HTMLElement>('.opp-side')];
  const size = innerWidth + 'x' + innerHeight + '|' + (S.view?.code ?? '') + ':' + (S.view?.handNo ?? '') + ':' + S.screen; // 换尺寸、换局、换页面都重新量
  // 聊天按钮：名牌左边有空就挂在名牌左下角（原来挂右上角，往上伸进牌桌底边，874×402 牌河得为它让 60px）
  const me = $('.me'), mp = $('.me > .plate'), chat = $('.me > .plate > .chatb');
  delete root.dataset.chatl;
  me?.style.removeProperty('padding-left');
  if (land && me && mp && chat) {
    const room = mp.getBoundingClientRect().left - me.getBoundingClientRect().left - safeInsets().l;
    if (room >= chat.getBoundingClientRect().width + 8) root.dataset.chatl = '1';
    const lp = $('.opp-left .plate')?.getBoundingClientRect(), c = chat.getBoundingClientRect(); // 挂过去压到左家名牌（Safari 带地址栏那么矮）就还挂右上角
    if (lp && lp.right > c.left && lp.left < c.right && lp.bottom > c.top - 2) delete root.dataset.chatl;
  }
  if (root.dataset.meflat === '1' && meFlatAt !== size) { delete root.dataset.meflat; layout(); } // 换了尺寸（转回全屏）先按竖排重新量
  const room = Math.min(...sides.map(fitOne));
  if (land && root.dataset.meflat !== '1' && room < 120) { root.dataset.meflat = '1'; meFlatAt = size; layout(); sides.forEach(fitOne); }
  // 左家名牌比中间一行高、往下伸（568×320 名牌底 255、我名牌顶 247）：我这一行整体往右让开
  const lp = $('.opp-left .plate');
  if (land && me && mp && lp) {
    const a = lp.getBoundingClientRect(), b = mp.getBoundingClientRect();
    const d = a.right + 4 - b.left;
    if (d > 0 && a.bottom > b.top - 2) me.style.paddingLeft = (parseFloat(getComputedStyle(me).paddingLeft) + 2 * d).toFixed(0) + 'px';
  }
}
let meFlatAt = '';
let meUp = 0, bwFull = 0;
/** 横屏我这一行往上伸进中间一行多少（只算跟牌桌左右重叠的名牌、聊天、花）；牌桌按没让之前的宽算，不会让完变窄又量成不重叠来回跳 */
function meUpNow() {
  const mid = $('.mid');
  if (root.dataset.orient !== 'landscape' || !mid || !S.view?.game) return 0;
  const m = mid.getBoundingClientRect(), cx = (m.left + m.right) / 2, l = cx - bwFull / 2 - 4, r = cx + bwFull / 2 + 4;
  let up = 0;
  for (const el of document.querySelectorAll('.me > .plate, .me > .plate > .chatb, .me > .fl')) {
    const b = el.getBoundingClientRect();
    if (b.width && b.right > l && b.left < r) up = Math.max(up, m.bottom - b.top + 4);
  }
  return Math.ceil(up);
}

/** 「竖过来再横回去」提示：放进顶栏左边房间信息和右边按钮之间的空当，不盖按钮、名牌；放不下整句就收成一个小图标（点开看整句）；6 秒后自己收起 */
let fitOpenAt = 0, fitScreen = '', fitUser = false;
function placeFit() {
  const h = $('.fit-hint') as HTMLElement | null;
  if (!h) return;
  if (!fitOpenAt || fitScreen !== S.screen) { fitOpenAt = Date.now(); fitScreen = S.screen; } // 进牌桌重新给 6 秒
  const room = $('.top .room'), icons = [...document.querySelectorAll<HTMLElement>('.top .icons > *')].filter((e) => e.offsetParent !== null);
  // 首页（顶栏左边头像名牌、右边登录和图标按钮）：放进按钮之间最宽的空当（12-14 主屏幕会话实测 874×340 居中那条压住「登录 / 注册」）
  const homeBtns = room ? [] : [...document.querySelectorAll<HTMLElement>('.home > .bar button, .home > .bar a, .home > .bar [data-act]')]
    .filter((e) => e.offsetParent !== null && !h.contains(e)).map((e) => e.getBoundingClientRect()).filter((b) => b.width).sort((a, b) => a.left - b.left);
  if (!(room && icons.length) && homeBtns.length < 2) { h.removeAttribute('style'); h.classList.remove('mini', 'two', 'drop'); return; }
  const mini = Date.now() - fitOpenAt > 6000;
  if (mini) fitUser = false;
  h.classList.remove('drop');
  h.classList.toggle('mini', mini);
  if (mini) h.classList.remove('two');
  let lo: number, hi: number, top: number, bot: number;
  if (room && icons.length) {
    const rr = room.getBoundingClientRect();
    lo = rr.right + 8; hi = Math.min(...icons.map((e) => e.getBoundingClientRect().left)) - 8; top = rr.top; bot = rr.bottom;
  } else {
    let x = homeBtns[0].right; lo = hi = x;
    for (const b of homeBtns.slice(1)) { if (b.left - x > hi - lo) { lo = x; hi = b.left; } x = Math.max(x, b.right); }
    lo += 8; hi -= 8;
    top = Math.min(...homeBtns.map((b) => b.top)); bot = Math.max(...homeBtns.map((b) => b.bottom));
  }
  // 顶栏这一条里别的东西（对家名牌、头像、庄标）也让开：取不碰它们的最宽一段
  const blocks = [...document.querySelectorAll<HTMLElement>('.top .opp-top .plate, .top .opp-top .avb, .top .opp-top .seal, .top .opp-top .dlr, .top .opp-top .backs, .top .opp-top .melds')]
    .map((e) => e.getBoundingClientRect()).filter((b) => b.width && b.bottom > top && b.top < bot && b.right > lo && b.left < hi)
    .sort((a, b) => a.left - b.left);
  let best: [number, number] = [lo, lo], x = lo;
  for (const b of blocks) { if (b.left - 6 - x > best[1] - best[0]) best = [x, b.left - 6]; x = Math.max(x, b.right + 6); }
  if (hi - x > best[1] - best[0]) best = [x, hi];
  const w = best[1] - best[0];
  h.style.cssText = `top:${top.toFixed(1)}px;height:${(bot - top).toFixed(1)}px;left:${best[0].toFixed(1)}px;transform:none;max-width:${Math.max(0, w).toFixed(1)}px`;
  if (mini) return;
  // 一行放不下（字被截）就两行小字；还截就收成小图标（叉的 44px 点按区是透明伪元素，不算）
  const span = h.querySelector('span')!;
  h.classList.remove('two');
  if (span.scrollWidth > span.clientWidth + 1) h.classList.add('two');
  if (span.scrollWidth > span.clientWidth + 1 || span.scrollHeight > span.clientHeight + 1 || span.clientWidth < 60) {
    h.classList.remove('two');
    if (fitUser) dropFit(h); else h.classList.add('mini');
  }
}
/** 空当太窄（568×320）又是本人点了图标：在顶栏下面弹一条完整的提示，往下让开名牌、按钮；6 秒后照旧收回顶栏空当成小图标（规则会话 12-14） */
function dropFit(h: HTMLElement) {
  const sa = safeInsets(), bar = ($('.scene > .top') ?? $('.home > .bar'))?.getBoundingClientRect();
  h.classList.add('drop');
  h.style.cssText = `top:${((bar?.bottom ?? 44) + 6).toFixed(1)}px;left:50%;transform:translateX(-50%);max-width:${Math.min(440, innerWidth - sa.l - sa.r - 24)}px`;
  const big = innerWidth * innerHeight * 0.25;
  for (let i = 0; i < 5; i++) {
    const r = h.getBoundingClientRect();
    const hit = [...document.querySelectorAll<HTMLElement>('.scene .plate, button, a, input, [data-act]')]
      .filter((e) => !h.contains(e) && !e.closest('.hand') && e.offsetParent !== null).map((e) => e.getBoundingClientRect())
      .filter((b) => b.width > 0 && b.width * b.height < big && b.left < r.right && r.left < b.right && b.top < r.bottom && r.top < b.bottom);
    if (!hit.length) break;
    h.style.top = (Math.max(...hit.map((b) => b.bottom)) + 6).toFixed(1) + 'px';
  }
}
setInterval(() => { const h = $('.fit-hint'); if (h && !h.classList.contains('mini') && fitOpenAt && Date.now() - fitOpenAt > 6000) placeFit(); }, 1000);

/** 先叠暗牌，再按整排实际宽度等比缩小牌。横放的吃牌、四张杠和只剩一张手牌都要算。 */
function fitTopRow() {
  const box = $('.opp-top');
  if (!box) return;
  const backs = box.querySelector<HTMLElement>('.backs')!;
  const melds = box.querySelector<HTMLElement>('.melds')!;
  const plate = box.querySelector<HTMLElement>('.plate')!;
  box.style.removeProperty('--tm');
  backs.classList.remove('squeeze');
  backs.style.removeProperty('--topov');
  const style = getComputedStyle(box);
  const room = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
    - parseFloat(style.columnGap) - 12
    - (style.flexWrap === 'wrap' ? 0 : parseFloat(style.columnGap) + plate.getBoundingClientRect().width);
  const hand = backs.getBoundingClientRect().width;
  const open = melds.getBoundingClientRect().width;
  if (hand + open <= room) return;
  const width = parseFloat(style.getPropertyValue('--tm'));
  const steps = Math.max(0, backs.childElementCount - 1);
  const gap = parseFloat(getComputedStyle(backs).columnGap);
  const step = steps ? Math.max(width * .22, (room - open - width) / steps) : 0;
  // 组内、组间的间距固定，只有牌本身参与缩放。
  const spaces = Math.max(0, melds.childElementCount - 1) * parseFloat(getComputedStyle(melds).columnGap)
    + melds.querySelectorAll('.t + .t').length;
  const minimum = open - spaces + (hand ? width : 0) + steps * step;
  const scale = Math.min(1, (room - spaces) / Math.max(1, minimum));
  if (scale < 1) box.style.setProperty('--tm', (width * scale).toFixed(2) + 'px');
  if (steps) {
    backs.style.setProperty('--topov', ((step - width) * scale - gap).toFixed(2) + 'px');
    backs.classList.add('squeeze');
  }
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
  if (sw && S.swapAt) {
    const left = Math.max(0, Math.ceil((S.swapAt - now) / 1000));
    sw.textContent = String(left);
    if (!left) {
      // 收不到超时广播也不能让弹层一直锁住牌桌。
      expiredSwap = S.view.swapReq?.id ?? '';
      S.view.swapReq = null;
      S.swapAt = 0;
      render();
      return;
    }
  }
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
// 桌外的动画节点不随 #app 重绘消失。离桌、换房和被移出都要清理。
function clearTableEffects() {
  lastNextAt = -Infinity;
  reviewReset(); // 换房、离桌、被移出：关键一手记录一并清掉
  clearTimeout(toastTimer);
  document.getElementById('toast')?.remove();
  clearTimeout(diceTimer);
  clearTimeout(prefetchTimer);
  wildTipEnd(null);
  clearStreakFx();
  audio.cancelVoice();
  S.holdSettle = 0;
  document.querySelectorAll('body > :is(.bubble, .callout, .fly, .gfx, .grab, .wildtip, #voidbar)').forEach(el => el.remove());
}

function connect(room: string, watch: boolean) {
  S.conn?.close();
  clearTableEffects();
  S.watch = watch;
  S.screen = 'room';
  S.view = null;
  // 换房间：静音、表情选择、选中的牌、吃牌选择都是上一个房间的，清掉
  S.muted = new Set<number>(); S.emoteAt = -1; S.sel = -1; S.chiOpen = false;
  if (S.overlay === 'chat' || S.overlay === 'seats' || S.overlay === 'dice') S.overlay = '';
  const name = store('mj-name');
  S.avSent = '\u0000'; // 新连接：头像要重新报
  S.conn = new Conn(room, (): Record<string, string> => (watch ? { watch: '1' } : { pid, name: store('mj-name') || name }), onMsg, (st) => {
    S.status = st;
    if (st !== 'open') reviewFail(); // 断线：发出去了没有不确定的那一手不记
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
  // 房间号是斗地主的房间：去斗地主页面（DDZ.md 4.1）
  if (m.t === 'state' && m.game === 'ddz') { location.replace('/ddz?room=' + encodeURIComponent(m.code) + (S.watch && !S.queued ? '&watch=1' : '')); return; } // 排队的人过去接着排，不变纯观战（复审 25-1）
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
    const key = handKey(m);
    const changedHand = !prev || handKey(prev) !== key;
    if (changedHand || prev.stage !== m.stage) closeQr();
    S.view = m;
    reviewState(m, S.watch); // 关键一手复盘：服务器确认的出牌才记（hand-review-core.ts）
    if (prev?.stage === 'lobby' && m.stage !== 'lobby' && S.overlay === 'settings') S.overlay = '';
    // 局中开着设置或快捷语时转入结算：让出比分与下一局按钮。
    if (prev?.stage === 'playing' && m.stage === 'result' && (S.overlay === 'settings' || S.overlay === 'chat')) S.overlay = '';
    // 入座后把我选的头像报给房间（每条连接报一次；服务器拒了也不反复发）
    syncAv();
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
    if (g && (!prev?.game || changedHand || (prev.stage !== 'playing' && m.stage === 'playing'))) {
      S.sel = -1; S.chiOpen = false; S.dismissed = -1;
    }
    // 起手满贯有可能直接收到结算帧；新坐下等下一局的人不算参加过这一局。
    if (g && !S.watch && m.me >= 0 && (m.stage === 'playing' ||
      (m.stage === 'result' && prev?.code === m.code && changedHand && m.played?.[m.me]?.currentSeat === m.me))) enterTheme(m);
    if (g && m.stage === 'playing') {
      // 亲眼看着换局的（上一条是准备、结算或上一局）一定放；中途重连进来的只在还没人出牌时放
      const sawSwitch = !!prev && prev.code === m.code && (prev.stage !== 'playing' || changedHand);
      const fresh = g.players.every((p: any) => p.discards.length === 0 && p.melds.length === 0);
      // 已经出牌就让出桌心，尤其是手机双排切换时，旧骰子位置会压住新牌。
      if (!fresh) {
        clearTimeout(diceTimer);
        $('.callout.k-dice')?.remove();
      }
      if (S.diceKey !== key) {
        S.diceKey = key;
        // 不再弹掷骰窗口挡着（老大：点了下一局就直接开打），只在牌桌中间闪一下骰子
        if (sawSwitch || fresh) {
          clearTimeout(diceTimer);
          diceTimer = window.setTimeout(() => {
            if (S.view?.stage === 'playing' && S.diceKey === key) diceFlash(g);
          }, 60);
          preloadVoices();
          wildIntro(m, (id) => T(id, 'nod'));
        }
      }
    }
    if (g) noteEvents(m);
    wildTipEnd(m);
    if (S.overlay === 'dice' && (!g || m.stage !== 'playing')) S.overlay = '';
    if (S.overlay === 'seats' && m.stage === 'playing') S.overlay = '';
    // 自动弹的图例还开着、房主已经开打：收起来，别挡着出牌倒计时（从设置里主动打开的不收）
    if (S.overlay === 'legend' && S.legendAuto && m.stage === 'playing') S.overlay = '';
    if (S.overlay !== 'legend') S.legendAuto = false;
    if (g) {
      const myTurn = g.phase === 'play' && g.turn === m.me;
      if (!myTurn) S.sel = -1;
      if (g.phase !== 'claim' && g.phase !== 'robkong') S.chiOpen = false;
      S.deadlineAt = g.deadline ? Date.now() + g.deadline : 0;
      S.turnAt = [0, 1, 2, 3].map((i) => (g.turnLeft?.[i] ? Date.now() + g.turnLeft[i] : 0));
      if (S.sel >= 0 && !g.legal?.discard?.includes(S.sel)) S.sel = -1;
    } else { S.deadlineAt = 0; S.turnAt = [0, 0, 0, 0]; }
    S.voidAt = m.voidLeft ? Date.now() + m.voidLeft : 0;
    if (m.swapReq && (m.swapReq.left <= 0 || m.swapReq.id === expiredSwap)) m.swapReq = null;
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
    if (!Number.isInteger(m.p) || m.p >= MEMORY_FIRST) return; // 记忆句只走 memory 消息
    const txt = phrase(m.p);
    if (!txt) return;
    bubble(m.seat, txt);
    playVoice(m.p, m.seat);
  } else if (m.t === 'memory') {
    // 上局记忆：无声，只出气泡
    if (S.muted.has(m.seat)) return;
    if (!Number.isInteger(m.p) || m.p < MEMORY_FIRST) return;
    const txt = phrase(m.p);
    if (txt) bubble(m.seat, txt);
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
    reviewFail(); // 这一手被服务器拒了：不记
    // 打牌被拒（比如刚好超时）：手里先藏起来的那张放回来
    document.querySelectorAll('.hand .t.going').forEach((x) => x.classList.remove('going'));
    if (m.code === 'noroom' || m.code === 'full' || m.msg === 'left') {
      S.conn?.close();
      S.conn = null;
      clearTableEffects();
      S.view = null;
      S.screen = 'home';
      history.replaceState(null, '', location.pathname + (S.urlLang ? '?lang=' + S.urlLang : ''));
      render();
    }
    // 房间不存在等错误要在收起上一桌的提醒之后再显示。
    toast(m.msg === 'wildBan' ? wildBanText() : errText(m.msg));
  }
}
// 自动胡 12-14 取消（老大）：能胡必须自己点「胡」；老玩家本地存的开关清掉，不再起作用
try { localStorage.removeItem('mj-auto-hu'); } catch { /* 隐私模式读写会抛 */ }
let diceTimer: number | undefined;
let lastNextAt = -Infinity;
let fiveIsBusy = false;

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

function discard(id: number, queued = false) {
  // 断线发不出去：牌留在手里、照样能点，只提示在重连（dir3 07）
  if (!send({ t: 'act', a: { type: 'discard', tile: id } })) return;
  reviewSend(S.view, S.watch, id, queued); // 预打（queued）不记；其余等服务器确认才记
  noteDiscard();
  S.sel = -1;
  // 手里那张立刻收起来，不等服务器回话（不重画整页，免得一抖）
  const el = $(`.hand .t[data-id="${id}"]`);
  if (el) el.classList.add('going');
}

/** 规则是从首页「规则」大按钮打开的：关掉时焦点还给它 */
let rulesFromHome = false;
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
      // 当游客时选过内置头像、账号里还没有：带进账号（先选头像再注册的不会被打回自动）
      const local = store('mj-av') ?? '';
      if (!r.user.av && avPreset(local)) void authApi('avatar', { av: local }).then((x) => { if (x.user && S.user?.name === x.user.name) { S.user = x.user; render(); } });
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
  avatarOpen() { S.overlay = 'avatar'; S.emoteAt = -1; render(); },
  avatarSet(el) { void setMyAv(el.dataset.v ?? ''); },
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
    if (S.view?.stage === 'playing') preloadVoices();
    render();
  },
  rules() { clearRuleLight(); S.overlay = 'rules'; S.emoteAt = -1; render(); },
  homeRules(el) { ACTS.rules(el); rulesFromHome = true; },
  homeLang(el) { ACTS.lang(el); $<HTMLElement>('.home [data-act="homeLang"]')?.focus({ preventScroll: true }); },
  legendOpen() { S.overlay = 'legend'; S.legendAuto = false; S.emoteAt = -1; render(); },
  // 结算页点番名、胡数项：打开规则跳到那一条并高亮（老大 12-12）
  ruleAt(el) { wantRule(el.dataset.v ?? ''); S.overlay = 'rules'; S.emoteAt = -1; render(); },
  stToggle(el) { toggleSeat(Number(el.dataset.v)); render(); },
  closeOverlay() {
    const wasSettings = S.overlay === 'settings', wasHomeRules = S.overlay === 'rules' && rulesFromHome;
    rulesFromHome = false;
    if (S.overlay === 'seats') closeQr();
    S.overlay = ''; S.emoteAt = -1; S.chiOpen = false;
    render();
    if (wasSettings) $(S.view?.stage === 'lobby' ? '[data-act="themeSettings"]' : '.top [data-act="settings"]')?.focus({ preventScroll: true });
    if (wasHomeRules) $<HTMLElement>('.home [data-act="homeRules"]')?.focus({ preventScroll: true });
  },
  seats() { S.overlay = 'seats'; render(); },
  chat() { S.overlay = S.overlay === 'chat' ? '' : 'chat'; S.emoteAt = -1; render(); },
  sound() { audio.unlock(); audio.setSound(!audio.prefs.sound); render(); if (audio.prefs.sound) { audio.clack(); if (S.view?.game) preloadVoices(); } },
  tilePoints(el) {
    const seat = Number(el.dataset.v);
    S.pointSeat = S.pointSeat === seat ? -1 : seat;
    render();
  },
  hidePoints() {
    const seat = S.pointSeat;
    S.pointSeat = -1;
    render();
    $(`[data-act=tilePoints][data-v="${seat}"]`)?.focus({preventScroll:true});
  },
  music() { audio.unlock(); audio.setMusic(!audio.prefs.music); render(); },
  keepPortrait() { S.keepPortrait = true; render(); },
  tutOff() { S.tutOff = !S.tutOff; render(); },
  tutNext() { S.tut++; render(); },
  tutPrev() { S.tut = Math.max(0, S.tut - 1); render(); },
  tutOpen() { S.tut = 0; S.overlay = 'tut'; render(); },
  tutClose() { store('mj-tut-off', S.tutOff ? '1' : '0'); S.overlay = ''; render(); },
  saveLook() {
    const look = currentLook(), id = lookId(look);
    const sets = favorites.sets.filter(s => lookId(s) !== id);
    if (sets.length === favorites.sets.length) sets.push(look);
    saveFavorites({ sets, only: favorites.only && !!sets.length });
  },
  showLooks() {
    looksOpen = !looksOpen;
    updateThemeNote();
    if (looksOpen) $('.set-panel')?.scrollTo({ top: 0 });
  },
  onlyLooks(el) {
    saveFavorites({ ...favorites, only: (el as HTMLInputElement).checked });
  },
  useLook(el) {
    const set = favorites.sets.find(s => lookId(s) === el.dataset.v);
    if (!set) return;
    applyLook(set);
    markPicked();
    render();
  },
  removeLook(el) {
    const sets = favorites.sets.filter(s => lookId(s) !== el.dataset.v);
    saveFavorites({ sets, only: favorites.only && !!sets.length });
    $<HTMLElement>('[data-act=saveLook]')?.focus({ preventScroll: true });
  },
  themeSettings() {
    looksOpen = false;
    S.overlay = 'settings';
    render();
    $('.set-panel [data-act="closeOverlay"]')?.focus({ preventScroll: true });
  },
  rotateThemes(el) {
    rotateThemes = (el as HTMLInputElement).checked;
    store('mj-rotate-themes', rotateThemes ? '1' : '0');
    updateThemeNote();
  },
  sendWish() { void sendWish(); },
  settings() {
    looksOpen = false;
    // 牌局没有变化，单独挂上设置；服务端下一帧仍由 morphHTML 统一更新。
    if (S.view?.stage === 'playing' && !S.overlay && S.emoteAt < 0 && !drag && !renderLater) {
      S.overlay = 'settings';
      $('.scene .hint')?.remove();
      $('.scene .ting')?.remove();
      $('#app')!.insertAdjacentHTML('beforeend', settingsPanel());
      syncWish();
    } else {
      S.overlay = S.overlay === 'settings' ? '' : 'settings';
      S.emoteAt = -1;
      render();
    }
    $('.set-panel [data-act="closeOverlay"]')?.focus({ preventScroll: true });
  },
  setHandSize(el) {
    const next = readHandSize(el.dataset.v);
    if (next === handSize) return;
    handSize = next;
    store('mj-hand-size', el.dataset.v);
    render();
  },
  setRiver(el) { const v = el.dataset.v === 'nat' ? 'nat' : 'tidy'; root.dataset.river = v; store('mj-river', v); render(); },
  setSkin(el) {
    const v = el.dataset.v!;
    if (!(SKINS as readonly string[]).includes(v) || v === root.dataset.skin) return;
    root.dataset.skin = v;
    selectSwatch(el);
  },
  setFin(el) {
    const v = FINS.find(f => f === el.dataset.v);
    if (!v || v === fin) return;
    fin = v;
    applyFinish();
    selectSwatch(el);
    const auto = document.querySelector<HTMLElement>('[data-act=setBack][data-v=match] i');
    if (auto) auto.dataset.back = MATCH[v];
  },
  setBack(el) {
    const v = el.dataset.v === 'match' ? 'match' : BACKS.find(b => b === el.dataset.v);
    if (!v || v === back) return;
    back = v;
    applyFinish();
    selectSwatch(el);
  },
  hrToggle() { reviewToggle(); render(); hrReveal('.hr.open'); },
  hrPick(el) { reviewPick(Number(el.dataset.v)); render(); hrReveal('.hr-cmp'); },
  hrBack() { reviewBack(); render(); (document.querySelector('.hr-t.played') as HTMLElement | null)?.focus({ preventScroll: true }); },
  hideHint() { store('mj-hint-off', '1'); $('.scene > .hint')?.remove(); },
  hideFit() { dismissFit(); $('.fit-hint')?.remove(); },
  fitOpen() { fitOpenAt = Date.now(); fitUser = true; placeFit(); },
  unauto() { send({ t: 'unauto' }); },
  autoOn() { send({ t: 'auto' }); },
  sit(el) { send({ t: 'sit', seat: Number(el.dataset.seat), version: Number(el.dataset.version) }); },
  swapYes(el) { answerSwap(el, true); },
  swapNo(el) { answerSwap(el, false); },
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
    closeQr();
    if (!S.watch) send({ t: 'leave' });
    S.conn?.close();
    S.conn = null;
    clearTableEffects();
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
    passInput();
  },
  copyInvite() { copy(link(false)); },
  copyWatch() { copy(link(true)); },
  qrToggle() { toggleQr(); render(); },
  refresh() { void refreshNow(); },
  start() { send({ t: 'start' }); },
  next(el) {
    const v = S.view;
    // 连点第二下时，另一局起手满贯的结算页可能已显示在同一位置。
    const now = performance.now();
    if (v?.stage !== 'result' || now - lastNextAt < 400) return;
    // 「不等离线」：点的那个按钮必须是显示着 skip、此刻状态也还是 skip，且已出现够久；否则只当没点（重画），不发 skipOffline
    const foot = fiveFoot(v);
    const skip = el?.dataset?.skip === '1';
    if (skip !== (foot.kind === 'skip')) { render(); return; }
    if (skip ? !fiveSkipArmed() : v.ready[v.me]) return;
    if (send(skip ? { t: 'next', gid: v.gid, skipOffline: true } : { t: 'next', gid: v.gid })) lastNextAt = now;
  },
  // 五局赛：只有房主在开局前能选（服务器也会拦）；没有 five 字段的旧服务器发了也无妨
  five(el) { if (S.view?.host && S.view.stage === 'lobby') send({ t: 'five', v: el.dataset.v === '1' }); },
  fiveBoard() { toggleFive('board'); render(); },
  fiveRaw() {
    toggleFive('raw'); render();
    const btn = $<HTMLElement>('.settle [data-act="fiveRaw"]');
    btn?.focus({ preventScroll: true });
    // 展开：原结算第一行滚到可见；收起：回到战报最上面
    const body = $<HTMLElement>('.settle .st-body');
    const first = btn?.getAttribute('aria-expanded') === 'true' ? $<HTMLElement>('.settle .five-report + *') : null;
    if (body) body.scrollTop = first ? first.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop : 0;
  },
  // 分享、复制必须由这一下点击直接触发（浏览器要求用户手势），不自动分享；取消不提示
  shareFive() {
    const f = S.view?.five;
    if (!fiveOn(S.view) || !f?.rows?.some((r: any) => r.mine) || S.watch || fiveIsBusy) return; // 观战、没有本人：不能分享
    fiveIsBusy = true; fiveBusy(true);
    const p = shareFive(f, lang);
    render();
    void p.then((r) => { if (r !== 'cancelled') toast(t(r === 'shared' ? 'fiveShared' : r === 'downloaded' ? 'fiveSaved' : r === 'copied' ? 'fiveCopied' : 'fiveShareFail')); }, () => toast(t('fiveShareFail')))
      .finally(() => { fiveIsBusy = false; fiveBusy(false); render(); });
  },
  copyFive() {
    const f = S.view?.five;
    if (!fiveOn(S.view) || !f?.rows?.some((r: any) => r.mine) || S.watch || fiveIsBusy) return;
    fiveIsBusy = true; fiveBusy(true);
    const p = copyFive(f, lang);
    render();
    void p.then((ok) => toast(t(ok ? 'fiveCopied' : 'fiveCopyFail')), () => toast(t('fiveCopyFail')))
      .finally(() => { fiveIsBusy = false; fiveBusy(false); render(); });
  },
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
  if (!g.legal.discard.includes(id)) return isWildBan(g, id) ? 'wildBan' : 'chiBan';
  return null;
}
function tryDiscard(id: number, el?: HTMLElement | null): boolean {
  const err = canDiscard(id);
  if (err) {
    toast(err === 'wildBan' ? wildBanText() : errText(err));
    el?.classList.remove('shake'); void el?.offsetWidth; el?.classList.add('shake');
    return false;
  }
  discard(id);
  return true;
}
function selectTile(id: number) {
  // 得（赖子）不能打：点它也不选中，抖一下提示（RULES.md 1）
  if (isWildBan(S.view?.game, id)) { tryDiscard(id, $(`.hand .t[data-id="${id}"]`)); return; }
  S.sel = S.sel === id ? -1 : id;
  // 点选只影响选中态和听牌提示，不重建牌河、动作、名牌。取消选择时恢复首次提示。
  if (S.sel < 0 || renderLater) { render(); return; }
  $('.hand .sel')?.classList.remove('sel');
  $(`.hand .t[data-id="${id}"]`)?.classList.add('sel');
  $('.scene .hint')?.remove();
  $('.scene .ting')?.remove();
  if (!S.watch && !S.chiOpen && !S.overlay && !$('.actions')) {
    const html = tingBar(S.view, S.sel, T);
    if (html) { $('.scene')?.insertAdjacentHTML('beforeend', html); placeHint(); }
  }
}

let lastTap = { id: -1, at: 0, key: '' };
/** 两下点击要在同一个牌局时刻（同一局、同一步、轮到同一人）才算双击：别人回合点的一下不能和自己回合的一下凑成双击（dir3 08） */
const tapKey = () => { const g = S.view?.game; return g ? `${handKey(S.view)}:${g.seq}:${g.phase}:${g.turn}` : ''; };
interface Drag { id: number; x0: number; y0: number; el: HTMLElement; ghost: HTMLElement | null; th: number; over: boolean; pointer: number; vy: number; lt: number; ly: number; long?: boolean }
/** 长按 0.5 秒、手指不动：没轮到自己时设成预打（handplay.ts） */
let lpTimer = 0;
const LONG_PRESS = 500;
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
  clearTimeout(lpTimer);
  const d0 = drag;
  lpTimer = window.setTimeout(() => { if (drag === d0 && !d0.ghost && longPressTile(d0.id)) d0.long = true; }, LONG_PRESS);
});
document.addEventListener('pointermove', (e) => {
  const d = drag;
  if (!d || e.pointerId !== d.pointer) return;
  // 鼠标在窗口外松开收不到 pointerup：按键已经松了就当拖拽取消
  if (e.pointerType === 'mouse' && e.buttons === 0) { cancelDrag(); return; }
  const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
  if (!d.ghost) {
    if (Math.hypot(dx, dy) < DRAG_START) return;
    clearTimeout(lpTimer);
    if (d.long) return; // 已经长按设了预打：再动也不拖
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
  clearTimeout(lpTimer);
  if (d.long) { endDrag(); lastTap = { id: -1, at: 0, key: '' }; return; }
  if (d.ghost) {
    let over = e.type === 'pointerup' && overDrop(d, e.clientX, e.clientY);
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
    // 没轮到自己时拖出去松手：设成下轮必打（预打），不打
    if (over && canDiscard(d.id) === 'notYourTurn' && dropTile(d.id)) over = false;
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
  // 吃碰阶段直接点手里的牌选吃法（handplay.ts）
  if (claimTap(d.id)) { lastTap = { id: -1, at: 0, key: '' }; return; }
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
  clearTimeout(lpTimer);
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

const CLOSE_ON_VEIL = new Set(['rules', 'tut', 'acct', 'me', 'rename', 'legend']);
document.addEventListener('click', (e) => {
  const target = e.target as Element;
  if (S.pointSeat >= 0 && !target.closest('.point-peek,[data-act=tilePoints]')) {
    S.pointSeat = -1;
    $('.point-peek')?.remove();
    $('[data-act=tilePoints][aria-expanded=true]')?.setAttribute('aria-expanded','false');
  }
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
document.addEventListener('pointerout', e => {
  const dock = (e.target as Element).closest('.music-dock');
  if (dock && e.pointerType === 'mouse' && !e.buttons && !dock.contains(e.relatedTarget as Node | null) &&
      dock.contains(document.activeElement) && !document.activeElement?.matches(':focus-visible')) {
    (document.activeElement as HTMLElement).blur();
  }
});
// Esc 收起音量条，下一次指针进入或键盘重新聚焦时允许打开。
for (const event of ['pointerover','focusin']) document.addEventListener(event, e => {
  const dock = (e.target as Element).closest('.music-dock.dismissed');
  if (dock && !dock.contains((e as FocusEvent).relatedTarget as Node | null)) {
    musicDismissed = false;
    dock.classList.remove('dismissed');
  }
});
document.addEventListener('keydown', (e) => {
  const el = e.target as HTMLElement;
  const modal = document.querySelector<HTMLElement>('.swapask');
  if (modal) {
    const no = modal.querySelector<HTMLButtonElement>('[data-act="swapNo"]')!;
    const yes = modal.querySelector<HTMLButtonElement>('[data-act="swapYes"]')!;
    if (e.key === 'Escape') { e.preventDefault(); answerSwap(no, false); }
    if (e.key === 'Tab') { e.preventDefault(); (el === no ? yes : no).focus(); }
    return;
  }
  if (e.isComposing) return;
  if (e.key === 'Escape' && document.querySelector('.lobby .qrbox')) {
    e.preventDefault();
    closeQr();
    render();
    document.querySelector<HTMLElement>('.lobby [data-act="qrToggle"]')?.focus({ preventScroll: true });
    return;
  }
  if (e.repeat && (e.key === 'Enter' || e.key === ' ') && !el.matches('input,textarea,select')) {
    e.preventDefault();
    return;
  }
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
  if (e.key === 'Escape' && S.pointSeat >= 0) { ACTS.hidePoints(el); return; }
  if (e.key === 'Escape' && el.closest('.music-dock')) {
    $('[data-act=music]')?.focus();
    musicDismissed = true;
    el.closest('.music-dock')?.classList.add('dismissed');
    return;
  }
  if (e.key === 'Escape' && (S.overlay || S.emoteAt >= 0) && S.overlay !== 'dice') ACTS.closeOverlay(el);
  if (e.key === 'Enter' && el.id === 'code') { e.preventDefault(); ACTS.join(el); }
  if (e.key === 'Enter' && el.id === 'pass') { e.preventDefault(); ACTS.unlock(el); }
});
// 口令框空着时「解锁」是真禁用（灰），输了字才变成能点的样子（老大 12-13）
function passInput() {
  const i = $<HTMLInputElement>('#pass');
  const b = document.querySelector<HTMLButtonElement>('[data-act="unlock"]');
  if (i && b) b.disabled = !i.value.trim();
}
document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.matches('.music-volume input')) {
    const wasOn = audio.prefs.music;
    audio.setMusicVolume(el.valueAsNumber);
    if (wasOn !== audio.prefs.music) render();
    // 拖动时只更新两个滑杆，不重排牌桌。
    for (const input of document.querySelectorAll<HTMLInputElement>('.music-volume input')) {
      input.value = String(audio.musicVolume());
      input.setAttribute('aria-valuetext', input.value + '%');
      input.nextElementSibling!.textContent = input.value + '%';
    }
    return;
  }
  if (el.id === 'hand-zoom') {
    handSize = readHandSize(el.value);
    store('mj-hand-size', String(handSize));
    render();
  }
  if (el.id === 'pass') passInput();
  if (el.id === 'theme-wish') editWish(el.value, rid);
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
(window as any).__mjAudio = () => ({ state: audio.state(), unlocked: audio.isUnlocked(), prefs: { ...audio.prefs }, asked: [...audio.voiceLog.asked], played: [...audio.voiceLog.played] });
(window as any).__mjSay = (i: number, seat: number) => playVoice(i, seat); // 测试用：某个座位放第 i 句快捷语

let raf = 0;
addEventListener('resize', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); settleLater(); });
// iOS 转屏时 resize 在转动动画中途就来了，量到的手牌位置是半路的：转完再排一次（出牌提示、听牌条压到手牌上，模拟器实测）
let settle = 0;
function settleLater() {
  clearTimeout(settle);
  settle = window.setTimeout(() => {
    // 转完以后可视区偏了（offsetTop -62）就拉回来：页面不滚动，回到 0 没有副作用
    if ((visualViewport && Math.abs(visualViewport.offsetTop) > 1) || strayScroll()) scrollTo(0, 0);
    cancelAnimationFrame(raf); raf = requestAnimationFrame(render);
  }, 600);
}
addEventListener('orientationchange', settleLater);
// 主屏幕应用刚打开那一下安全区读成 0，几百毫秒后才变成 62/34，中间没有 resize 事件（iOS 27.2 模拟器实测）：
// 牌桌尺寸按安全区算（layout()），安全区一变就重排
if (typeof ResizeObserver !== 'undefined') {
  const sp = document.createElement('div');
  sp.setAttribute('aria-hidden', 'true');
  sp.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.appendChild(sp);
  let seen = '';
  new ResizeObserver(() => {
    const b = sp.getBoundingClientRect(), k = `${b.width}x${b.height}`;
    if (seen && k !== seen) { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); }
    seen = k;
  }).observe(sp, { box: 'border-box' });
}
// 主屏幕应用里根元素至少一屏高（pwa.css）。旧图标是不透明状态栏，竖屏可视区比一屏矮 62，网页就能被滚下去 62（转屏后 iOS 自己会滚，模拟器实测）。
// 整页只有这一屏高（多出来的只是那条规则撑的）时滚了就拉回顶上；内容真比一屏高的不管
let vhProbe: HTMLElement | null = null;
function strayScroll(): boolean {
  if (scrollY === 0 || (navigator as any).standalone !== true) return false;
  // 正在打字：iOS 为了让输入框露在键盘上面会滚整页，别拉回去
  if ((document.activeElement as HTMLElement | null)?.matches('input, textarea, [contenteditable="true"]')) return false;
  if (!vhProbe || !vhProbe.isConnected) {
    vhProbe = document.createElement('div');
    vhProbe.setAttribute('aria-hidden', 'true');
    vhProbe.style.cssText = 'position:absolute;left:0;top:0;width:0;height:100vh;visibility:hidden;pointer-events:none';
    document.body.appendChild(vhProbe);
  }
  return document.documentElement.scrollHeight <= vhProbe.offsetHeight + 1;
}
addEventListener('scroll', () => { if (strayScroll()) scrollTo(0, 0); }, { passive: true });
// 主屏幕应用改成 black-translucent 状态栏后，iOS 弹键盘时不再缩短可视区、也不滚动（模拟器实测：横屏首页房间号输入框整个被键盘盖住；
// 旧的不透明状态栏会缩到 173 再滚上去）。自己把输入框所在的那层（最近的 fixed 祖先，没有就是 #app 下那一层）往上挪到键盘上面，键盘收起就复原
let lifted: HTMLElement | null = null;
function keyboardLift() {
  const vv = visualViewport, el = document.activeElement as HTMLElement | null;
  const typing = !!el && el.matches('input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, [contenteditable="true"]');
  let layer: HTMLElement | null = null;
  if (vv && typing && (navigator as any).standalone === true && innerHeight - (vv.offsetTop + vv.height) > 60) {
    for (let p = el!.parentElement; p && p !== document.body; p = p.parentElement) {
      if (getComputedStyle(p).position === 'fixed') { layer = p; break; }
    }
    layer ??= el!.closest<HTMLElement>('#app > *');
  }
  if (lifted && lifted !== layer) { lifted.style.translate = ''; lifted = null; }
  if (!layer || !vv) return;
  const cur = lifted === layer ? parseFloat(layer.style.translate.split(' ')[1] || '0') || 0 : 0;
  const r = el!.getBoundingClientRect(), top = r.top - cur, bottom = r.bottom - cur;
  const need = bottom + 12 - (vv.offsetTop + vv.height);
  const lift = need > 0 ? Math.min(need, Math.max(0, top - vv.offsetTop - 8)) : 0;
  layer.style.translate = lift > 0 ? `0 ${-Math.round(lift)}px` : '';
  lifted = lift > 0 ? layer : null;
}
if (visualViewport) {
  visualViewport.addEventListener('resize', keyboardLift);
  visualViewport.addEventListener('scroll', keyboardLift);
}
document.addEventListener('focusin', () => setTimeout(keyboardLift, 50));
document.addEventListener('focusout', () => setTimeout(keyboardLift, 50));
document.addEventListener('visibilitychange', () => { if (!document.hidden) S.conn?.kick(); });
addEventListener('online', () => S.conn?.kick());

// ---------- 启动 ----------
initHand({
  discard(id) { const el = $(`.hand .t[data-id="${id}"]`); if (el) noteFly(el.getBoundingClientRect()); discard(id, true); }, // 预打：提前设好的，不算当刻的选择
  chi(pair) { S.chiOpen = false; send({ t: 'act', a: { type: 'chi', tiles: pair } }); },
  toast,
});
setLang(detectLang());
initStats({ view: () => S.view, watch: () => !!S.watch, loggedIn: () => !!S.user }); // 隐藏的访问统计（src/client/stats.ts）
initPwa({ inGame: () => S.view?.stage === 'playing', hold: () => S.avBusy || S.overlay === 'avatar' || holdReload(S.view, { watch: S.watch, settleUntil: (S.holdSettle ?? 0) + 4000, now: Date.now() }), onNew: () => render() }); // 主屏幕应用自己更新（src/client/pwa.ts）；胡牌特效和结算页先看几秒再刷新
document.title = t('title');
{
  const q = new URLSearchParams(location.search);
  const room = q.get('room') ?? '';
  if (/^[1-9]\d{4}$/.test(room) && q.get('watch') === '1') connect(room, true);
  else if (/^[1-9]\d{4}$/.test(room)) { ensureName(); connect(room, false); void refreshMe().then(render); }
  else {
    // 斗地主页面点「登录」过来的：直接打开登录框
    if (q.get('acct') === '1') { S.overlay = 'acct'; S.acctTab = 'login'; history.replaceState(null, '', '/'); }
    else { const rl = rulesLink(location.search, location.hash); if (rl) { S.overlay = 'rules'; if (rl === 'score') wantRule('score'); history.replaceState(null, '', location.pathname + (S.urlLang ? '?lang=' + S.urlLang : '')); } } // 规则深链接 /?rules=score、#rules-score；打开一次就从地址里拿掉，刷新不再弹（找虫 12-13）
    render();
    // 游客首次打开时 me 接口通常返回空账号，首屏无需再重绘一次。
    void refreshMe().then(() => { if (S.screen === 'home' && S.user) render(); });
  }
}
