// 斗地主「规则」页（DDZ.md 第 1 节，第 5 节老大 12-13 定的选项）。数值取自规则配置，改配置这里跟着变。
// 例子牌用点数串写（T=10，X=小王，D=大王，空格分组），单测拿引擎逐个认一遍，写错的例子过不了。
import { bombMult, type ComboType } from '../../games/ddz/combo';
import { rulesFor, type BidMode, type DdzMode, type DdzRules } from '../../games/ddz/rules';
import { lang } from './i18n';

const L = (zh: string, en: string) => (lang === 'zh' ? zh : en);

/** 牌型表里的例子：type 是引擎认出来应该是的牌型 */
export interface Example { type: ComboType; hand: string }
export const EXAMPLES: Record<string, Example[]> = {
  single: [{ type: 'single', hand: '5' }],
  pair: [{ type: 'pair', hand: '55' }],
  trio: [{ type: 'trio', hand: '555' }],
  trio1: [{ type: 'trio1', hand: '555 8' }],
  trio2: [{ type: 'trio2', hand: '555 88' }],
  straight: [{ type: 'straight', hand: '34567' }],
  pairChain: [{ type: 'pairChain', hand: '334455' }],
  plane: [{ type: 'plane', hand: '333444' }],
  wings: [{ type: 'plane1', hand: '333444 7 9' }, { type: 'plane2', hand: '333444 77 99' }],
  four2: [{ type: 'four2', hand: '5555 3 8' }, { type: 'four22', hand: '5555 33 88' }],
  bomb: [{ type: 'bomb', hand: '5555' }],
  rocket: [{ type: 'rocket', hand: 'X D' }],
};
/** 正文里说「可以」的带牌（单测：引擎要认）和「不行」的（单测：引擎要拒） */
export const KICKER_OK = ['333444 55', '5555 33', '333444 X 5'];
export const KICKER_BAD = ['333444 3 5', '333444 X D', '5555 X D', '333444 5555', '5555 66 66'];
/** 四人两副那一节的例子（单测按四人规则逐个认）：ok 要认成 type，bad 要拒；beats 是「前一个压得住后一个」 */
export const FOUR_OK: Example[] = [
  { type: 'trio2', hand: '555 88' }, { type: 'plane2', hand: '333444 77 99' }, { type: 'pair', hand: 'XX' }, { type: 'pair', hand: 'DD' },
  { type: 'bomb', hand: '2222' }, { type: 'bomb', hand: '33333' }, { type: 'bomb', hand: '666666' }, { type: 'bomb', hand: '88888888' }, { type: 'rocket', hand: 'XX DD' },
];
export const FOUR_BAD = ['555 8', '333444 7 9', '5555 3 8', '5555 33 88', 'X D', 'XX D'];
export const FOUR_BEATS: [string, string][] = [['33333', '2222'], ['666666', 'AAAAA'], ['88888888', '2222222'], ['XX DD', '88888888'], ['XX', '22'], ['DD', 'XX']];

const rk = (c: string) => (c === 'T' ? '10' : c === 'X' ? L('小王', 'BJ') : c === 'D' ? L('大王', 'RJ') : c);
/** 「555+8」「小王+大王」 */
export const handText = (h: string) => h.split(' ').map((g) => [...g].map(rk).join('')).join('+');
const hand = (h: string) => `<span class="hd num">${handText(h)}</span>`;

/** 规则页正文。R 是三人经典的规则（带房间的叫法）；curMode 是房间的玩法（首页不给），四人房间把「四人两副」一节放最前面 */
export function ddzRulesHTML(R: DdzRules, cur?: BidMode, curMode?: DdzMode): string {
  const tag = (m: BidMode) => (cur === m ? ` <span class="cur">${L('本房间', 'This room')}</span>` : '');
  const four = fourHTML(rulesFor('four', { bidMode: R.bidMode }), curMode === 'four');
  return curMode === 'four' ? four + classicHTML(R, tag, curMode) : classicHTML(R, tag, curMode) + four;
}

