// 算分：胡数、番数、牌点（RULES.md 5.1–5.3）
import { DEFAULT_RULES, capOf, type RuleConfig } from './config';
import { Group, enumerateDecomps } from './hu';
import { countsOf, isDragon, isSuit, isTerminalOrHonor, isWind, kindName, suitOf, EAST, NORTH, WHITE } from './tiles';

/** 中、发；13 张无赖子版白板也算，和中发一样（RULES.md 5.2「13 张无赖子版含白板」、6）。
 *  13 张有得的桌：白板顶替得原来那张牌，手里不会以白板出现；得是白板时剩下的白板是得，得还原成白板不算中发（找虫 12-13） */
const dragonFor = (k: number, cfg: RuleConfig) => isDragon(k) || (k === WHITE && cfg.whiteIsFlower === false && cfg.wilds === false);

export type MeldType = 'chi' | 'peng' | 'mgang' | 'agang' | 'bgang';
export interface MeldLite { type: MeldType; kind: number }

/** label 是中文说明（日志、测试用）；界面按 k/t/n/why 用各自语言渲染 */
export interface ScoreItem { label: string; k?: string; t?: number; n?: number; why?: string; hu?: number; fan?: number }
export interface Score {
  hu: number; fan: number; items: ScoreItem[];
  raw: number; points: number; liezi: boolean;
  /** 胡家：算分用的那种拆法（牌点最高的），和胡的那张落在哪组哪个位置；结算页按它摆牌（老大 12-12） */
  groups?: Group[]; winAt?: [number, number];
}

export interface WinInput {
  seatWind: number; deKind: number; flowerKind: number;
  melds: MeldLite[]; flowers: number;
  /** 手里普通牌的 kind（已含胡的那张，如果那张不是得） */
  handKinds: number[];
  /** 手里得的张数（含胡的那张，如果是自摸得） */
  wilds: number;
  /** 胡的那张：kind；是得时为 'wild'；未知（庄家起手天胡）为 null */
  winTile: number | 'wild' | null;
  selfDraw: boolean; robKong: boolean; kongBloom: boolean; lastTile: boolean;
  /** 13 张版白板顶替的那种牌（-1 没有）。handKinds、melds 里白板已经按这种牌写；用来判清一色例外（RULES.md 6） */
  whiteAs?: number;
}

export function roundPoints(raw: number, cfg: RuleConfig): { points: number; liezi: boolean } {
  const r = Math.ceil(raw / cfg.roundTo) * cfg.roundTo;
  const cap = capOf(cfg);
  if (r >= cap) return { points: cap, liezi: true };
  return { points: r, liezi: false };
}

const meldName: Record<MeldType, string> = { chi: '吃', peng: '碰', mgang: '明杠', bgang: '明杠', agang: '暗杠' };

function meldHu(m: MeldLite, cfg: RuleConfig): number {
  const h = isTerminalOrHonor(m.kind);
  switch (m.type) {
    case 'chi': return 0;
    case 'peng': return h ? cfg.hu.pungHonor : cfg.hu.pungSimple;
    case 'mgang': case 'bgang': return h ? cfg.hu.exposedKongHonor : cfg.hu.exposedKongSimple;
    case 'agang': return h ? cfg.hu.concealedKongHonor : cfg.hu.concealedKongSimple;
  }
}
/** 刻、杠带的番（门风、中发） */
function pungFan(kind: number, seatWind: number, cfg: RuleConfig): ScoreItem[] {
  if (kind === seatWind) return [{ label: '门风', why: 'seatWind', fan: cfg.fan.seatWindPung }];
  if (dragonFor(kind, cfg)) return [{ label: '中发', why: 'dragon', fan: cfg.fan.dragonPung }];
  return [];
}

function mergeItem(label: string, parts: ScoreItem[], k?: string, t?: number): ScoreItem {
  const it: ScoreItem = { label, k, t };
  const why = parts.find((p) => p.why)?.why;
  if (why) it.why = why;
  let hu = 0, fan = 0;
  for (const p of parts) { hu += p.hu ?? 0; fan += p.fan ?? 0; }
  if (hu) it.hu = hu;
  if (fan) it.fan = fan;
  return it;
}

