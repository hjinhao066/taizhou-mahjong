// 得（赖子）保护的界面（RULES.md 1，老大 12-12 定）：得不能打——点、拖都不出牌，牌抖一下加提示；
// 每局翻得以后弹「本局得（赖子）：[牌面] X」，手里的得高亮一下；提示里能勾「以后不再提示」，设置面板里能重新打开。
import { DEFAULT_RULES } from '../engine/config';
import { lang, tileName, type Lang } from './i18n';

export const WILD_TEXT = {
  zh: {
    ban: '得（赖子）不能打',
    tip: '本局得（赖子）',
    tipMore: '能顶替任何一张牌凑胡，不能打出',
    noWild: '本局无赖子',
    noWildMore: '每张牌只当它自己用',
    noMore: '以后不再提示',
    close: '关闭',
    setHead: '开局提示',
    setTip: '每局开局提示本局的得（赖子）',
  },
  en: {
    ban: "Wilds can't be discarded",
    tip: 'Wild this hand',
    tipMore: 'Stands in for any tile in a winning hand; cannot be discarded',
    noWild: 'No Wilds this hand',
    noWildMore: 'Every tile stands only for itself',
    noMore: "Don't show again",
    close: 'Close',
    setHead: 'Hand start',
    setTip: 'Show the wild tile at the start of each hand',
  },
};
const KEY = 'mj-wildtip-off';
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const T = () => WILD_TEXT[lang];
const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* 无痕模式 */ } },
};
export const wildTipOff = () => ls.get(KEY) === '1';
export function setWildTipOff(off: boolean) { ls.set(KEY, off ? '1' : null); }

/** 打这张牌被拦是不是因为它是得（客户端先拦；服务器同样拦，返回 wildBan） */
export function isWildBan(g: any, id: number): boolean {
  return !!g && g.deKind >= 0 && id >> 2 === g.deKind && !g.legal?.discard?.includes(id);
}
export const wildBanText = () => T().ban;

/**
 * 起手亮了几张花（RULES.md 1，老大 12-12）：「你亮了 N 张白板，每张 4 胡加 1 番（牌点翻一倍）」，没有就「你没有白板」。
 * 得是白板时改由红中当花，就说红中。张数按起手补花全部补完以后算（包括补花时又摸到的花）。
 */
export function flowerLine(n: number, flowerKind: number, l: Lang = lang, hu = DEFAULT_RULES.hu.flower, fan = DEFAULT_RULES.fan.flower): string {
  const red = flowerKind === 31;
  if (l === 'zh') {
    const nm = red ? '红中' : '白板';
    return n > 0 ? `你亮了 ${n} 张${nm}，每张 ${hu} 胡加 ${fan} 番（牌点翻一倍）` : `你没有${nm}`;
  }
  const nm = red ? 'Red Dragon' : 'White Dragon';
  return n > 0 ? `You showed ${n} ${nm}${n > 1 ? 's' : ''}: each is ${hu} Hu + ${fan} Fan (doubles your points)` : `You have no ${nm}`;
}

// ---------- 开局提示 ----------
let tipKey = '';
let hideTimer = 0;
let showTimer = 0;
/** 一直开着的时长：没勾「不再提示」时约 2.8 秒自己淡出；勾了以后 0.8 秒收起（看得见勾上了） */
const HOLD = 2800, HOLD_OFF = 800;
/**
 * 新的一局、翻了得以后调：弹提示，手里的得高亮。同一局只弹一次；勾了不再提示的不弹。
 * 无赖子局写「本局无赖子」（白板张数照报）；观战的人只看到本局得是哪张，不报张数。
 */
