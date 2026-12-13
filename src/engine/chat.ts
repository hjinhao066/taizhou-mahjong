// 快捷语音和表情（前后端共用）。前 14 句和表情按设计会话 design/mockup/data.js；第 15 句给被碰的电脑用。
// 快捷语以 design/mockup/data.js 的 14 句为准（英文 phrasesEn，顺序一一对应）。配音是付费 TTS 预录的 mp3（static/voice/，见 README）。
// 其余三句只用于电脑应景接话，不在快捷语菜单里；12-13 也补录了配音。
export const QUICK_COUNT = 22;
/** 有预录配音的句数：p0 到 p24（快捷语 22 句 + 电脑接话 3 句）。check-voice 按这个数查文件 */
export const VOICED_COUNT = 25;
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
] as const;
/** 电脑玩家固定场景用的句子编号 */
/** 电脑胡了说「不好意思，又要胡了」；被碰了说「你这牌打得太精了」 */
export const SAY_WIN = 1, SAY_PUNGED = 8;
export const EMOTES = [
  { id: 'like', label: '点赞', en: 'Like', glyph: '👍' },
  { id: 'flower', label: '送花', en: 'Flower', glyph: '🌹' },
  { id: 'laugh', label: '大笑', en: 'Laugh', glyph: '😂' },
  { id: 'facepalm', label: '捂脸', en: 'Facepalm', glyph: '🤦' },
  { id: 'tea', label: '喝茶等你', en: 'Tea while I wait', glyph: '🍵' },
  { id: 'firecracker', label: '放鞭炮', en: 'Firecrackers', glyph: '🧨' },
  { id: 'egg', label: '扔鸡蛋', en: 'Egg', glyph: '🥚', hit: 'splat' },
] as const;
export const CHAT_COOLDOWN_MS = 3000;
