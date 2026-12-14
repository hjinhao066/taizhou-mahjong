// 快捷语音和表情（前后端共用）。前 14 句和表情按设计会话 design/mockup/data.js；第 15 句给被碰的电脑用。
// 快捷语以 design/mockup/data.js 的 14 句为准（英文 phrasesEn，顺序一一对应）。配音是付费 TTS 预录的 mp3（static/voice/，见 README）。
// 其余三句只用于电脑应景接话，不在快捷语菜单里；12-13 也补录了配音。
export const QUICK_COUNT = 22;
/** 有预录配音的句数：p0 到 p27（快捷语 22 句 + 电脑接话 3 句 + 赖子梗 3 句）。check-voice 按这个数查文件 */
export const VOICED_COUNT = 28;
/** 赖子梗（老大 12-14）：真人能从菜单选，电脑开局按手里的赖子说（server/banter.ts wildOpening）。大模型不许用：说的是真手牌 */
export const WILD_IDS = [25, 26, 27] as const;
/** 快捷语菜单里的句子编号（真人能发的）：0–21 和赖子梗；22–24 只给电脑接话用 */
export const QUICK_IDS: readonly number[] = [...Array.from({ length: QUICK_COUNT }, (_, i) => i), ...WILD_IDS];
export const isQuick = (p: unknown): boolean => typeof p === 'number' && QUICK_IDS.includes(p);
export const PHRASES = [
  '快点吧，我等到花儿都谢了',
  '不好意思，又要胡了',
  '这把牌太臭了',
  '别走，决战到天亮',
  '你是故意放炮的吧',
  '手气来了挡都挡不住',
  '让一让，这张我要了',
  '打一张好牌嘛',
  '你这牌打得太精了',
  '稍等，我想想',
  '网不好，等我一下',
  '财神快到我这里来',
  '和你们打牌真开心',
  '再来一局',
  // 15–22：电脑起哄、嘲讽、鼓励用（老大 12-12：要斗地主那种热闹劲），真人也能选
  '你的牌也太好了吧',
  '手气太差了',
  '快点啊，别磨蹭了',
  '好家伙，自摸了！',
  '哈哈，放炮了吧',
  '没事，下把赢回来',
  '又开杠，发财了啊',
  '这把我要翻身了',
  '茶还没凉呢，你又杠上了！',
  '哎哟，这张你都摸得到！',
  '先说好，今天谁赢谁请夜宵。',
  // p25–p27：赖子梗（老大 12-14，只要这 3 句）：起手 0 个赖子 / 3 个及以上 / 起手就听
  '我靠，怎么一个赖子都没有！',
  '不好意思，赖子全跑我这儿来了～',
  '起手就听牌，不好意思啦！',
] as const;
export const PHRASES_EN = [
  'Hurry up, my flowers have wilted waiting!',
  "Sorry, I'm about to win again.",
  'What a terrible hand.',
  "Don't leave, let's play till dawn!",
  'Did you discard that on purpose?',
  "I'm on a lucky streak!",
  "Excuse me, I'll take that tile.",
  'Come on, throw me a good one.',
  'Wow, you play sharp.',
  'Hold on, let me think.',
  'Bad connection, give me a sec.',
  'God of Wealth, come my way!',
  'Playing with you all is so much fun.',
  'One more round!',
  'Your tiles are way too good!',
  'My luck is terrible.',
  'Come on, hurry up!',
  'Wow, self-drawn!',
  'Ha, you fed that win!',
  "No worries, win it back next round.",
  "Another kong? You're rolling in it!",
  'This hand is my comeback.',
  "Another kong? My tea’s still hot!",
  "How did you pull that one?",
  "Winner buys us all a midnight snack!",
  'Seriously? Not a single wild!',
  'Sorry, all the wilds came running to me~',
  'Ready to win off the deal. Sorry, not sorry!',
] as const;

/** 牌友记忆句（src/server/hand-memory.ts）：同桌接着打的下一局，电脑偶尔接一句「上把」。
 *  独立于 PHRASES：没有配音（VOICED_COUNT 不变），不进快捷语、闲聊和大模型。编号 = MEMORY_FIRST + 在 MEMORY_LINES 里的位置，
 *  这张表是编号和句子唯一的定义处；只能往后追加，不能改顺序。旧客户端认不得的编号 phrase() 返回空串。
 *  ctx：h = 真人（「你」），b = 说话的电脑（「我」）；persona 空 = 所有性格都能说，否则只有这个性格说 */
