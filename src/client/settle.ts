// 胡牌结算页（老大 12-12 重做）：一眼看懂怎么胡的、每家的牌点怎么来、每笔钱怎么算；
// 「下一局」钉在底栏，中间明细在框里滚。main.ts 只留调用（S、牌面、头像等通过 init 传进来）。
import { DEFAULT_RULES, capOf } from '../engine/config';
import { num, xferMath } from '../engine/explain';
import { itemText, lang, seatName, t, tileName, windShort, windWord, type Item, type Key } from './i18n';
import { reviewSection } from './hand-review';
import { fiveFoot, fiveFootTrack, fiveNextBtn, fiveOn, fiveReport, fiveSkipHint, fiveStrip } from './five-ui';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const kindOf = (id: number) => id >> 2;
const fmt = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US');
const L = (zh: string, en: string) => (lang === 'zh' ? zh : en);

export interface SettleCtx {
  S: any;
  me: () => number;
  windOf: (s: number) => number;
  nameOfSeat: (s: number) => string;
  avatar: (s: number) => string;
  T: (id: number, cls?: string) => string;
  sortTiles: (ids: number[], deKind: number) => number[];
  ib: (icon: string, label: string, act: string, extra?: string) => string;
  svg: (k: string) => string;
  langBtn: () => string;
  aiPanel: () => string;
  /** 标题行后面的附加标记（连庄、扔弹，mahjong-streak-pwa 合进来后传 settleStreakHead） */
  headExtra?: (r: any, nameOf: (s: number) => string) => string;
  /** 底栏左边语言按钮后面的附加按钮（刷新） */
  footExtra?: () => string;
}
let C: SettleCtx;
export function initSettle(c: SettleCtx) { C = c; }

// ---------- 展开状态、滚动位置、跳规则 ----------
/** 手机上每家默认收起，点名字展开；换一局清空 */
const opened = new Set<number>();
let openedKey = '';
/** 点番名要跳到的规则锚点（重画后滚过去、高亮） */
let jumpTo = '';
let litRule = '';
const wide = () => innerWidth >= 1024 && innerHeight >= 700;

/** 五局赛：赛况榜展开（第 1–4 局）、第 5 局里看原结算展开、分享/复制进行中；换一局清空（busy 除外） */
const five = { board: false, raw: false, busy: false };
export function toggleFive(k: 'board' | 'raw') { five[k] = !five[k]; }
export function fiveBusy(b: boolean) { five.busy = b; }

export function toggleSeat(s: number) { if (opened.has(s)) opened.delete(s); else opened.add(s); }
export function wantRule(id: string) { jumpTo = id; litRule = id; }
export function clearRuleLight() { litRule = ''; jumpTo = ''; }

/** 重画前记下结算明细、规则的滚动位置，重画后还原（每条状态都整页重画，不还原会跳回顶上）；顺带处理跳规则 */
/** 结算明细的位置跨过「打开规则再关掉」也要记着（规则盖在上面时结算页不在页面里）；按局分开 */
const settleTop = new Map<string, number>();
export function keepScroll(): () => void {
  const saved = new Map<string, number>();
  for (const el of document.querySelectorAll<HTMLElement>('[data-keep-scroll]')) {
    const k = el.dataset.keepScroll!;
    saved.set(k, el.scrollTop);
    if (k.startsWith('settle:')) { settleTop.clear(); settleTop.set(k, el.scrollTop); }
  }
  return () => {
    for (const el of document.querySelectorAll<HTMLElement>('[data-keep-scroll]')) {
      const k = el.dataset.keepScroll!;
      const top = saved.get(k) ?? settleTop.get(k);
      if (top !== undefined) el.scrollTop = top;
    }
    if (litRule) {
      const row = document.getElementById('rule-' + litRule);
      if (!row) return;
      row.classList.add('lit');
      if (jumpTo) {
        jumpTo = '';
        row.classList.add('flash');
        row.scrollIntoView({ block: 'center' });
      }
    }
  };
}

