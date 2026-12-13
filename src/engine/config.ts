// 所有规则数值都在这里（RULES.md 第 1–5 节），改规则只改这里。
export interface RuleConfig {
  handSize: number; // 起手张数（庄家多 1）
  /** 有没有得（赖子）。false = 无赖子版（RULES.md 7）：不翻得、白板固定当花、跟得有关的番和胡都不算 */
  wilds: boolean;
  /** 无赖子局里「无得」给几番。默认 0（人人都没有得，加 1 番等于每把翻倍）；想留就改成 1 */
  noWildsFan: number;
  reserveTiles: number; // 牌墙剩这么多张就流局
  baseHu: number; // 胡家底胡
  cap: number; // 封顶（劣子）
  roundTo: number; // 牌点进位单位
  moneyDivisor: number; // 牌点 ÷ 10 = 钱
  hu: {
    pungSimple: number; pungHonor: number; // 明刻
    concealedPungSimple: number; concealedPungHonor: number; // 暗刻
    exposedKongSimple: number; exposedKongHonor: number; // 明杠（含补杠）
    concealedKongSimple: number; concealedKongHonor: number; // 暗杠
    pairSeatWind: number; pairDragon: number; // 将：门风、中发
    flower: number; // 每张亮出的白板（花）
    singleWait: number; selfDraw: number; closedWait: number; edgeWait: number; // 单吊 自摸 嵌档 靠柄
  };
  fan: {
    flower: number; seatWindPung: number; dragonPung: number;
    pureSuit: number; mixedSuit: number; allPungs: number; pingHu: number;
    wildCount: Record<number, number>; // 手里得的张数 → 番
    wildNatural: number; // 得还原（每张）
    kongBloom: number; robKong: number; lastTile: number; bigHook: number; selfDrawWild: number;
    fourWinds: number;
  };
  /** 点炮胡时，胡的那张凑成的刻子按明刻算 */
  discardPungIsExposed: boolean;
  /** 未胡家胡数也算手里的暗刻和将 */
  loserCountsConcealed: boolean;
  /** 未胡家手里有 3 张及以上得：算这么多胡、加这么多番（老大 12-12：庄家输了手里三个赖子也要算钱） */
  loserWild3: { hu: number; fan: number };
  /** 扔弹：每连庄一次，每家付给胡家的钱多加这么多（RULES.md 5.6，老大 12-12 定 5）；0 = 关掉 */
  rengDanStep?: number;
  /** 得（赖子）能不能打出（RULES.md 1，老大 12-12 定默认不能；能打的牌全是得时例外） */
  canDiscardWild?: boolean;
}

/**
 * RULES.md v2 第 6 节（老大 12-13）：13 张版白板不当花，顶替本局得原来那张牌（无赖子版当普通字牌）。
 * 引擎还没实现（game.ts 里白板仍然一律当花）。界面上的说明（首页卡片、教程、规则页）都看这个开关：
 * 引擎实现了就改成 true，说明跟着一起变；没实现前保持 false，免得说明和实际打法对不上。
 */
export const WHITE_SUB_13 = false;

export const DEFAULT_RULES: RuleConfig = {
  handSize: 16,
  wilds: true,
  noWildsFan: 0,
  reserveTiles: 16,
  baseHu: 10,
  cap: 400,
  roundTo: 10,
  moneyDivisor: 10,
  hu: {
    pungSimple: 2, pungHonor: 4,
    concealedPungSimple: 4, concealedPungHonor: 8,
    exposedKongSimple: 8, exposedKongHonor: 16,
    concealedKongSimple: 16, concealedKongHonor: 32,
    pairSeatWind: 2, pairDragon: 2,
    flower: 4,
    singleWait: 2, selfDraw: 2, closedWait: 2, edgeWait: 2,
  },
  fan: {
    flower: 1, seatWindPung: 1, dragonPung: 1,
    pureSuit: 4, mixedSuit: 2, allPungs: 2, pingHu: 1,
    wildCount: { 0: 1, 1: 0, 2: 1, 3: 2, 4: 2 },
    wildNatural: 1,
    kongBloom: 1, robKong: 1, lastTile: 1, bigHook: 1, selfDrawWild: 1,
    fourWinds: 13,
  },
  discardPungIsExposed: true,
  loserCountsConcealed: true,
  loserWild3: { hu: 8, fan: 2 },
  rengDanStep: 5,
  canDiscardWild: false,
};

/** 牌数版本：16 张（椒江，默认）或 13 张（快速，RULES.md 第 6 节）。只改起手张数，其余规则全一样 */
export type Variant = 16 | 13;
export const VARIANTS: Variant[] = [16, 13];
/** 房间设置 → 这一局的规则：张数（16/13）和有没有得（RULES.md 6、7）互不影响，共 4 种组合 */
export function rulesFor(v: Variant | undefined, base: RuleConfig = DEFAULT_RULES, wilds = true): RuleConfig {
  let r = base;
  if (v === 13) r = { ...r, handSize: 13 };
  if (!wilds) r = { ...r, wilds: false };
  return r;
}

/** 房间节奏（不是规则，是体验参数） */
export interface TimingConfig {
  turnMs: number; // 轮到自己出牌的时限，超时托管
  claimMs: number; // 吃碰杠胡的考虑时限
  offlineMs: number; // 掉线玩家托管出牌的延迟
  botMinMs: number; botMaxMs: number; // 电脑玩家思考时间
  aiHardMs: number; // 大模型一步最多等多久，过了规则机器人接手
  /** 只剩一个真人在线时，牌局卡在等他（在线不动或掉线）累计这么久就作废这局（老大 12-12：5～10 分钟） */
  voidMs: number;
  /** 电脑轮到出牌时额外多等的时间（按房间的出牌速度）：慢 ≈ 每家 5 秒，让真人看得清 */
  paceMs: Record<Pace, number>;
}
export type Pace = 'slow' | 'normal' | 'fast';
export const PACES: Pace[] = ['slow', 'normal', 'fast'];
export const DEFAULT_TIMING: TimingConfig = {
  turnMs: 35000, claimMs: 30000, offlineMs: 1500, botMinMs: 700, botMaxMs: 1400, aiHardMs: 9000, voidMs: 10 * 60_000,
  paceMs: { slow: 4300, normal: 1600, fast: 0 },
};
