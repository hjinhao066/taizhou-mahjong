// 连庄和扔弹的界面（RULES.md 5.6）：庄家名牌「连庄 ×n」、顶栏扔弹、连庄 / 破庄特效和语音、结算页扔弹单列、战绩最高连庄
// main.ts 里只留几处一行的挂钩，文字自己管（中英两份，测试查键一样、英文没有汉字）
import * as audio from './audio';
import { lang } from './i18n';

export const STREAK_TEXT = {
  zh: {
    badge: '连庄 ×{n}',
    badgeTip: '庄家已经连庄 {n} 把',
    rd: '扔弹 {n}',
    rdTip: '扔弹：这把每家付给胡家的钱多 {n}',
    rdPay: '+{n} 扔弹',
    rdEach: '每家 +{n} 扔弹',
    brk: '破庄！',
    brkBy: '{who} 破了 {n} 连庄',
    best: '最高连庄',
    histTag: '{n} 连庄',
  },
  en: {
    badge: 'Streak ×{n}',
    badgeTip: 'Dealer has won {n} in a row',
    rd: 'Bonus {n}',
    rdTip: 'Streak bonus: everyone pays the winner {n} more this round',
    rdPay: '+{n} bonus',
    rdEach: '+{n} streak bonus each',
    brk: 'Streak broken!',
    brkBy: '{who} broke a {n}-round streak',
    best: 'Best streak',
    histTag: 'Streak ×{n}',
  },
};
type K = keyof typeof STREAK_TEXT.zh;
const tx = (k: K, v: Record<string, string | number> = {}) => STREAK_TEXT[lang][k].replace(/\{(\w+)\}/g, (_, x) => String(v[x] ?? ''));
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const CN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
/** 1–99 写成中文数字（十一、二十、九十九），再大就用阿拉伯数字 */
export function cnNum(n: number): string {
  if (n < 10) return CN[n];
  if (n < 100) return (n >= 20 ? CN[Math.floor(n / 10)] : '') + '十' + CN[n % 10];
  return String(n);
}
/** 「连庄！」「二连庄！」「三连庄！」… / "Streak!" "Double streak!" "Triple streak!" "Streak ×4!" */
export function streakWord(n: number, l: 'zh' | 'en' = lang): string {
  if (l === 'zh') return n <= 1 ? '连庄！' : `${cnNum(n)}连庄！`;
  return n <= 1 ? 'Streak!' : n === 2 ? 'Double streak!' : n === 3 ? 'Triple streak!' : `Streak ×${n}!`;
}
/** 特效档位：1–5，连得越多越隆重 */
export const fxLevel = (n: number) => Math.max(1, Math.min(5, Math.floor(n)));

// ---------- 牌桌 ----------
/** 庄家名牌上的「连庄 ×n」（这一把还在打时才标；打完看结算页） */
export function plateStreak(view: any, seat: number): string {
  const g = view?.game;
  const n = view?.streak ?? 0;
  if (!g || g.phase === 'over' || seat !== g.dealer || n < 1) return '';
  return `<i class="tag streak" title="${esc(tx('badgeTip', { n }))}" aria-label="${esc(tx('badgeTip', { n }))}">${esc(tx('badge', { n }))}</i>`;
}
/** 顶栏：当前扔弹 */
export function headerRengDan(view: any): string {
  const rd = view?.rengDan ?? 0;
  if (!view?.game || view.game.phase === 'over' || rd <= 0) return '';
  return `<span class="vtag rd" title="${esc(tx('rdTip', { n: rd }))}" aria-label="${esc(tx('rdTip', { n: rd }))}">${esc(tx('rd', { n: rd }))}</span>`;
}

// ---------- 结算页 ----------
/** 标题旁：这把扔弹多少、连了几庄 / 谁破的庄 */
export function settleStreakHead(r: any, nameOf: (s: number) => string): string {
  const s = r?.streak;
  const out: string[] = [];
  if (r?.rengDan > 0) out.push(`<b class="rdchip">${esc(tx('rdEach', { n: r.rengDan }))}</b>`);
  if (s && r.winner === s.dealer && s.after >= 1) out.push(`<b class="rdchip sk">${esc(streakWord(s.after).replace(/[!！]$/, ''))}</b>`);
  else if (s?.broken && r.winner !== null) out.push(`<b class="rdchip brk">${esc(tx('brkBy', { who: nameOf(r.winner), n: s.before }))}</b>`);
  return out.length ? `<span class="sk-head">${out.join('')}</span>` : '';
}
/** 付款明细里的算式：原来的算式后面单列「+15 扔弹」；胡家牌点是 0、只付扔弹的那笔只写扔弹 */
export function xferCalc(x: any, base: string): string {
  if (!x?.rengDan) return base;
  const rd = tx('rdPay', { n: x.rengDan });
  return x.base === 0 && !x.liezi ? rd : `${base} ${rd}`;
}