// ---------- 算分项 → 规则锚点 ----------
export function anchorOf(it: Item, col: 'hu' | 'fan'): string {
  const k = it.k ?? '';
  if (k === 'wilds') return it.hu ? 'loser-wild3' : col === 'fan' ? (it.n ? (it.n >= 3 ? 'fan-wilds3' : 'fan-wilds2') : 'fan-wilds0') : '';
  if (k === 'manguan') return 'win-manguan';
  if (col === 'fan') {
    if (k.startsWith('meld:') || k.startsWith('pung:')) return it.why === 'seatWind' ? 'fan-seatwind' : it.why === 'dragon' ? 'fan-dragon' : '';
    const F: Record<string, string> = {
      flower: 'fan-flower', pure: 'fan-pure', mixed: 'fan-mixed', ping: 'fan-ping', natural: 'fan-natural',
      kongBloom: 'fan-kongbloom', robKong: 'fan-robkong', lastTile: 'fan-lasttile', bigHook: 'fan-bighook', selfDrawWild: 'fan-selfdrawwild', fourWinds: 'fan-fourwinds',
    };
    return F[k] ?? '';
  }
  const H: Record<string, string> = {
    'meld:peng': 'hu-pung', 'pung:exposed': 'hu-pung', 'pung:concealed': 'hu-cpung', 'meld:mgang': 'hu-kong', 'meld:bgang': 'hu-kong', 'meld:agang': 'hu-ckong',
    flower: 'hu-flower', single: 'hu-single', closed: 'hu-closed', edge: 'hu-edge', selfDraw: 'hu-selfdraw', allPungs: 'hu-allpungs', base: 'hu-base',
  };
  if (k === 'pair') return it.why === 'seatWind' ? 'hu-pair-seat' : 'hu-pair-dragon';
  return H[k] ?? '';
}

/** 一家的牌点明细：胡数一列、番数一列（每项能点，跳到规则），下面一行式子。胡家、未胡家同一个格式 */
/** seat：哪家的明细（按钮的 data-i 带上它和第几项，重画后键盘焦点回到同一个按钮） */
function scoreBlock(sc: any, how: string | null, seat: number): string {
  const items: Item[] = sc?.items ?? [];
  if (how === 'manguan') {
    return `<div class="fx">${esc(itemText(items[0]))} → <span class="cap">${esc(t('capped'))} ${sc.points}</span></div>`;
  }
  if (!items.length) return `<p class="st-none">${esc(L('没有刻、杠、将、花', 'No pungs, kongs, pairs or flowers'))} → 0</p>`;
  const row = (i: Item, col: 'hu' | 'fan', n0: number) => {
    const a = anchorOf(i, col);
    const n = col === 'hu' ? i.hu! : i.fan!;
    const inner = `<span>${esc(itemText(i))}</span><b>${n}</b>`;
    return a ? `<button type="button" class="kvr go" data-act="ruleAt" data-v="${a}" data-i="${seat}-${col}-${n0}" title="${esc(L('看规则', 'See the rule'))}">${inner}</button>` : `<div class="kvr">${inner}</div>`;
  };
  const hu = items.filter((i) => i.hu).map((i, n0) => row(i, 'hu', n0)).join('');
  const fan = items.filter((i) => i.fan).map((i, n0) => row(i, 'fan', n0)).join('');
  const up = sc.liezi ? `<span class="cap">${esc(t('capped'))} ${sc.points}</span>` : sc.points !== sc.raw ? `<span class="cap">${sc.points}</span>` : '';
  const fx = `${sc.hu} ${esc(L('胡', 'Hu'))} × 2<sup>${sc.fan}</sup> = ${sc.raw}${up ? ` → ${up}` : ''}`;
  return `<div class="calc-cols"><div><h3>${esc(t('huPts'))} <b>${sc.hu}</b></h3><div class="kv">${hu}</div></div>
    <div><h3>${esc(t('fanPts'))} <b>${sc.fan}</b></h3><div class="kv">${fan}</div></div></div>
    <div class="fx">${fx}</div>`;
}