function sumItems(items: ScoreItem[]) {
  let hu = 0, fan = 0;
  for (const i of items) { hu += i.hu ?? 0; fan += i.fan ?? 0; }
  return { hu, fan };
}

/** 胡家：在所有拆法、所有「胡的那张落在哪组」里挑牌点最高的 */
export function scoreWinner(inp: WinInput, cfg: RuleConfig): Score {
  const c = countsOf(inp.handKinds);
  const decomps = enumerateDecomps(c, inp.wilds, (inp.whiteAs ?? -1) >= 0 ? [inp.flowerKind, WHITE] : [inp.flowerKind], [inp.deKind, inp.seatWind]);
  let best: Score | null = null;
  for (const groups of decomps) {
    // 胡的那张可能落在哪组的哪个位置（同一顺子里两张得，新摸的得可以是任一个得位，dir1 P0-01）
    const cands: [number, number][] = [];
    groups.forEach((g, gi) => {
      if (inp.winTile === null) { cands.push([gi, -1]); return; }
      for (let si = 0; si < g.slots.length; si++) {
        if (!(inp.winTile === 'wild' ? g.wild[si] : g.slots[si] === inp.winTile && !g.wild[si])) continue;
        cands.push([gi, si]);
        if (g.t !== 'chow') break; // 刻子、将里落在哪个位置算分都一样
      }
    });
    for (const [wi, ws] of cands) {
      const s = scoreOne(inp, groups, wi, ws, cfg);
      if (!best || s.points > best.points || (s.points === best.points && s.raw > best.raw)) best = { ...s, groups, winAt: [wi, ws] };
    }
  }
  if (!best) throw new Error('not a winning hand');
  return best;
}

/** 按指定拆法、胡的那张落在 winAt=[组, 位置] 算分（测试、对账用） */
export function scoreWith(inp: WinInput, groups: Group[], winAt: [number, number], cfg: RuleConfig): Score {
  return scoreOne(inp, groups, winAt[0], winAt[1], cfg);
}