export function wildIntro(view: any, tileHtml: (id: number) => string, delay = 1900) {
  const g = view?.game;
  const noWild = !!g && (g.wilds === false || g.rules?.wilds === false || view.wilds === false);
  if (!g || (!noWild && !(g.deKind >= 0))) return;
  const key = `${view.code}:${view.handNo}`;
  if (tipKey === key) return;
  tipKey = key;
  // 花数现在就记下：开局补花已经补完，过两秒自己摸到的花不算起手
  const mine = view.me >= 0 ? g.players?.[view.me] : null; // 观战（me = -1）不写
  const fl = mine ? flowerLine(mine.flowers?.length ?? 0, g.flowerKind) : '';
  clearTimeout(showTimer);
  showTimer = window.setTimeout(() => {
    if (!noWild) flashWilds();
    if (!wildTipOff()) showTip(g, tileHtml, fl, noWild);
  }, delay);
}

/** 每条状态都调：这局打完了（胡了、流局、回到准备页）提示就收起来，别盖在结算页上；还没弹出来的也不弹了 */
export function wildTipEnd(view: any) {
  const g = view?.game;
  if (g && view.stage === 'playing' && g.phase !== 'over') return;
  clearTimeout(showTimer);
  document.querySelectorAll('.wildtip:not(.out)').forEach((x) => { x.classList.add('out'); setTimeout(() => x.remove(), 300); });
}

/** 手里的得播一段高亮（CSS 管动画，减少动态效果时只亮不动） */
export function flashWilds() {
  const root = document.documentElement;
  root.classList.remove('de-flash');
  void root.offsetWidth;
  root.classList.add('de-flash');
  setTimeout(() => root.classList.remove('de-flash'), 2600);
}

function showTip(g: any, tileHtml: (id: number) => string, fl = '', noWild = false) {
  document.querySelectorAll('.wildtip').forEach((x) => x.remove());
  const t = T();
  const el = document.createElement('section');
  el.className = 'wildtip' + (noWild ? ' nw' : '');
  el.setAttribute('role', 'status');
  const title = noWild ? t.noWild : `${t.tip}${lang === 'zh' ? '：' : ': '}${tileName(g.deKind)}`;
  el.setAttribute('aria-label', title);
  el.innerHTML = `${noWild ? '' : `<div class="wt-tile">${tileHtml(g.deTile)}</div>`}
    <div class="wt-body"><b>${esc(title)}</b><span>${esc(noWild ? t.noWildMore : t.tipMore)}</span>${fl ? `<span class="wt-fl">${esc(fl)}</span>` : ''}
    <label class="wt-off"><input type="checkbox" data-wildtip-off${wildTipOff() ? ' checked' : ''}><span>${esc(t.noMore)}</span></label></div>
    <button type="button" class="ib wt-x" data-wildtip-close aria-label="${esc(t.close)}" title="${esc(t.close)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg></button>`;
  document.body.appendChild(el);
  const hide = () => { clearTimeout(hideTimer); el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  // 只有提示本身接收点击（不挡后面选牌）：点卡片任何地方就关，勾选框那一行除外
  el.addEventListener('click', (e) => { if (!(e.target as Element).closest('.wt-off')) hide(); });
  // 有鼠标的设备上鼠标停在上面、或者键盘焦点在里面时先不收（触屏的 :hover 会粘住，不算）
  const hoverOk = matchMedia('(hover: hover)').matches;
  const arm = (ms: number) => {
    clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => { if (el.matches(':focus-within') || (hoverOk && el.matches(':hover'))) arm(1000); else hide(); }, ms);
  };
  arm(HOLD);
  el.querySelector('[data-wildtip-off]')!.addEventListener('change', (e) => arm((e.target as HTMLInputElement).checked ? HOLD_OFF : HOLD));
}

// 勾选框（提示里的和设置面板里的）：用事件委托，main.ts 不用管
document.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  if (el?.matches?.('[data-wildtip-off]')) setWildTipOff(el.checked);
  else if (el?.matches?.('[data-wildtip-on]')) setWildTipOff(!el.checked);
});

/** 设置面板里的一行：重新打开开局提示 */
export function wildTipSetting(): string {
  const t = T();
  return `<h3>${esc(t.setHead)}</h3><label class="set-check"><input type="checkbox" data-wildtip-on${wildTipOff() ? '' : ' checked'}><span>${esc(t.setTip)}</span></label>`;
}