// ---------- 胡家的牌 ----------
function winTileHtml(html: string) {
  return html.replace(/<\/span>$/, `<i class="hu-mark" aria-hidden="true">${esc(L('胡', 'Win'))}</i></span>`);
}
function handHtml(r: any, P: any, deKind: number): string {
  const { T } = C;
  const tileOf = (id: number) => (id === r.winTile ? winTileHtml(T(id, 'win')) : T(id));
  const lab = (tiles: string, label: string, cls = '') => `<div class="grp lab${cls}"><span class="gt">${tiles}</span><small class="gl">${esc(label)}</small></div>`;
  const groups: any[] | undefined = P.groups;
  const melds = (P.melds ?? []).map((m: any) => lab(m.tiles.map((id: number) => T(id)).join(''), t(('g_' + m.type) as Key), ' st-meld')).join('');
  const fl = P.flowers?.length ? lab(P.flowers.map((id: number) => T(id)).join(''), t('g_flowers', { n: P.flowers.length }), ' st-fl') : '';
  if (groups?.length) {
    // 按算分用的拆法摆：亮出的组 → 顺子、刻子 → 将 → 花；得放在它顶替的位置标「当 X」；胡的那张金框、上移、角上「胡」
    const order = (k: string) => (k === 'pair' ? 1 : 0);
    const hand = groups.slice().sort((a, b) => order(a.kind) - order(b.kind)).map((x) => {
      const wildAt = new Map<number, number>((x.wild ?? []).map((w: any) => [w.idx, w.as]));
      const tiles = x.tiles.map((id: number, i: number) => {
        let h = tileOf(id);
        if (wildAt.has(i)) {
          const as = wildAt.get(i)!;
          const note = as === kindOf(id) ? t('g_self') : t('g_as', { t: tileName(as) });
          h = h.replace(/<\/span>$/, `<i class="as">${esc(note)}</i></span>`);
        }
        return h;
      }).join('');
      return lab(tiles, t(x.kind === 'pair' ? 'g_pair' : x.kind === 'pung' ? 'g_pung' : 'g_chow'));
    }).join('');
    return `<div class="sh-hand grouped">${melds}${hand}${fl}</div>`;
  }
  // 旧结果没有拆法：亮出的组、手里的牌、胡的那张分开摆
  const ids: number[] = (P.hand ?? []).filter((id: number) => id !== r.winTile);
  const grp = (h: string) => `<div class="grp">${h}</div>`;
  return `<div class="sh-hand">${(P.melds ?? []).map((m: any) => grp(m.tiles.map((id: number) => T(id)).join(''))).join('')}${ids.length ? grp(C.sortTiles(ids, deKind).map((id) => T(id)).join('')) : ''}${r.winTile >= 0 && P.hand?.length ? grp(tileOf(r.winTile)) : ''}${fl}</div>`;
}

// ---------- 每一笔钱的式子 ----------
function xferText(x: any, points: number[], who: (s: number) => string): string {
  const m = xferMath(x, points, DEFAULT_RULES);
  const round = (e: number, c: number) => (e === c ? num(e) : `${num(e)} → ${c}`);
  const halfWhy = x.half ? L('（两家都是闲家）', ' (both non-dealers)') : '';
  // 中文括号后面直接接「=」，其余前后留空格
  const eq = (why: string) => (why && lang === 'zh' ? '= ' : ' = ');
  // RULES.md 5.4：默认 ÷ 10、÷ 20；方案 B（pointDivisor = 1，牌点直接当分）写「× 1」「× ½」；旧结果照它当时存的除数写
  const op = (d: number) => (d === 1 ? '× 1' : d === 2 ? '× ½' : `÷ ${d}`);
  let s: string;
  if (m.kind === 'win' && m.base === 0 && !m.liezi) s = '';
  else if (m.liezi) {
    const cap = capOf(DEFAULT_RULES), c = m.div === 1 ? `${m.core}` : `${cap} ÷ ${m.div} = ${m.core}`;
    s = m.kind === 'win'
      ? L(`胡家劣子 ${c}，不减半`, `Winner capped: ${c}, never halved`)
      : L(`${who(x.to)} 劣子 ${c}，不减半`, `${who(x.to)} capped: ${c}, never halved`);
  } else if (m.kind === 'win') {
    s = L(`胡家牌点 ${m.toPts} ${op(m.div)}${halfWhy}${eq(halfWhy)}${round(m.exact, m.core)}`, `Winner's points ${m.toPts} ${op(m.div)}${halfWhy} = ${round(m.exact, m.core)}`);
  } else {
    const why = x.half ? L('（两家都是闲家）', ' (both non-dealers)') : L('（有庄家）', ' (Dealer involved)');
    s = L(`${who(x.to)} ${m.toPts} − ${who(x.from)} ${m.fromPts} = ${m.base}，${op(m.div)}${why}${eq(why)}${round(m.exact, m.core)}`,
      `${who(x.to)} ${m.toPts} − ${who(x.from)} ${m.fromPts} = ${m.base}, ${op(m.div)}${why} = ${round(m.exact, m.core)}`);
  }
  if (m.rengDan) {
    const rd = L(`扔弹 ${m.rengDan}`, `streak bonus ${m.rengDan}`);
    s = s ? `${s}${L('，', ', ')}+ ${rd} = ${m.money}` : rd;
  }
  return s;
}