function scoreOne(inp: WinInput, groups: Group[], wi: number, winSlot: number, cfg: RuleConfig): Score {
  const items: ScoreItem[] = [];
  const allKinds: number[] = [];
  let pungCount = 0, chowCount = 0;
  const windSet = new Set<number>();
  // 亮出的组
  for (const m of inp.melds) {
    const parts: ScoreItem[] = [];
    const h = meldHu(m, cfg);
    if (h) parts.push({ hu: h, label: '' });
    if (m.type !== 'chi') {
      pungCount++;
      parts.push(...pungFan(m.kind, inp.seatWind, cfg));
      if (isWind(m.kind)) windSet.add(m.kind);
      allKinds.push(m.kind);
    } else {
      chowCount++;
      allKinds.push(m.kind, m.kind + 1, m.kind + 2);
    }
    if (parts.length) items.push(mergeItem(`${meldName[m.type]} ${kindName(m.kind)}`, parts, 'meld:' + m.type, m.kind));
  }
  // 手里的组
  const win = groups[wi];
  let natural = 0;
  for (const g of groups) {
    g.slots.forEach((k, si) => { if (g.wild[si] && k === inp.deKind) natural++; });
    allKinds.push(...g.slots);
    if (g.t === 'pung') {
      pungCount++;
      if (isWind(g.k)) windSet.add(g.k);
      const exposed = cfg.discardPungIsExposed && g === win && !inp.selfDraw;
      const h = isTerminalOrHonor(g.k);
      const hu = exposed ? (h ? cfg.hu.pungHonor : cfg.hu.pungSimple) : (h ? cfg.hu.concealedPungHonor : cfg.hu.concealedPungSimple);
      items.push(mergeItem(`${exposed ? '明刻' : '暗刻'} ${kindName(g.k)}`, [{ label: '', hu }, ...pungFan(g.k, inp.seatWind, cfg)], exposed ? 'pung:exposed' : 'pung:concealed', g.k));
    } else if (g.t === 'chow') {
      chowCount++;
    } else {
      if (isWind(g.k)) windSet.add(g.k);
      if (g.k === inp.seatWind) items.push({ label: `将 ${kindName(g.k)}（门风）`, k: 'pair', t: g.k, why: 'seatWind', hu: cfg.hu.pairSeatWind });
      else if (dragonFor(g.k, cfg)) items.push({ label: `将 ${kindName(g.k)}`, k: 'pair', t: g.k, why: 'dragon', hu: cfg.hu.pairDragon });
    }
  }
  // 白板（花）
  if (inp.flowers > 0) {
    items.push({ label: `花 ×${inp.flowers}`, k: 'flower', n: inp.flowers, hu: cfg.hu.flower * inp.flowers, fan: cfg.fan.flower * inp.flowers });
  }
  // 胡法
  let waitKind: 'single' | 'closed' | 'edge' | 'open' | 'pung' | 'none' = 'none';
  if (winSlot >= 0) {
    if (win.t === 'pair') waitKind = 'single';
    else if (win.t === 'pung') waitKind = 'pung';
    else if (winSlot === 1) waitKind = 'closed';
    else if ((win.k % 9 === 0 && winSlot === 2) || (win.k % 9 === 6 && winSlot === 0)) waitKind = 'edge';
    else waitKind = 'open';
  }
  if (waitKind === 'single') items.push({ label: '单吊', k: 'single', hu: cfg.hu.singleWait });
  if (waitKind === 'closed') items.push({ label: '嵌档', k: 'closed', hu: cfg.hu.closedWait });
  if (waitKind === 'edge') items.push({ label: '靠柄', k: 'edge', hu: cfg.hu.edgeWait });
  if (inp.selfDraw) items.push({ label: '自摸', k: 'selfDraw', hu: cfg.hu.selfDraw });
  // 花色
  const suits = new Set<number>();
  let honors = false;
  for (const k of allKinds) { if (isSuit(k)) suits.add(suitOf(k)); else honors = true; }
  // 13 张版清一色例外（RULES.md 6）：白板（顶替那种牌，不是得）做了将、刻、杠就只算混一色；在顺子里照算清一色
  const wa = inp.whiteAs ?? -1;
  const whiteSet = wa >= 0 && (inp.melds.some((m) => m.type !== 'chi' && m.kind === wa) || groups.some((g) => g.t !== 'chow' && g.slots.some((k, si) => k === wa && !g.wild[si])));
  if (suits.size === 1 && !honors && !whiteSet) items.push({ label: '清一色', k: 'pure', fan: cfg.fan.pureSuit });
  else if (suits.size === 1) items.push({ label: '混一色', k: 'mixed', fan: cfg.fan.mixedSuit });
  const pairCount = groups.filter((g) => g.t === 'pair').length;
  if (chowCount === 0) items.push({ label: '碰碰胡', k: 'allPungs', hu: cfg.hu.allPungs ?? DEFAULT_RULES.hu.allPungs }); // v2：加胡不加番；上线时正在打的旧存档规则里没有这项
  if (pungCount === 0 && pairCount === 1 && waitKind === 'open') items.push({ label: '平胡', k: 'ping', fan: cfg.fan.pingHu });
  // 得（无赖子版：得相关的番一律不算，「无得」按 noWildsFan，RULES.md 7）
  if (cfg.wilds !== false) {
    const wf = cfg.fan.wildCount[inp.wilds] ?? 0;
    if (wf) items.push({ label: inp.wilds === 0 ? '无得' : `${inp.wilds} 张得`, k: 'wilds', n: inp.wilds, fan: wf });
    if (natural > 0) items.push({ label: `得还原 ×${natural}`, k: 'natural', n: natural, fan: cfg.fan.wildNatural * natural });
  } else if (cfg.noWildsFan) items.push({ label: '无得', k: 'wilds', n: 0, fan: cfg.noWildsFan });
  if (inp.kongBloom && inp.selfDraw) items.push({ label: '杠上开花', k: 'kongBloom', fan: cfg.fan.kongBloom });
  if (inp.robKong) items.push({ label: '抢杠胡', k: 'robKong', fan: cfg.fan.robKong });
  if (inp.lastTile && inp.selfDraw) items.push({ label: '海底捞月', k: 'lastTile', fan: cfg.fan.lastTile });
  if (groups.length === 1 && groups[0].t === 'pair') items.push({ label: '大吊车', k: 'bigHook', fan: cfg.fan.bigHook });
  if (cfg.wilds !== false && inp.selfDraw && inp.winTile === 'wild') items.push({ label: '自摸得', k: 'selfDrawWild', fan: cfg.fan.selfDrawWild });
  let fourWinds = true;
  for (let k = EAST; k <= NORTH; k++) if (!windSet.has(k)) fourWinds = false;
  if (fourWinds) items.push({ label: '四风会齐', k: 'fourWinds', fan: cfg.fan.fourWinds });

  items.push({ label: '底胡', k: 'base', hu: cfg.baseHu });
  const { hu, fan } = sumItems(items);
  const raw = hu * 2 ** fan;
  const { points, liezi } = roundPoints(raw, cfg);
  return { hu, fan, items, raw, points, liezi };
}