function classicHTML(R: DdzRules, tag: (m: BidMode) => string, curMode?: DdzMode): string {
  const ex = (k: string) => EXAMPLES[k].map((e) => hand(e.hand)).join(L('、', ', '));
  const n = R.redealLimit;
  const redeal = n > 0
    ? L(`都不叫就重新发牌，换下一个人先叫。连着 ${n} 次没人叫，第 ${n} 副牌第一个叫的人直接当地主，按 1 分算。`,
      `If nobody bids, the cards are redealt and the next player bids first. After ${n} deals in a row with no bid, the first bidder of deal ${n} becomes the landlord at 1 point.`)
    : L('都不叫就重新发牌，换下一个人先叫。', 'If nobody bids, the cards are redealt and the next player bids first.');
  const rows: [string, string, string][] = [
    [L('单张', 'Single'), ex('single'), ''],
    [L('对子', 'Pair'), ex('pair'), L('大小王不算对子，是王炸', 'The two jokers are not a pair: they are the rocket')],
    [L('三张', 'Trio'), ex('trio'), ''],
    [L('三带一', 'Trio + single'), ex('trio1'), L('带一张单牌', 'Plus one single card')],
    [L('三带二', 'Trio + pair'), ex('trio2'), L('带一对', 'Plus one pair')],
    [L('顺子', 'Straight'), ex('straight'), L(`${R.minStraight} 张及以上连着的单牌，最大到 A，不能有 2 和王`, `${R.minStraight} or more singles in a row, up to A; no 2s or jokers`)],
    [L('连对', 'Pair chain'), ex('pairChain'), L(`${R.minPairChain} 对及以上连着的对子，最大到 A`, `${R.minPairChain} or more pairs in a row, up to A`)],
    [L('飞机', 'Airplane'), ex('plane'), L(`${R.minPlane} 组及以上连着的三张，最大到 A`, `${R.minPlane} or more trios in a row, up to A`)],
    [L('飞机带翅膀', 'Airplane + wings'), ex('wings'), L('每组三张带一张单牌或一对，单、对不能混带', 'One single or one pair per trio; no mixing singles and pairs')],
    [L('四带二', 'Four + two'), ex('four2'), L(`带两张单牌或两对。不是炸弹，炸弹能压它${R.fourTwoPair ? `；两张单牌可以是一对，如 ${hand('5555 33')}` : ''}`,
      `Plus two singles or two pairs. Not a bomb: any bomb beats it${R.fourTwoPair ? `. The two singles may be a pair, e.g. ${hand('5555 33')}` : ''}`)],
    [L('炸弹', 'Bomb'), ex('bomb'), L('四张同点', 'Four of a kind')],
    [L('王炸', 'Rocket'), ex('rocket'), L('最大的牌', 'The highest play')],
  ];
  const combo = `<table class="rt rt-combo"><thead><tr><th>${L('牌型', 'Type')}</th><th>${L('例子', 'Example')}</th><th>${L('说明', 'Notes')}</th></tr></thead><tbody>${rows.map(([a, b, c]) => `<tr><td><b>${a}</b></td><td>${b}</td><td>${c}</td></tr>`).join('')}</tbody></table>`;
  const capLine = R.capMult > 0
    ? L(`倍数最高 ${R.capMult} 倍。`, `The multiplier is capped at ${R.capMult}.`)
    : L('倍数不封顶。', 'The multiplier has no cap.');
  const robX = R.robStep === 'double' ? L('×2', '×2') : L('+1', '+1');
  const mult = `<table class="rt rt-mult"><thead><tr><th>${L('什么时候', 'When')}</th><th>${L('倍数', 'Multiplier')}</th></tr></thead><tbody>
    <tr><td>${L('叫分', 'Bidding')}</td><td>${L(`叫几分从几倍起（1–${R.maxBid}）`, `Starts at the bid (1–${R.maxBid})`)}</td></tr>
    <tr><td>${L('抢地主', 'Grab')}</td><td>${L(`从 1 倍起，每抢一次 ${robX}`, `Starts at 1, ${robX} per grab`)}</td></tr>
    <tr><td>${L('每打出一个炸弹或王炸', 'Each bomb or rocket played')}</td><td class="num">×2</td></tr>
    ${R.spring ? `<tr><td><b>${L('春天', 'Spring')}</b>${L('：', ': ')}${L('地主出完，两个农民一张牌都没出过', 'the landlord goes out before either peasant plays a card')}</td><td class="num">×2</td></tr>
    <tr><td><b>${L('反春', 'Reverse spring')}</b>${L('：', ': ')}${L('农民先出完，地主只出过第一手', 'a peasant goes out and the landlord played only the first lead')}</td><td class="num">×2</td></tr>` : ''}
  </tbody></table>`;
  // 例子：叫 3 分，一个炸弹、一个王炸，春天
  let m = R.maxBid * 2 * 2 * (R.spring ? 2 : 1);
  if (R.capMult > 0) m = Math.min(m, R.capMult);
  const unit = R.base * m;
  const pay = `<table class="rt rt-pay"><thead><tr><th></th><th>${L('地主', 'Landlord')}</th><th>${L('每个农民', 'Each peasant')}</th></tr></thead><tbody>
    <tr><td>${L('地主赢', 'Landlord wins')}</td><td class="num">${L('+2 份', '+2 units')}</td><td class="num">${L('−1 份', '−1 unit')}</td></tr>
    <tr><td>${L('农民赢', 'Peasants win')}</td><td class="num">${L('−2 份', '−2 units')}</td><td class="num">${L('+1 份', '+1 unit')}</td></tr></tbody></table>`;
  const head = curMode === 'four' ? `<h2>${L('三人经典', 'Classic 3 players')}</h2><p class="note">${L('下面是三人一副牌的完整规则；四人两副除了上面写的不同，其余照这个。', 'The full rules for 3 players with one deck. Four players follow them except for the differences above.')}</p>` : '';
  return `${head}<h2>${L('牌和发牌', 'Cards and deal')}</h2><ul>
    <li>${L(`一副牌 54 张。大小：大王 > 小王 > 2 > A > K > Q > J > 10 > … > 3，不分花色。`, `One 54-card deck. Order: Red Joker > Black Joker > 2 > A > K > Q > J > 10 > … > 3. Suits do not matter.`)}</li>
    <li>${L(`每人 ${R.handSize} 张，留 ${R.bottom} 张底牌。地主拿走底牌（亮给大家看），一个人打两个农民。`, `Each player gets ${R.handSize} cards; ${R.bottom} go face down. The landlord takes them (shown to everyone) and plays alone against two peasants.`)}</li>
    <li>${L('谁先出完手里的牌，谁那一方赢。轮到的顺序是逆时针，下家在你右边。', 'Whoever runs out of cards first wins for their side. Play goes counterclockwise: the next player is on your right.')}</li></ul>
  <h2>${L('叫地主', 'Choosing the landlord')}</h2>
  <h3>${L('叫分（默认）', 'Bidding (default)')}${tag('score')}</h3><ul>
    <li>${L(`第一个叫的人每副牌轮换。从他开始，每人叫一次：1 到 ${R.maxBid} 分，或不叫；要比前面叫的高。`, `The first bidder rotates every deal. Starting there, each player bids once: 1 to ${R.maxBid} points or pass, higher than any earlier bid.`)}</li>
    <li>${L(`有人叫 ${R.maxBid} 分直接当地主；不然一圈下来叫得最高的当。叫几分，倍数就从几开始。`, `A bid of ${R.maxBid} wins at once; otherwise the highest bid wins. The bid is the starting multiplier.`)}</li>
    <li>${redeal}</li></ul>
  <h3>${L('抢地主（房主在房间里可选）', 'Grab (host can switch in the room)')}${tag('rob')}</h3><ul>
    <li>${L('轮流问「叫地主」。有人叫了以后，后面还没表态的人各有一次「抢地主」；选过不叫的人不能再抢。', 'Players are asked in turn to Call. Once someone calls, each player who has not spoken yet may Grab once. A player who passed cannot grab.')}</li>
    <li>${L('没人抢，叫的人当地主；有人抢，最后抢的人当。', 'With no grab, the caller is the landlord; otherwise the last grabber is.')}${R.callerReRob ? L('有人抢过以后，再问叫地主的人一次：他再抢就他当。', ' After a grab, the caller gets one more chance: grabbing back makes them the landlord.') : ''}</li>
    <li>${L('都不叫时同叫分：重新发牌，连着没人叫的规矩也一样。', 'If nobody calls, the same redeal rule as bidding applies.')}</li></ul>
  <h2>${L('牌型', 'Card types')}</h2>${combo}
  <ul><li>${L(`带的牌不能和三张、四张同点，不能拆炸弹去带，不能同时带大小王（${hand('333444 3 5')}、${hand('333444 X D')} 都不行）。`, `Attached cards cannot match the trio or four, cannot be a split bomb, and cannot be both jokers (${hand('333444 3 5')} and ${hand('333444 X D')} are not allowed).`)}</li>
    <li>${L(`飞机的单张翅膀可以同点：${hand('333444 55')} 算带两张单牌。`, `Single wings may share a rank: ${hand('333444 55')} counts as two singles.`)}</li>
    ${R.fourWithTwo ? `<li>${L(`四带二的两对要不同点数（${hand('5555 66 66')} 不行）。`, `The two pairs in four + two must differ in rank (${hand('5555 66 66')} is not allowed).`)}</li>` : ''}
    <li>${L('手里的炸弹你自己可以拆开出。', 'You may break up a bomb in your own hand.')}</li>
    <li>${L(`一手牌能认成几种牌型时（${hand('333444555666')} 是四连飞机，也是三连飞机带三张单），先出的按大的认：炸弹 > 飞机 > 连对 > 顺子 > 四带二 > 三带 > 三张 > 对子 > 单张。认定以后，这一轮照这个牌型跟。`,
      `When a play fits several types (${hand('333444555666')} is a 4-trio airplane or a 3-trio airplane with three wings), a lead counts as the higher type: bomb > airplane > pair chain > straight > four + two > trio with attachment > trio > pair > single. The rest of the round follows that type.`)}</li></ul>
  <h2>${L('比大小', 'Beating a play')}</h2><ul>
    <li>${L('王炸最大；炸弹能压所有不是炸弹的牌，炸弹之间比点数。', 'The rocket beats everything. A bomb beats any non-bomb; higher bombs beat lower ones.')}</li>
    <li>${L(`其他牌要牌型一样、张数一样才能压，比主体的点数（三带、飞机、四带二只比三张、四张那部分）。${hand('34567')} 压不了 ${hand('3456789')}。`, `Otherwise you need the same type and the same number of cards, compared by the main rank (for trios, airplanes and four + two, only the trio or four counts). ${hand('34567')} cannot beat ${hand('3456789')}.`)}</li></ul>
  <h2>${L('出牌', 'Play')}</h2><ul>
    <li>${L('地主先出，什么牌型都行。', 'The landlord leads first with any type.')}</li>
    <li>${L('轮到你可以压上一手，也可以「不要」；「不要」只放弃这一次。另外两家都不要，最后出牌的人重新随便出。自己先出时不能不要。', 'On your turn, beat the last play or Pass; a pass only skips this turn. When both others pass, the last player leads again with anything. You cannot pass when leading.')}</li></ul>
  <h2>${L('倍数', 'Multiplier')}</h2>${mult}
  <ul><li>${L('只算打出去的炸弹，留在手里的不算。', 'Only bombs that are played count, not ones left in hand.')}</li><li>${capLine}</li></ul>
  <h2>${L('结算', 'Scoring')}</h2>
  <p>${L(`每份 = 底分 ${R.base} × 倍数。`, `One unit = base ${R.base} × multiplier.`)}</p>${pay}
  <p class="note">${L(`例：叫 ${R.maxBid} 分当地主，打出一个炸弹、一个王炸，春天。倍数 ${R.maxBid} × 2 × 2 × 2 = ${m}，地主赢 +${2 * unit}，两个农民各 −${unit}。`,
    `Example: the landlord bid ${R.maxBid}; one bomb and one rocket were played, and it was a spring. Multiplier ${R.maxBid} × 2 × 2 × 2 = ${m}: the landlord wins +${2 * unit}, each peasant −${unit}.`)}</p>`;
}