export type MemCtx = 'hZimo' | 'hWinOnMe' | 'hWon' | 'bZimo' | 'bWinOnH' | 'bWon' | 'draw' | 'hStreak' | 'bStreak';
export interface MemoryLine { ctx: MemCtx; persona?: string; zh: string; en: string }
export const MEMORY_LINES: readonly MemoryLine[] = [
  { ctx: 'hZimo', zh: '上把你自摸，这把我可盯着你呢', en: 'Self-draw last hand? I\'m watching you.' },
  { ctx: 'hWinOnMe', zh: '上把是我放的炮，这把我得小心了', en: 'I fed you last hand. Playing safer now.' },
  { ctx: 'hWon', zh: '上把你胡了，这把轮到我了', en: 'You won last hand. My turn now.' },
  { ctx: 'bZimo', zh: '上把我自摸了，这把再来一个', en: 'That self-draw was mine. Encore!' },
  { ctx: 'bWinOnH', zh: '你上把那张牌，正好让我胡了！', en: 'Your last discard was my winner!' },
  { ctx: 'bWon', zh: '上把是我胡的，这把接着来', en: 'I won last hand. Let\'s keep going.' },
  { ctx: 'draw', zh: '上把流局了，这把总得分个胜负吧', en: 'Last hand was a draw. Let\'s settle it.' },
  { ctx: 'hStreak', zh: '你连庄了，这把得拦住你', en: 'You\'re on a dealer streak. Time to stop you.' },
  { ctx: 'bStreak', zh: '上把我胡了，这庄我接着坐', en: 'I won, so I\'m still dealer.' },
  { ctx: 'draw', persona: '话痨阿姨', zh: '上把流局，白忙活一场，这把咱们边聊边打！', en: 'A draw, what a waste! Let\'s chat and play.' },
  { ctx: 'hZimo', persona: '话痨阿姨', zh: '哎呀，上把你自摸，我看得眼都直了！', en: 'Your self-draw left me speechless!' },
  { ctx: 'bWinOnH', persona: '激进赌徒', zh: '你那张牌送我胡了，这把我还敢追！', en: 'Your tile won it for me. Still chasing!' },
  { ctx: 'bStreak', persona: '激进赌徒', zh: '我连庄了，这把继续冲！', en: 'Still dealer. Charging ahead!' },
  { ctx: 'hWinOnMe', persona: '稳健老手', zh: '上把我放了炮，这把我稳着点打', en: 'I fed you last hand. Playing it steady now.' },
  { ctx: 'bZimo', persona: '稳健老手', zh: '上把自摸是稳扎稳打的结果，这把照旧', en: 'Steady play got me that self-draw. Same again.' },
  { ctx: 'hStreak', persona: '冷面高手', zh: '你连庄了，这把不会让你得手', en: 'Dealer again? Not this time.' },
  { ctx: 'bWon', persona: '冷面高手', zh: '上把我胡了，这把照旧', en: 'I won last hand. Same again.' },
];
/** 记忆句从这个编号开始（= 旧句子数）；之前的编号才允许快捷语、电脑闲聊、大模型使用 */
export const MEMORY_FIRST = PHRASES.length;
/** 某场景（和性格）的记忆句编号；没有返回 -1。persona 空 = 通用句 */
export const memoryNo = (ctx: MemCtx, persona?: string): number => {
  const i = MEMORY_LINES.findIndex((l) => l.ctx === ctx && l.persona === (persona || undefined));
  return i < 0 ? -1 : MEMORY_FIRST + i;
};
/** 记忆句的文字；不是记忆句编号返回空串 */
export const memoryPhrase = (i: number, en: boolean): string => {
  const l = Number.isInteger(i) ? MEMORY_LINES[i - MEMORY_FIRST] : undefined;
  return l ? (en ? l.en : l.zh) : '';
};
/** 电脑玩家固定场景用的句子编号 */
/** 电脑胡了说「不好意思，又要胡了」；被碰了说「你这牌打得太精了」 */
export const SAY_WIN = 1, SAY_PUNGED = 8;
export const EMOTES = [
  { id: 'like', label: '点赞', en: 'Like', glyph: '👍' },
  { id: 'flower', label: '送花', en: 'Flower', glyph: '🌹' },
  { id: 'laugh', label: '大笑', en: 'Laugh', glyph: '😂' },
  { id: 'facepalm', label: '捂脸', en: 'Facepalm', glyph: '🤦' },
  // 老大 12-13：原来的「喝茶等你」换成卡布奇诺（编号不变，电脑玩家的表情编号照用）；后面加番茄、雷劈、比心。命中动效在 client/giftfx.ts
  { id: 'cappuccino', label: '卡布奇诺', en: 'Cappuccino', glyph: '☕' },
  { id: 'firecracker', label: '放鞭炮', en: 'Firecrackers', glyph: '🧨' },
  { id: 'egg', label: '扔鸡蛋', en: 'Egg', glyph: '🥚' },
  { id: 'tomato', label: '砸番茄', en: 'Tomato', glyph: '🍅' },
  { id: 'thunder', label: '雷劈', en: 'Lightning', glyph: '⚡' },
  { id: 'heart', label: '比心', en: 'Love you', glyph: '❤️' },
] as const;
export const CHAT_COOLDOWN_MS = 3000;
