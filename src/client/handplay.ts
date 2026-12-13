// 手牌上的两件事（老大 12-12），页面部分；判断在 handplay-core.ts：
// 1. 吃碰提示：上家打出能吃的牌，手里能参与吃的牌全呼吸；直接点手里的牌选吃法（两种以上就亮出另一张等第二下）
//    能碰能杠时手里那两三张也呼吸。点「过」、吃碰杠胡、超时，高亮全收。
// 2. 预打（铁打）：没轮到自己时长按一张（或拖出手牌区松手）设成「下轮必打」；轮到自己摸完牌按条件自动打出
// 和 turncue 一样：样式状态每次画完重新挂上，不依赖整页重建；提示条是 body 下常驻元素。
import { chiTap, claimHL, queueBan, queueDecide, type Queued } from './handplay-core';
import { handKey } from './hand-key';
import { cueOf } from './turncue-core';
import { t, tileName } from './i18n';

const kindOf = (id: number) => id >> 2;
interface Deps { discard(id: number): void; chi(pair: number[]): void; toast(msg: string): void }
let deps: Deps | null = null;
let view: any = null;
let watching = false;

export function initHand(d: Deps) { deps = d; }

// ---------- 吃碰 ----------
let first = -1;        // 二选一时第一下点的种类
let pickKey = '';      // first 属于哪一次吃碰
let doneKey = '';      // 这一次吃碰已经表态（点了过、吃、碰…），服务器回话前先把高亮收掉

function claimNow() {
  const c = cueOf(view, watching);
  if (c.kind !== 'claim' || c.key === doneKey) return null;
  const g = view.game;
  const C = g.legal.claim;
  const tile = g.discard?.tile ?? g.rob?.tile ?? -1;
  return { key: c.key, C, tile, hand: (g.players[view.me].hand ?? []) as number[] };
}

function paintClaim() {
  const now = claimNow();
  if (!now || now.key !== pickKey) { first = -1; pickKey = now?.key ?? ''; }
  const hl = now ? claimHL(now.hand, now.tile, now.C) : { chiKinds: [], pengIds: [] };
  let partners: number[] = [];
  if (now && first >= 0) {
    const r = chiTap(now.C.chi ?? [], first, -1);
    partners = r.do === 'pick' ? r.partners : [];
    if (!partners.length) first = -1;
  }
  const hand = document.querySelector('.me .hand');
  hand?.classList.toggle('cl-picking', first >= 0);
  for (const el of document.querySelectorAll<HTMLElement>('.me .hand .t[data-id]')) {
    const id = Number(el.dataset.id), k = kindOf(id);
    const isFirst = first >= 0 && k === first;
    const isOpt = first >= 0 && partners.includes(k);
    const can = first < 0 && (hl.chiKinds.includes(k) || hl.pengIds.includes(id));
    el.classList.toggle('cl-first', isFirst);
    el.classList.toggle('cl-opt', isOpt);
    el.classList.toggle('cl-can', can || (first >= 0 && hl.pengIds.includes(id)));
  }
}

/** 点了手里的牌（不是拖）：吃碰阶段能吃就按点的牌选吃法。处理了返回 true */
export function claimTap(id: number): boolean {
  const now = claimNow();
  const chi = now?.C.chi ?? [];
  // 能胡的时候点牌不替人吃：误触一下就丢了胡（找虫二轮）；高亮照样亮，吃请点「吃」
  if (!now || !chi.length || now.C.hu) return false;
  const r = chiTap(chi, kindOf(id), first);
  if (r.do === 'none') return false;
  if (r.do === 'chi') { doneKey = now.key; first = -1; deps?.chi(r.pair); }
  else if (r.do === 'pick') first = r.first;
  else first = -1;
  paintClaim();
  return true;
}

// 点了过、碰、杠、胡，或者在弹层里选了吃法：这一次算表过态
document.addEventListener('click', (e) => {
  const a = (e.target as Element)?.closest?.('.actions [data-act]') as HTMLElement | null;
  if (!a) return;
  const act = a.dataset.act;
  const now = claimNow();
  if (!now) return;
  const single = act === 'chi' && (a.closest('.chi-pick') || (now.C.chi ?? []).length <= 1);
  if (act === 'pass' || act === 'peng' || act === 'gang' || act === 'hu' || single) { doneKey = now.key; first = -1; queueMicrotask(paintClaim); }
}, true);

// 键盘 1/2/3 在弹层里选吃法：也算表过态
document.addEventListener('keydown', (e) => {
  if (!/^[1-9]$/.test(e.key) || !document.querySelector(`.chi-pick [data-i="${Number(e.key) - 1}"]`)) return;
  const now = claimNow();
  if (now) { doneKey = now.key; first = -1; queueMicrotask(paintClaim); }
}, true);

// ---------- 预打 ----------
let q: Queued | null = null;
let firedKey = '';
let sentKey = ''; // 这一回合玩家自己已经打出过牌（双击、拖、回车）
let timer = 0;
let bar: HTMLElement | null = null;

function ensureBar(): HTMLElement {
  if (bar?.isConnected) return bar;
  bar = document.createElement('div');
  bar.id = 'predis';
  bar.className = 'predis';
  bar.setAttribute('role', 'status');
  bar.hidden = true;
  bar.innerHTML = '<span class="pd-tx"></span><button type="button" class="pd-x" data-act="unqueue"></button>';
  bar.querySelector('button')!.addEventListener('click', (e) => { e.stopPropagation(); setQueue(null); });
  document.body.appendChild(bar);
  return bar;
}