// ---------- 整页 ----------
export function settleSheet(): string {
  const { S, windOf, nameOfSeat } = C;
  const v = S.view;
  const g = v.game;
  const r = g?.result;
  if (!r) return '';
  // 换一局：展开状态清空
  const key = `${v.code}:${v.handNo}`;
  if (key !== openedKey) { opened.clear(); five.board = five.raw = false; openedKey = key; }
  const fv = fiveOn(v) ? v.five : null;
  const W = wide();
  // 这局实际打的人（结算时有人顶替电脑进来，名字、「你」、输赢仍按打这局的人算；dir3 C02）
  const myRow = S.watch ? -1 : v.playedMe ?? v.me;
  const nameOf = (s: number) => (v.played?.[s] ? seatName(v.played[s].name) : nameOfSeat(s));
  const youTag = (s: number) => (s === myRow ? ` <b class="youtag">${esc(t('you'))}</b>` : '');
  const dlrTag = (s: number) => (s === g.dealer ? ` <b class="dlrtag">${esc(t('dealer'))}</b>` : '');
  const seatLbl = (s: number) => `${windWord(windOf(s))} · ${esc(nameOf(s))}${youTag(s)}${dlrTag(s)}`;
  const whoShort = (s: number) => (lang === 'zh' ? windShort(windOf(s)) : windWord(windOf(s)));
  const points: number[] = [0, 1, 2, 3].map((s) => r.players?.[s]?.score.points ?? 0);

  let head: string, top = '';
  if (r.type === 'draw' || r.winner === null) {
    head = `<h2>${esc(t('draw'))}</h2><span class="who">${esc(t('drawNote', { n: g.wallTotal ?? 16 }))}</span>`;
  } else {
    const w = r.winner;
    const P = r.players[w];
    const how = t(('how_' + r.how) as Key);
    const from = r.how === 'discard' && r.from !== null ? ` · ${esc(t('dealtIn', { who: windWord(windOf(r.from)) + ' ' + nameOf(r.from) }))}` : '';
    const title = r.how === 'zimo' && lang === 'zh'
      ? `<img class="zimo-art" src="assets/zimo.webp" alt=""><span>${esc(how)}</span>` : esc(how);
    head = `<h2${r.how === 'zimo' ? ' class="self-draw"' : ''}>${title}</h2><span class="who">${seatLbl(w)}${from}</span>${C.headExtra ? C.headExtra(r, nameOf) : ''}`;
    top = `${handHtml(r, P, g.deKind)}<div class="sh-calc">${scoreBlock(P.score, r.how, w)}</div>`;
    // 胡家的牌占整行；下面左边胡家算分、每笔钱的式子，右边每家一行
  }

  // 每家一行：名字（手机上点开看牌点明细）、牌点、付胡家、互算、本局、累计
  const isReady = (s: number) => { const x = v.seats[s]; return !!x && (!!v.ready?.[s] || x.bot || !x.online); };
  // 结算按上局座位排列。累计与准备跟人走，离开的人只保留上局输赢。
  // 新入座者只在空出的行显示准备状态，不能把他算作上局玩家。
  const current = [0, 1, 2, 3].map((s) => v.played?.[s]?.currentSeat ?? (v.played?.[s]?.moved ? -1 : s));
  const newcomers = [0, 1, 2, 3].filter((i) => !current.includes(i));
  const readySeat = current.map((i) => i >= 0 ? i : newcomers.shift()!);
  const rdyLine = (s: number) => {
    const i = readySeat[s], x = v.seats[i];
    const rm = v.host && v.stage === 'result' && x?.bot && current[s] >= 0 ? `<button type="button" class="rmbot" data-act="removeBot" data-seat="${i}" aria-label="${esc(t('removeAI'))}" title="${esc(t('removeAI'))}">${C.svg('close')}</button>` : '';
    const who = current[s] < 0 && x ? esc(nameOfSeat(i)) + ' ' : '';
    const tag = v.stage !== 'result' || !x ? '' : isReady(i)
      ? `<b class="rdytag on">${who}✓ ${esc(t('readyTag'))}</b>` : `<b class="rdytag">${who}${esc(t('waitTag'))}</b>`;
    const tags = `${s === r.winner ? `<b class="wtag">${esc(t('winnerTag'))}</b>` : ''}${youTag(s)}${dlrTag(s)}`;
    return tags || tag || rm ? `<span class="rdyline">${tags}${tag}${rm}</span>` : '';
  };
  const order = [0, 1, 2, 3].map((i) => ((r.winner ?? C.me()) + i) % 4);
  const sum = (s: number, kind: string) => r.transfers.filter((x: any) => x.kind === kind && (x.from === s || x.to === s)).reduce((a: number, x: any) => a + (x.to === s ? x.money : -x.money), 0);
  // 没胡的人按规则连手里的暗刻一起算（RULES 例子），桌上名牌只算亮出来的：两边数字不一样时标一句，免得看着对不上（老大 12-13）
  const cpung = (s: number) => s !== r.winner && !!r.players?.[s]?.score.items?.some((it: any) => it.k === 'pung:concealed');
  const rows = order.map((s) => {
    const P = r.players?.[s];
    const pts = P ? P.score.points : 0;
    const tw = sum(s, 'win'), mu = sum(s, 'diff');
    const x = v.seats[current[s]];
    const av = !x ? `<span class="av av-txt" aria-hidden="true">${esc(Array.from(nameOf(s))[0] ?? '')}</span>` : C.avatar(current[s]);
    const lbl = `${esc(lang === 'zh' ? windShort(windOf(s)) : windWord(windOf(s)))} · ${esc(nameOf(s))}`;
    // 胡家的明细在上面；未胡家的在这一行下面
    const hasDetail = !!P && s !== r.winner;
    const open = hasDetail && (W || opened.has(s));
    const name = hasDetail && !W
      ? `<button type="button" class="st-tog" data-act="stToggle" data-v="${s}" aria-expanded="${open}" aria-controls="st-dt-${s}" title="${esc(L('牌点怎么来的', 'How these points add up'))}">${av}<span class="st-nm">${lbl}</span><i class="chev" aria-hidden="true">${C.svg('next')}</i></button>`
      : `<span class="st-tog st-static">${av}<span class="st-nm">${lbl}</span></span>`;
    const detail = open ? `<tr class="dt" id="st-dt-${s}"><td colspan="6"><div class="st-detail">${scoreBlock(P.score, null, s)}</div></td></tr>` : '';
    return `<tr class="st-row${s === myRow ? ' mine' : ''}${s === r.winner ? ' wr' : ''}${open ? ' open' : ''}" data-seat="${s}"><td class="who"><div>${name}${rdyLine(s)}</div></td>
      <td>${pts}${P?.score.liezi ? ` <small>${esc(t('capped'))}</small>` : ''}${cpung(s) ? ` <small class="cpung">${esc(L('含暗刻', 'incl. concealed'))}</small>` : ''}</td>
      <td class="${tw > 0 ? 'pos' : tw < 0 ? 'neg' : ''}">${tw ? fmt(tw) : '—'}</td>
      <td class="${mu > 0 ? 'pos' : mu < 0 ? 'neg' : ''}">${mu ? fmt(mu) : '—'}</td>
      <td class="tot ${r.money[s] > 0 ? 'pos' : r.money[s] < 0 ? 'neg' : ''}">${fmt(r.money[s])}</td>
      <td class="cum">${x ? fmt(x.score) : '—'}</td></tr>${detail}`;
  }).join('');
  const table = `<table class="pay"><thead><tr><th>${esc(t('colSeat'))}</th><th>${esc(t('colPoints'))}</th><th>${esc(t('colToWinner'))}</th><th>${esc(t('colMutual'))}</th><th>${esc(t('colTotal'))}</th><th>${esc(t('colScore'))}</th></tr></thead><tbody>${rows}</tbody></table>`;
  // 每一笔：谁付谁、式子、钱（先付胡家，再未胡家之间）
  const xs = r.transfers.slice().sort((a: any, b: any) => (a.kind === b.kind ? 0 : a.kind === 'win' ? -1 : 1));
  const xfer = xs.length ? `<div class="st-xfer"><h3>${esc(t('payTitle'))}</h3><ul class="xfer">${xs.map((x: any) =>
    `<li><span class="pr">${esc(whoShort(x.from))} → ${esc(whoShort(x.to))}</span><span class="math">${esc(xferText(x, points, whoShort))}</span><b>${x.money}</b></li>`).join('')}</ul></div>` : '';

  const big = myRow >= 0 ? `<span class="big ${r.money[myRow] >= 0 ? 'pos' : 'neg'}">${fmt(r.money[myRow])}</span>` : '';
  const ready = v.ready?.[v.me];
  const waiting = [0, 1, 2, 3].filter((s) => v.seats[s] && !isReady(s));
  // 「座位」人人都能开：换座、选座在这里（老大 12-12）；房主另外能请电脑离座
  // 五局终局有真人没准备就断线：fiveFoot 一个结果同时决定这格的文字和点击（skip 才会发 skipOffline）
  const ff = S.watch ? null : fiveFoot(v);
  if (ff) fiveFootTrack(ff.kind);
  const foot = !ff ? '' : `${ff.kind === 'normal' ? '' : fiveSkipHint()}<button type="button" class="btn ghost sm" data-act="seats">${C.svg('seats')}${esc(t('seats'))}</button>
    ${ff.kind === 'wait' ? `<span class="muted wait">${esc(t('waitFor', { names: ff.names.map(nameOfSeat).join(lang === 'zh' ? '、' : ', ') }))}</span>`
      : ff.kind === 'normal' && ready ? `<span class="muted wait">${esc(waiting.length ? t('waitFor', { names: waiting.map(nameOfSeat).join(lang === 'zh' ? '、' : ', ') }) : t('ready'))}</span>` : fiveNextBtn(v, ff.kind)}`;
  // 五局赛：第 5 局成绩单盖在最上面（战报做主视觉，这局的胡牌和单局分跟原结算一起收在「看本局结算」里）；第 1–4 局只加一条紧凑赛况
  const fiveTop = !fv ? '' : fv.done ? fiveReport(fv, { svg: C.svg, rawOpen: five.raw, busy: five.busy }) : fiveStrip(fv, five.board, C.svg);
  const detail = fv?.done && !five.raw ? '' : `${reviewSection(v, !!S.watch, C)}<div class="st-grid${top ? '' : ' draw'}">${top}<div class="sh-pay">${table}</div>${xfer}${C.aiPanel()}</div>`;
  return `<div class="veil"><section class="sheet settle" role="dialog" aria-label="${esc(t('settleTitle'))}">
    ${fv?.done && !five.raw ? '' : `<div class="sh-head">${head}${big}</div>`}
    <div class="st-body" data-keep-scroll="settle:${esc(key)}">${fiveTop}${detail}</div>
    <div class="sh-foot"><span class="foot-l">${S.watch ? C.ib('exit', t('leaveWatch'), 'leave') : C.ib('exit', t('leave'), 'leave')}${C.langBtn()}${C.footExtra ? C.footExtra() : ''}</span>${foot}</div></section></div>`;
}