// ---------- 我的战绩 ----------
export function statBestStreak(u: any): string {
  return `<div class="st"><span>${esc(tx('best'))}</span><b class="num">${Number(u?.bestStreak ?? 0)}</b></div>`;
}
export function histStreak(x: any): string {
  const n = Number(x?.streak ?? 0);
  return n >= 1 ? ` <i class="tag streak">${esc(tx('histTag', { n }))}</i>` : '';
}

// ---------- 特效和语音 ----------
export interface FxDeps {
  /** 牌桌中心（特效放这） */
  center(): { x: number; y: number };
  nameOf(seat: number): string;
  voiceOf(seat: number): string;
  femaleSeat(seat: number): boolean;
  reduceMotion(): boolean;
}
let deps: FxDeps | null = null;
export function initStreakFx(d: FxDeps) { deps = d; }

const FX_DELAY = 1500; // 等「胡！」先亮一下
let fxTimer: number | undefined;
export function clearStreakFx() {
  clearTimeout(fxTimer);
  document.querySelectorAll('.streakfx').forEach(el => el.remove());
}
/**
 * 胡牌事件到了就调：庄家胡（连庄）或破庄时放特效，返回结算页要多等的毫秒数。
 * 中途进来、后台回来补的事件 main.ts 不会调到这里，所以不会重放。
 */
export function streakFx(g: any): number {
  const r = g?.result;
  const s = r?.streak;
  if (!deps || !r || !s || r.winner === null) return 0;
  clearStreakFx();
  const rm = deps.reduceMotion();
  if (r.winner === s.dealer && s.after >= 1) {
    const lvl = fxLevel(s.after);
    const word = streakWord(s.after);
    const hold = rm ? 1300 : 1100 + lvl * 250;
    fxTimer = window.setTimeout(() => {
      show(`k-streak l${lvl}`, word, deps!.nameOf(r.winner), hold, lvl >= 3 && !rm ? lvl : 0);
      audio.say(lang, deps!.voiceOf(r.winner), 'streak-' + Math.min(s.after, 10), word, deps!.femaleSeat(r.winner));
    }, FX_DELAY);
    return FX_DELAY + hold + 350; // 特效收完再出结算页，不叠
  }
  if (s.broken) {
    const word = tx('brk');
    const hold = 1300;
    fxTimer = window.setTimeout(() => {
      show('k-break', word, tx('brkBy', { who: deps!.nameOf(r.winner), n: s.before }), hold, 0);
      audio.say(lang, deps!.voiceOf(r.winner), 'streak-break', word, deps!.femaleSeat(r.winner));
    }, FX_DELAY);
    return FX_DELAY + hold + 350;
  }
  return 0;
}

/** 震屏：用 Web Animations 直接播在 .scene 上。render() 现在是增量更新（morph.ts），节点留着、class 会被新 HTML 抹掉，
 * 所以不能靠加 class；动画对象挂在节点上，重画不打断。一档 3px、二档 6px、三档 10px */
function shakeScene(level: number) {
  const scene = document.querySelector('.scene') as HTMLElement | null;
  if (!scene?.animate) return;
  scene.getAnimations().forEach((a) => { if (a.id.startsWith('sk-shake')) a.cancel(); });
  const amp = [0, 3, 6, 10][level], d = [0, 450, 550, 650][level];
  const at = (x: number, y: number) => ({ translate: `${(x * amp).toFixed(1)}px ${(y * amp).toFixed(1)}px` });
  const a = scene.animate([
    at(0, 0), at(-0.3, 0), at(0.6, 0), at(-1, 0.3), at(1, -0.3), at(-1, 0.3), at(1, -0.3), at(-1, 0.3), at(0.6, 0), at(-0.3, 0), at(0, 0),
  ], { duration: d, easing: 'cubic-bezier(.36, .07, .19, .97)' });
  a.id = 'sk-shake' + level;
}

function show(cls: string, word: string, who: string, hold: number, shake: number) {
  document.querySelectorAll('.streakfx').forEach((x) => x.remove());
  const el = document.createElement('div');
  el.className = `streakfx ${cls}`;
  el.setAttribute('role', 'status');
  el.innerHTML = `<div class="sf-rays" aria-hidden="true"></div><div class="sf-word${lang === 'en' ? ' en' : ''}">${esc(word)}</div><div class="sf-who">${esc(who)}</div>`;
  document.body.appendChild(el);
  const c = deps!.center();
  el.style.left = c.x + 'px';
  el.style.top = c.y + 'px';
  if (shake) shakeScene(Math.min(3, shake - 2));
  setTimeout(() => el.classList.add('out'), hold);
  setTimeout(() => el.remove(), hold + 350);
}
(window as any).__mjStreakFx = (n: number, broken = false) => { // 测试用：直接放一次
  const g = { result: { winner: broken ? 1 : 0, streak: { dealer: 0, before: broken ? n : n - 1, after: broken ? 0 : n, broken, rengDan: 0 } } };
  return streakFx(g);
};
