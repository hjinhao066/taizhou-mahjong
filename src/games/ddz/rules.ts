// 斗地主规则配置（DDZ.md 第 1–3 节）。所有可调的取舍都在这里，默认值照 DDZ.md。

export type DdzMode = 'classic' | 'four';
export type BidMode = 'score' | 'rob';

export interface DdzRules {
  mode: DdzMode;
  players: 3 | 4;
  decks: 1 | 2;
  /** 每人起手张数、底牌张数 */
  handSize: number;
  bottom: number;
  /** 叫地主：叫分（1–maxBid 分，叫满直接当地主）或抢地主（叫一次、每抢一次 ×2） */
  bidMode: BidMode;
  maxBid: number;
  /** 都不叫：重发几次，之后强制第一个叫的人当地主（叫 1 分）；0 = 一直重发 */
  redealLimit: number;
  /** 顺子最少几张、连对最少几对、飞机最少几个三张；顺子、连对、飞机最大到 A（2 和王不能连） */
  minStraight: number;
  minPairChain: number;
  minPlane: number;
  /** 三带一（带单张）能不能出；false = 只能三带二（四人两副牌常见） */
  trioSingle: boolean;
  /** 四带二（两单或两对）能不能出；四带二不是炸弹 */
  fourWithTwo: boolean;
  /** 带牌里能不能有两张王（等于把王炸拆开当翅膀） */
  kickerRocket: boolean;
  /** 四带二的两张单牌能不能是一对（4444+55），DDZ.md 1.3 */
  fourTwoPair: boolean;
  /** 抢地主：每抢一次 ×2（经典）还是 +1（四人，QQ 欢乐四人） */
  robStep: 'double' | 'add';
  /** 抢地主：有人抢过以后，叫地主的人能不能再抢一次（DDZ.md 1.2，没有来源，默认不能） */
  callerReRob: boolean;
  /** 炸弹怎么翻倍：double = 每个炸弹、王炸 ×2（经典）；qq4 = 4、5 张不翻，6、7 张 ×2，8 张和天王炸 ×3（DDZ.md 2.5） */
  bombScale: 'double' | 'qq4';
  /** 春天、反春 ×2 */
  spring: boolean;
  /** 倍数封顶（不含底分），0 = 不封顶 */
  capMult: number;
  /** 底分 */
  base: number;
}

export const CLASSIC: DdzRules = {
  mode: 'classic', players: 3, decks: 1, handSize: 17, bottom: 3,
  bidMode: 'score', maxBid: 3, redealLimit: 3,
  minStraight: 5, minPairChain: 3, minPlane: 2,
  trioSingle: true, fourWithTwo: true, kickerRocket: false, fourTwoPair: true,
  robStep: 'double', callerReRob: true, bombScale: 'double', spring: true,
  capMult: 0, base: 1,
};

export const FOUR: DdzRules = {
  mode: 'four', players: 4, decks: 2, handSize: 25, bottom: 8,
  bidMode: 'score', maxBid: 3, redealLimit: 3,
  minStraight: 5, minPairChain: 3, minPlane: 2,
  trioSingle: false, fourWithTwo: false, kickerRocket: false, fourTwoPair: false,
  robStep: 'add', callerReRob: false, bombScale: 'qq4', spring: true,
  capMult: 0, base: 1,
};

/**
 * 四人两副牌：老大 12-13 先只上经典 3 人，经典上线后同意打开四人（首页、大厅可选 3 人 / 4 人，默认 3 人）。
 * 开关留着：改成 false 时页面不给选、服务器不让开（DDZ.md 4.1），出问题能一行关掉。
 */
export const FOUR_ENABLED = true;

export const rulesFor = (mode: DdzMode, over: Partial<DdzRules> = {}): DdzRules => ({ ...(mode === 'four' ? FOUR : CLASSIC), ...over });
