// 得（赖子）保护的界面（RULES.md 1，老大 12-12 定）：得不能打——点、拖都不出牌，牌抖一下加提示；
// 每局翻得以后弹「本局得（赖子）：[牌面] X」，手里的得高亮一下；提示里能勾「以后不再提示」，设置面板里能重新打开。
import { handKey } from './hand-key';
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
    noMoreHint: '设置 → 开局提示 里能重新打开',
    close: '关闭',
    setHead: '开局提示',
    setTip: '每局开局弹窗：本局的得（赖子）和你亮了几张白板',
  },
  en: {
    ban: "Wilds can't be discarded",
    tip: 'Wild tile this round',
    tipMore: 'Can replace any tile in a winning hand. You can’t discard it.',
    noWild: 'No wilds this round',
    noWildMore: 'Every tile stands only for itself',
    noMore: "Don't show again",
    noMoreHint: 'Turn it back on in Settings → Round start',
    close: 'Close',
    setHead: 'Round start',
    setTip: 'Show the wild tile and your White Dragons at the start of each round',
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
/** 13 张版白板顶替（RULES.md 6）：「白板当五万」/ "White as 5C" */
export const whiteAsLabel = (k: number, l: Lang = lang) => (l === 'zh' ? `白板当${tileName(k)}` : `White as ${tileName(k)}`);

/**
 * 起手亮了几张花（RULES.md 1，老大 12-12）：「你亮了 N 张白板，每张 4 胡加 1 番（牌点翻一倍）」，没有就「你没有白板」。
 * 得是白板时改由红中当花，就说红中。张数按起手补花全部补完以后算（包括补花时又摸到的花）。
 */
export function flowerLine(n: number, flowerKind: number, l: Lang = lang, hu = DEFAULT_RULES.hu.flower, fan = DEFAULT_RULES.fan.flower): string {
  const red = flowerKind === 31;
  // 老大 12-13：直接写一共加多少，和赖子那行一样一眼看懂
  if (l === 'zh') {
    const nm = red ? '红中' : '白板';
    return n > 0 ? `你亮了 ${n} 张${nm}：+${n * hu} 胡、+${n * fan} 番` : `你没有${nm}`;
  }
  const nm = red ? 'Red Dragon' : 'White Dragon';
  return n > 0 ? `You showed ${n} ${nm}${n > 1 ? 's' : ''}: +${n * hu} Hu, +${n * fan} Fan` : `You have no ${nm}`;
}
/** 13 张版开局提示：白板这一局固定当哪张 */
export const whiteAsLine = (k: number, l: Lang = lang) => (l === 'zh' ? `白板当 ${tileName(k)} 用` : `White plays as ${tileName(k)}`);
/** 名牌上白板数的说明（悬停 title、触屏长按、读屏） */
export function flowerTip(n: number, flowerKind: number, l: Lang = lang, hu = DEFAULT_RULES.hu.flower, fan = DEFAULT_RULES.fan.flower): string {
  const red = flowerKind === 31;
  if (l === 'zh') return `已亮${red ? '红中' : '白板'} ${n} 张${n ? `（+${n * hu} 胡 +${n * fan} 番）` : ''}`;
  return `${red ? 'Red Dragon' : 'White Dragon'} ×${n} (flower)`;
}

// ---------- 开局提示 ----------
let tipKey = '';
let hideTimer = 0;
let showTimer = 0;
let flashTimer = 0;
let tickTimer = 0;
/** 现在开着的提示怎么收（连同挂在 document 上的监听一起摘掉） */
let curHide: (() => void) | null = null;
/** 一直开着的时长：没勾「不再提示」时 5 秒自己收起（老大 12-13）；勾了以后 0.8 秒收起（看得见勾上了） */
export const HOLD = 5000, HOLD_OFF = 800;
/**
 * 新的一局、翻了得以后调：弹提示，手里的得高亮。同一局只弹一次；勾了不再提示的不弹。
 * 无赖子局写「本局无赖子」（白板张数照报）；观战的人只看到本局得是哪张，不报张数。
 */
export function wildIntro(view: any, tileHtml: (id: number) => string, delay = 1900) {
  const g = view?.game;
  const noWild = !!g && (g.wilds === false || g.rules?.wilds === false || view.wilds === false);
  if (!g || (!noWild && !(g.deKind >= 0))) return;
  const key = handKey(view);
  if (tipKey === key) return;
  tipKey = key;
  clearFlash();
  // 花数现在就记下：开局补花已经补完，过两秒自己摸到的花不算起手
  const mine = view.me >= 0 ? g.players?.[view.me] : null; // 观战（me = -1）不写
  // 13 张版（RULES v2）没有花：这行改写「白板当 X 用」，配白板牌面；16 张版写亮了几张白板（红中当花时红中）
  const wa = g.whiteAs ?? -1;
  const flKind = wa >= 0 ? 33 : (g.flowerKind ?? 33);
  const fl = !mine ? '' : wa >= 0 ? whiteAsLine(wa) : flKind >= 0 ? flowerLine(mine.flowers?.length ?? 0, flKind) : '';
  clearTimeout(showTimer);
  showTimer = window.setTimeout(() => {
    if (!noWild) flashWilds();
    if (!wildTipOff()) showTip(g, tileHtml, fl, noWild, flKind);
  }, delay);
}

/** 每条状态都调：这局打完了（胡了、流局、回到准备页）提示就收起来，别盖在结算页上；还没弹出来的也不弹了 */
export function wildTipEnd(view: any) {
  const g = view?.game;
  if (g && view.stage === 'playing' && g.phase !== 'over') return;
  clearTimeout(showTimer);
  clearFlash();
  curHide?.();
  document.querySelectorAll('.wildtip:not(.out)').forEach((x) => { x.classList.add('out'); setTimeout(() => x.remove(), 300); });
}

function clearFlash() {
  clearTimeout(flashTimer);
  document.documentElement.classList.remove('de-flash');
}

/** 手里的得播一段高亮（CSS 管动画，减少动态效果时只亮不动） */
export function flashWilds() {
  const root = document.documentElement;
  clearFlash();
  void root.offsetWidth;
  root.classList.add('de-flash');
  flashTimer = window.setTimeout(clearFlash, 2600);
}

function showTip(g: any, tileHtml: (id: number) => string, fl = '', noWild = false, flKind = 33) {
  curHide?.();
  document.querySelectorAll('.wildtip').forEach((x) => x.remove());
  const t = T();
  const el = document.createElement('section');
  el.className = 'wildtip' + (noWild ? ' nw' : '');
  el.dataset.at = String(Date.now()); // 弹出时刻（测试按它掐 5 秒）
  el.setAttribute('role', 'status');
  // 13 张版：标题写「本局得：X」，下面白板那行（配白板牌面）写「白板当 X 用」，不在标题里重复；读屏两句都念
  const wa = g.whiteAs ?? -1;
  const title = noWild ? t.noWild : `${t.tip}${lang === 'zh' ? '：' : ': '}${tileName(g.deKind)}`;
  el.setAttribute('aria-label', wa >= 0 && !noWild ? `${title}${lang === 'zh' ? '，' : '; '}${whiteAsLine(wa)}` : title);
  el.innerHTML = `${noWild ? '' : `<div class="wt-tile">${tileHtml(g.deTile)}</div>`}
    <div class="wt-body"><b>${esc(title)}</b><span>${esc(noWild ? t.noWildMore : t.tipMore)}</span>${fl ? `<span class="wt-fl">${tileHtml(flKind * 4)}<span>${esc(fl)}</span></span>` : ''}
    <label class="wt-off"><input type="checkbox" data-wildtip-off${wildTipOff() ? ' checked' : ''}><span>${esc(t.noMore)}<small>${esc(t.noMoreHint)}</small></span></label>
    <span class="wt-left" aria-hidden="true"></span></div>
    <button type="button" class="ib wt-x" data-wildtip-close aria-label="${esc(t.close)}" title="${esc(t.close)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg></button>
    <div class="wt-bar" aria-hidden="true"><i></i></div>`;
  document.body.appendChild(el);
  const bar = el.querySelector<HTMLElement>('.wt-bar i')!;
  const leftEl = el.querySelector<HTMLElement>('.wt-left')!;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const t0 = Date.now();
  const base = t0 + HOLD; // 没勾「不再提示」时的收起时刻：从弹出算 5 秒，勾了又取消也回到这个时刻
  const cap = base + 2000; // 正按着勾选框时最多再等 2 秒
  // 进度条这一段：从 segAt 时长度 segFrom 线性走到 end 时 0
  let end = base, segAt = t0, segFrom = 1, pressing = false;
  const frac = (now: number) => (end <= segAt ? 0 : Math.max(0, Math.min(1, segFrom * (end - now) / (end - segAt))));
  const onUp = () => { pressing = false; };
  const hide = () => {
    if (curHide === hide) curHide = null;
    clearTimeout(hideTimer); clearInterval(tickTimer);
    document.removeEventListener('pointerup', onUp, true); document.removeEventListener('pointercancel', onUp, true);
    el.classList.add('out'); setTimeout(() => el.remove(), 300);
  };
  // 进度条：从这一段起点的长度线性走到 0，正好在 end 走完；减少动态效果时不做动画，每 0.25 秒跳一格并写剩余秒数
  const draw = () => {
    const now = Date.now(), left = Math.max(0, end - now);
    if (still) {
      bar.style.transform = `scaleX(${frac(now)})`;
      leftEl.textContent = WILD_LEFT[lang](Math.max(1, Math.ceil(left / 1000)));
    } else {
      bar.style.setProperty('--from', String(frac(now)));
      bar.style.setProperty('--dur', `${left}ms`);
      bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = '';
    }
  };
  // 到点就收。只有手指 / 鼠标正按在勾选框那一行上才多等一会儿（最多 2 秒）；
  // 焦点留在勾选框里、触控板指针停在卡片上都不算（以前这两种会无限延期，iPad 上提示收不掉）
  const check = () => {
    if (pressing && Date.now() < cap) { hideTimer = window.setTimeout(check, 200); return; }
    hide();
  };
  const arm = () => { clearTimeout(hideTimer); hideTimer = window.setTimeout(check, Math.max(0, end - Date.now())); draw(); };
  curHide = hide;
  if (still) tickTimer = window.setInterval(draw, 250);
  arm();
  // 只有提示本身接收点击（不挡后面选牌）：点卡片任何地方就关，勾选框那一行除外
  el.addEventListener('click', (e) => { if (!(e.target as Element).closest('.wt-off')) hide(); });
  el.querySelector('.wt-off')!.addEventListener('pointerdown', () => { pressing = true; });
  document.addEventListener('pointerup', onUp, true);
  document.addEventListener('pointercancel', onUp, true);
  el.querySelector('[data-wildtip-off]')!.addEventListener('change', (e) => {
    // 勾上：0.8 秒后收（看得见勾上了），进度条从现在的长度 0.8 秒走完；
    // 又取消：回到原来那 5 秒（已经快到点的至少再留 0.8 秒），进度条按 5 秒里还剩多少显示
    const now = Date.now();
    const on = (e.target as HTMLInputElement).checked;
    const from = on ? frac(now) : 0;
    end = on ? now + HOLD_OFF : Math.max(base, now + HOLD_OFF);
    segAt = now;
    segFrom = on ? from : Math.min(1, (end - now) / HOLD);
    arm();
  });
}
const WILD_LEFT: Record<Lang, (n: number) => string> = {
  zh: (n) => `${n} 秒后自动关闭`,
  en: (n) => `Closes in ${n}s`,
};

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