/** 「四人两副」一节（DDZ.md 第 2 节）：只写和三人不同的地方；倍数和例子按四人规则算 */
function fourHTML(F: DdzRules, here: boolean): string {
  const tag = here ? ` <span class="cur">${L('本房间', 'This room')}</span>` : '';
  const bm = (len: number, rocket = false) => bombMult({ type: rocket ? 'rocket' : 'bomb', main: 3, len, n: len, power: 1 }, F);
  const x = (m: number) => (m === 1 ? L('不翻倍', 'No change') : `×${m}`);
  const lordCut = F.players - 1;
  // 例：叫 3 分，打出一个 6 张炸弹、一个天王炸，春天
  let m = F.maxBid * bm(6) * bm(4, true) * (F.spring ? 2 : 1);
  if (F.capMult > 0) m = Math.min(m, F.capMult);
  const unit = F.base * m;
  const sp = F.spring ? ' × 2' : '';
  return `<h2>${L('四人两副', '4 players, two decks')}${tag}</h2>
  <p class="note">${L('房主在房间里选「4 人」。和三人不同的地方：', 'The host picks 4 players in the room. What differs from 3 players:')}</p><ul>
    <li>${L(`两副牌 ${F.decks * 54} 张，每人 ${F.handSize} 张，留 ${F.bottom} 张底牌。地主拿底牌，一共 ${F.handSize + F.bottom} 张，一个人打三个农民。对家坐在你对面。`,
      `Two decks, ${F.decks * 54} cards. Each player gets ${F.handSize}; ${F.bottom} go face down. The landlord takes them (${F.handSize + F.bottom} in all) and plays alone against three peasants. Your opposite sits across from you.`)}</li>
    <li>${L(`叫分一样是 1 到 ${F.maxBid} 分。抢地主时每抢一次倍数 ${F.robStep === 'add' ? '+1' : '×2'}${F.callerReRob ? '' : '，叫地主的人不能再抢回来'}。`,
      `Bidding is the same, 1 to ${F.maxBid}. When grabbing, each grab ${F.robStep === 'add' ? 'adds 1 to' : 'doubles'} the multiplier${F.callerReRob ? '' : ', and the caller cannot grab back'}.`)}</li>
    <li>${L(`三张只能带一对（${hand('555 88')}），飞机也只能带对子（${hand('333444 77 99')}）。没有三带一（${hand('555 8')} 不行），也没有四带二。顺子、连对照常。`,
      `A trio can only take a pair (${hand('555 88')}), and airplanes only take pairs (${hand('333444 77 99')}). No trio + single (${hand('555 8')} is not allowed) and no four + two. Straights and pair chains are unchanged.`)}</li>
    <li>${L(`炸弹是 4 到 8 张同点。先比张数，张数多的大：${hand('33333')} 压得住 ${hand('2222')}；张数一样再比点数。`,
      `A bomb is 4 to 8 of a kind. More cards beat fewer: ${hand('33333')} beats ${hand('2222')}; with the same count, the higher rank wins.`)}</li>
    <li>${L(`四张王（两个小王、两个大王）是<b>天王炸</b>，最大。${hand('XX')}、${hand('DD')} 是普通对子，比 ${hand('22')} 大；一大一小、三张王不成牌。`,
      `All four jokers together are the <b>four-joker rocket</b>, the highest play. ${hand('XX')} and ${hand('DD')} are ordinary pairs above ${hand('22')}; one of each, or three jokers, is not a play.`)}</li></ul>
  <table class="rt rt-mult"><thead><tr><th>${L('什么时候', 'When')}</th><th>${L('倍数', 'Multiplier')}</th></tr></thead><tbody>
    <tr><td>${L('打出 4 张、5 张的炸弹', 'A 4- or 5-card bomb played')}</td><td class="num">${x(bm(4))}</td></tr>
    <tr><td>${L('打出 6 张、7 张的炸弹', 'A 6- or 7-card bomb played')}</td><td class="num">${x(bm(6))}</td></tr>
    <tr><td>${L('打出 8 张的炸弹、天王炸', 'An 8-card bomb or the four-joker rocket played')}</td><td class="num">${x(bm(8))}</td></tr>
    ${F.spring ? `<tr><td>${L('春天（三个农民一张没出）、反春', 'Spring (no peasant played a card), reverse spring')}</td><td class="num">×2</td></tr>` : ''}
  </tbody></table>
  <table class="rt rt-pay"><thead><tr><th></th><th>${L('地主', 'Landlord')}</th><th>${L('每个农民', 'Each peasant')}</th></tr></thead><tbody>
    <tr><td>${L('地主赢', 'Landlord wins')}</td><td class="num">${L(`+${lordCut} 份`, `+${lordCut} units`)}</td><td class="num">${L('−1 份', '−1 unit')}</td></tr>
    <tr><td>${L('农民赢', 'Peasants win')}</td><td class="num">${L(`−${lordCut} 份`, `−${lordCut} units`)}</td><td class="num">${L('+1 份', '+1 unit')}</td></tr></tbody></table>
  <p class="note">${L(`例：叫 ${F.maxBid} 分当地主，打出一个 6 张炸弹、一个天王炸${F.spring ? '，春天' : ''}。倍数 ${F.maxBid} × ${bm(6)} × ${bm(4, true)}${sp} = ${m}，地主赢 +${lordCut * unit}，三个农民各 −${unit}。`,
    `Example: the landlord bid ${F.maxBid}; a 6-card bomb and the four-joker rocket were played${F.spring ? ', and it was a spring' : ''}. Multiplier ${F.maxBid} × ${bm(6)} × ${bm(4, true)}${sp} = ${m}: the landlord wins +${lordCut * unit}, each peasant −${unit}.`)}</p>`;
}