/** 满贯：亮出 4 张花直接胡，按封顶 */
export function scoreManguan(flowers: number, cfg: RuleConfig): Score {
  return { hu: 0, fan: 0, items: [{ label: `${flowers} 张花满贯`, k: 'manguan', n: flowers }], raw: capOf(cfg), points: capOf(cfg), liezi: true };
}

export interface LoserInput {
  seatWind: number; melds: MeldLite[]; flowers: number;
  /** 手里普通牌（不含得） */
  handKinds: number[];
  /** 手里得的张数 */
  wilds?: number;
}
/** 未胡家：只算刻、杠、将和花；番只算花、门风刻杠、中发刻杠 */
export function scoreLoser(inp: LoserInput, cfg: RuleConfig): Score {
  const items: ScoreItem[] = [];
  for (const m of inp.melds) {
    if (m.type === 'chi') continue;
    items.push(mergeItem(`${meldName[m.type]} ${kindName(m.kind)}`, [{ label: '', hu: meldHu(m, cfg) }, ...pungFan(m.kind, inp.seatWind, cfg)], 'meld:' + m.type, m.kind));
  }
  if (cfg.loserCountsConcealed) {
    const c = countsOf(inp.handKinds);
    let pairDone = false;
    for (let k = 0; k < c.length; k++) {
      if (c[k] >= 3) {
        const h = isTerminalOrHonor(k);
        items.push(mergeItem(`暗刻 ${kindName(k)}`, [{ label: '', hu: h ? cfg.hu.concealedPungHonor : cfg.hu.concealedPungSimple }, ...pungFan(k, inp.seatWind, cfg)], 'pung:concealed', k));
      }
    }
    for (let k = 0; k < c.length && !pairDone; k++) {
      if (c[k] !== 2) continue;
      if (k === inp.seatWind) { items.push({ label: `将 ${kindName(k)}（门风）`, k: 'pair', t: k, why: 'seatWind', hu: cfg.hu.pairSeatWind }); pairDone = true; }
      else if (dragonFor(k, cfg)) { items.push({ label: `将 ${kindName(k)}`, k: 'pair', t: k, why: 'dragon', hu: cfg.hu.pairDragon }); pairDone = true; }
    }
  }
  if (inp.flowers > 0) items.push({ label: `花 ×${inp.flowers}`, k: 'flower', n: inp.flowers, hu: cfg.hu.flower * inp.flowers, fan: cfg.fan.flower * inp.flowers });
  const w = inp.wilds ?? 0;
  if (cfg.wilds !== false && w >= 3 && cfg.loserWild3) items.push({ label: `${w} 张得`, k: 'wilds', n: w, hu: cfg.loserWild3.hu, fan: cfg.loserWild3.fan });
  const { hu, fan } = sumItems(items);
  const raw = hu * 2 ** fan;
  const { points, liezi } = roundPoints(raw, cfg);
  return { hu, fan, items, raw, points, liezi };
}