const myPlayTurn = () => cueOf(view, watching).kind === 'play';
function canQueueNow(): boolean {
  const g = view?.game;
  return !!g && !watching && view.stage === 'playing' && !view.seats?.[view.me]?.auto && !myPlayTurn();
}

function setQueue(id: number | null) {
  q = id == null ? null : { id, key: handKey(view) };
  paintQueue();
}

/** main.ts 每次发出出牌都告诉这里：自动出牌前看到就不再打第二张 */
export function noteDiscard() { sentKey = cueOf(view, watching).key || sentKey; }

/** 长按一张：没轮到自己时设成/取消「下轮必打」。处理了返回 true */
export function longPressTile(id: number): boolean {
  if (!canQueueNow()) return false;
  if (queueBan(view, id) === 'de') { deps?.toast(t('queueDeBan')); return true; }
  setQueue(q?.id === id ? null : id);
  try { navigator.vibrate?.(15); } catch { /* 没有震动 */ }
  return true;
}
/** 没轮到自己时把牌拖出手牌区松手：设成「下轮必打」（不打）。处理了返回 true */
export function dropTile(id: number): boolean {
  if (!canQueueNow()) return false;
  if (queueBan(view, id) === 'de') { deps?.toast(t('queueDeBan')); return true; }
  setQueue(id);
  return true;
}

function paintQueue() {
  for (const el of document.querySelectorAll<HTMLElement>('.me .hand .t.queued')) {
    if (Number(el.dataset.id) !== q?.id) { el.classList.remove('queued'); el.querySelector('.qtag')?.remove(); }
  }
  const el = q ? document.querySelector<HTMLElement>(`.me .hand .t[data-id="${q.id}"]`) : null;
  if (el) {
    el.classList.add('queued');
    let tag = el.querySelector('.qtag');
    if (!tag) { tag = document.createElement('b'); tag.className = 'qtag'; tag.setAttribute('aria-hidden', 'true'); el.appendChild(tag); }
    if (tag.textContent !== t('queueTag')) tag.textContent = t('queueTag');
  }
  const b = ensureBar();
  const hand = document.querySelector('.me .hand') as HTMLElement | null;
  // 只在别人出牌、自己没事可做时显示；来了吃碰胡（按钮在手牌上方）先让开，标记留着
  const show = !!q && !!el && !!hand && cueOf(view, watching).kind === '';
  b.hidden = !show;
  if (!show) return;
  const tx = t('queueBar', { tile: tileName(kindOf(q!.id)) });
  const span = b.querySelector('.pd-tx')!;
  if (span.textContent !== tx) span.textContent = tx;
  const x = b.querySelector('button')!;
  if (x.textContent !== t('queueCancel')) x.textContent = t('queueCancel');
  const r = hand!.getBoundingClientRect();
  const tile = hand!.querySelector('.t') as HTMLElement | null;
  const lift = tile ? tile.getBoundingClientRect().height * 0.3 : 12;
  const row = document.querySelector('.me .row1') as HTMLElement | null;
  const top = row ? Math.min(r.top - lift, row.getBoundingClientRect().top) : r.top - lift;
  b.style.left = `${Math.round(r.left + r.width / 2)}px`;
  b.style.top = `${Math.round(top - 4)}px`;
}

/** 每次牌桌画完调一次；返回 true 表示马上要自动打出预打的牌（这时「轮到你」不用再响） */
export function syncHand(v: any, watch: boolean): boolean {
  view = v; watching = watch;
  paintClaim();
  let auto = false;
  const d = queueDecide(v, q, watch);
  if (d.do === 'clear') {
    const k = q ? kindOf(q.id) : -1;
    q = null;
    if (d.why === 'same') deps?.toast(t('queueSame', { tile: tileName(k) }));
    else if (d.why === 'set') deps?.toast(t('queueSet'));
    else if (d.why === 'ban') deps?.toast(t('queueBanNow', { tile: tileName(k) }));
  } else if (d.do === 'play') {
    const turn = cueOf(v, watch).key;
    auto = true;
    if (firedKey !== turn) {
      firedKey = turn;
      clearTimeout(timer);
      // 先让人看清摸到了什么（摸牌动画约 0.4 秒），再打出去；期间局面变了就重新判断
      timer = window.setTimeout(() => {
        const again = queueDecide(view, q, watching);
        const k = cueOf(view, watching).key;
        if (sentKey === turn) q = null; // 自己抢先打了：预打作废，不打第二张
        else if (again.do === 'play' && again.id === d.id && k === turn) { q = null; deps?.discard(d.id); }
        else firedKey = ''; // 局面变了（比如又能杠了）：下次画完重新判断
        paintQueue();
      }, 420);
    }
  }
  paintQueue();
  return auto;
}

// 长按不弹系统菜单（iPad、安卓长按图片会弹「存储图像」）
document.addEventListener('contextmenu', (e) => { if ((e.target as Element)?.closest?.('.hand .t')) e.preventDefault(); });

(window as any).__mjHand = () => ({ queued: q?.id ?? -1, first, doneKey });
