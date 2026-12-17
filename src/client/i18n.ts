// 界面文字只从这里出（WA9）：中英两份，键一一对应；测试会检查两边键一样、英文里没有汉字。
import { EMOTES, MEMORY_FIRST, PHRASES, PHRASES_EN, memoryPhrase } from '../engine/chat';

export type Lang = 'zh' | 'en';

const zh = {
  title: '台州椒江麻将',
  langToggle: 'English',
  langToggleAria: 'English · 切换到英文',
  nickname: '昵称',
  nicknamePh: '起个名字',
  create: '开房间',
  join: '加入',
  roomCode: '房间号',
  rules: '规则和算分',
  leave: '离开牌桌',
  leaveWatch: '离开观战',
  close: '关闭',
  chat: '快捷语',
  sound: '声音',
  soundOn: '打开打牌声音',
  soundOff: '关掉打牌声音',
  mute: '静音',
  unmute: '取消静音',
  mutedBadge: '已静音',
  throwAt: '对{name}扔表情',
  you: '你',
  host: '房主',
  dealer: '庄家',
  offline: '掉线',
  auto: '托管中', sitHere: '坐这里', stayHere: '留在这', seatSet: '已选定', sitBot: '换到这', swapAsk: '换座', swapWaiting: '等对方回应…', swapPrompt: '{name} 想和你换座位', swapYes: '同意', swapNo: '拒绝', swapDeclined: '对方没同意换座', swapTimeout: '对方 30 秒没回应，换座取消', timeLeft: '剩余秒数', autoOn: '托管', handVoid: '等你太久，这局已结束', voidWarn: '再不出牌这局就结束了（{n} 秒）',
  empty: '空位',
  waitingJoin: '等人加入',
  addAI: '加电脑',
  removeAI: '请走电脑',
  model: '模型',
  persona: '性格',
  passcode: '口令',
  passcodePh: '房主口令',
  unlock: '解锁付费模型',
  unlocked: '付费模型已解锁',
  needPassTag: '要口令',
  noKeyTag: '未配置',
  invite: '复制邀请链接',
  watchLink: '复制观战链接',
  copied: '已复制',
  start: '开始游戏',
  waitHost: '等房主开始',
  needFour: '坐满 4 人才能开始',
  seats: '座位',
  room: '房间 {code}',
  hand: '第 {n} 局',
  lobby: '准备',
  wallLeft: '余',
  wallTitle: '牌墙剩余',
  wallAria: '牌墙余 {n} 张',
  watching: '观战中',
  watchers: '{n} 人在看',
  turnOf: '轮到{wind}家',
  turnCue: '轮到你出牌', turnCueTitle: '【轮到你了】台州椒江麻将',
  queueTag: '预打', queueBar: '下轮自动打出 {tile}', queueCancel: '取消', queueSame: '摸到{tile}，已取消预打', queueSet: '摸到能成组的牌，预打已取消', queueDeBan: '得（赖子）不能打', queueBanNow: '{tile}现在不能打，已取消预打',
  yourTurn: '轮到你出牌：双击一张牌，或把它拖到桌子中间',
  dropTip: '松手打出',
  actDiscard: '打出',
  leaveConfirm: '这局还没打完，离开后由电脑替你打。确定离开？',
  claimHint: '{who}打出 {tile}',
  robHint: '{who}补杠 {tile}，可以抢杠',
  waitOthers: '等别人选',
  reconnecting: '连接断了，正在重连…',
  connecting: '连接中…',
  // 动作
  chi: '吃', peng: '碰', gang: '杠', hu: '胡', pass: '过',
  chiAria: '吃 {tiles}',
  claimFrom: '{who}打出 {tile}', robFrom: '{who}补杠 {tile}', relL: '上家', relO: '对家', relR: '下家', chiBack: '返回',
  gangAria: '杠 {tile}',
  discardAria: '打出 {tile}',
  // 开局
  diceTitle: '掷骰开牌',
  diceDealer: '{wind}家（庄）掷出 {a} + {b} = {n}',
  diceCount: '从庄家数到第 {n} 家：{wind}家',
  diceSecond: '{wind}家再掷 {a} + {b} = {s}',
  diceOpen: '在{wind}家门前从右数 {n} + {s} = {t} 墩开口',
  diceDeal: '每人抓 4 张，抓 4 轮；庄家跳牌凑 17 张',
  diceDeal13: '每人抓 4 张，抓 3 轮；庄家跳牌拿 2 张，其他人各拿 1 张',
  tilesOpt: '牌数', tiles_16: '16 张（椒江）', tiles_13: '13 张（快速）', tilesTag: '{n} 张',
  diceDe: '牌墙尾翻得（赖子）：',
  diceNoWilds: '无赖子局：不翻得（赖子），白板当花',
  wildsOpt: '得（赖子）', wilds_on: '有', wilds_off: '无', noWildsTag: '无赖子',
  diceFlower: '{flower}当花，按东南西北补花',
  diceNoFlower: '13 张版没有花',
  skip: '跳过',
  // 结算
  settleTitle: '本局结算',
  draw: '流局',
  drawNote: '牌墙剩 {n} 张没人胡，不算分，下家做庄',
  how_zimo: '自摸', how_discard: '胡', how_rob: '抢杠胡', how_manguan: '满贯',
  dealtIn: '{who}点炮',
  huPts: '胡数',
  fanPts: '番数',
  formula: '{hu} × 2^{fan} = {raw} → 进位 {pts}',
  capped: '劣子',
  colSeat: '座位', colPoints: '牌点', colToWinner: '付胡家', colMutual: '互算', colTotal: '本局', colScore: '累计',
  payTitle: '每两家之间',
  payRow: '{from} → {to}',
  payCalc: '{base} ÷ {d}',
  payLiezi: '劣子 {cap} ÷ 10',
  winnerTag: '胡',
  g_chi: '吃', g_peng: '碰', g_mgang: '明杠', g_agang: '暗杠', g_bgang: '补杠',
  g_chow: '顺子', g_pung: '刻子', g_pair: '将', g_flowers: '花 ×{n}', g_as: '当 {t}', g_self: '还原',
  queuedNote: '这局打完你就入座',
  joinedNote: '{name} 加入了',
  readyTag: '已准备',
  waitTag: '等待中',
  waitFor: '还在等：{names}',
  next: '下一局',
  ready: '已准备，等别人',
  aiTitle: '电脑玩家这局用量',
  aiCalls: '{n} 次调用',
  aiTokens: '输入 {i} / 输出 {o} token',
  aiCost: '约 ${c}',
  aiFallbacks: '{n} 次换规则机器人',
  aiMs: '平均 {ms} 毫秒',
  aiLogTitle: '电脑每步理由',
  aiFree: '规则机器人，不花钱',
  history: '历史',
  // 规则页
  legend: '牌面说明', setLabels: '牌面角标', showLabels: '牌角显示英文角标', noMoreLegend: '以后不再提示', gotIt: '知道了',
  wildIs: '得（赖子）：{tile}',
  // 错误
  err_notInRoom: '你已经不在这个房间了',
  err_notStarted: '这局还没开始',
  err_hostOnly: '只有房主能操作',
  err_notDuringHand: '打牌中不能改座位，等这局打完',
  err_swapChanged: '座位已变动，请重新选择',
  err_swapRefresh: '换座功能已更新，请刷新页面',
  err_swapOffline: '对方已掉线，暂时不能换座',
  err_swapBusy: '有人正在问换座，等一会儿再试',
  err_swapCool: '对方刚拒绝过，过一分钟再问',
  err_noSeat: '这个位置有人了',
  err_notBot: '这个位置不是电脑',
  err_noModel: '没有这个模型',
  err_needPass: '付费模型要先输房主口令',
  err_noKey: '这个模型还没配置密钥',
  err_noPersona: '没有这个性格',
  err_passLocked: '口令错太多次，10 分钟后再试',
  err_badPass: '口令不对',
  err_started: '已经开始了',
  err_needPlayers: '坐满 4 人才能开始',
  err_emptyName: '名字不能为空',
  err_noPhrase: '没有这句快捷语',
  err_tooFast: '慢一点，3 秒一句',
  err_noEmote: '没有这个表情',
  err_noTarget: '扔给谁？',
  err_unknown: '看不懂这个操作',
  err_full: '房间满了',
  err_noRoom: '房间不存在或已经关了',
  err_left: '你已经离开这个房间',
  err_server: '服务器出错了，再试一次',
  err_handOver: '这局已经结束',
  err_notYourTurn: '还没轮到你',
  err_cantHu: '这手牌还不能胡',
  err_playOnly: '现在只能出牌',
  err_notWaiting: '现在不用你选',
  err_alreadyChosen: '已经选过了',
  err_cantPeng: '不能碰',
  err_cantGang: '不能杠',
  err_cantChi: '不能吃',
  err_claimOnly: '现在只能吃碰杠胡或过',
  err_chiBan: '刚吃进的牌这一轮不能打',
  err_noTile: '手里没有这张牌',
  err_badCode: '房间号是 5 位数字',
  err_copy: '复制失败，请手动复制地址栏',
  // 电脑换规则机器人的原因
  fb_aiTimeout: '模型超时',
  fb_aiError: '模型出错',
  fb_aiInvalid: '模型答非所问',
  fb_aiNoKey: '没有密钥',
  fb_aiBudget: '今天的额度用完了',
  fb_ruleBot: '规则机器人',
  fbTag: '换规则机器人',
  quickStart: '开始游戏',
  joinRoom: '加入房间',
  emptyAuto: '已入座，空位由电脑补齐', seatOptions: '换座（可选）',
  pace: '电脑出牌',
  pace_slow: '慢', pace_normal: '中', pace_fast: '快',
  rename: '改名字',
  musicOn: '打开背景音乐', musicOff: '关掉背景音乐',
  autoNote: '当前由电脑托管中', unauto: '我自己打',
  pub: '牌点', pubTip: '查看明牌点数', tableScore: '得分', musicVolume: '音乐音量',
  pubHeading: '明牌点数', pubNote: '只算明碰、明杠和花。结算时才更新得分。', pubRound: '向上取整到十位',
  hintOff: '不再提示',
  tutTitle: '新手教程', tutOff: '下次不再显示', tutNext: '下一步', tutPrev: '上一步', tutSkip: '跳过', tutDone: '开始玩', tutOpen: '看新手教程',
  acctEntry: '登录 / 注册', login: '登录', register: '注册', acctName: '用户名', acctPw: '密码',
  acctNameHint: '3–16 个字，字母、数字、汉字都行', acctPwHint: '至少 6 位',
  pwRemember: '请自己记住密码：不用邮箱，忘了没法找回。',
  myRecord: '我的战绩', totalScore: '累计积分', statGames: '对局', statWins: '胡牌', statZimo: '自摸', statBest: '最大一把',
  logout: '退出登录', changePw: '改密码', oldPw: '旧密码', newPw: '新密码', pwChanged: '密码改好了，其他设备要重新登录',
  histEmpty: '还没有对局记录。登录后打完一局就会记在这里。',
  hTime: '时间', hRoom: '房间', hTiles: '牌数', hSeat: '座位', hResult: '结果', hNet: '输赢', hMates: '同桌',
  resWin: '胡', resZimo: '自摸', resLose: '没胡', botTag: '电脑', pagePrev: '上一页', pageNext: '下一页', pageOf: '第 {p} / {n} 页',
  err_nameLen: '用户名要 3–16 个字', err_nameChars: '用户名只能用字母、数字、汉字、_ 和 -', err_nameReserved: '这个名字不能用，换一个',
  err_nameTaken: '这个名字已经有人用了', err_pwLen: '密码要 6–64 位', err_badLogin: '用户名或密码不对',
  err_locked: '输错太多次，{m} 分钟后再试', err_badOld: '旧密码不对', err_noSession: '登录过期了，请重新登录',
  err_regLimit: '注册太频繁，过一会再试', err_net: '网络不通，稍后再试', err_accountName: '登录后用账号名，不能改名',
  saveLook: '收藏这套', unsaveLook: '取消收藏这套搭配', lookSaved: '已收藏', savedLooks: '收藏夹 · {n}',
  cyclingSaved: '轮换收藏 · {n}', onlyLooks: '只轮换收藏的搭配', removeLook: '取消收藏 {name}', lookLocal: '浏览器无法保存，本次更改仅在本页有效',
  themeEntry: '设置里可换桌面、牌材和牌背', themeRotate: '每局换主题', themeOpening: '开局 · {skin} · {tiles}', themeNext: '下局 · {skin} · {tiles}', themeFixed: '已固定当前搭配',
  wishTitle: '主题许愿', wishPrompt: '想要什么桌景、牌材或牌背？', wishSend: '发给开发组', wishSending: '发送中…', wishDone: '已收到，谢谢！', wishFailed: '未送达，请重试', wishBusy: '发送频繁，请稍后重试',
  settings: '设置', setTable: '桌面', setTiles: '牌材', setLang: '语言', setPlay: '出牌与胡牌',
  setHandSize: '手牌大小', handCustom: '自定义', handSize_small: '小', handSize_normal: '标准', handSize_large: '大',
  setRiver: '牌河', river_tidy: '整齐', river_nat: '写实',
  skin_jade: '翡翠', skin_night: '蓝夜', skin_autumn: '秋韵', skin_purple: '紫夜',
  skin_dragon: '金龙出海', skin_koi: '锦鲤游莲', skin_moon: '水阁邀月', skin_crane: '松鹤朱漆',
  skin_tide: '潮生', skin_grove: '竹影', skin_plum: '红梅', skin_sand: '沙洲', skin_stars: '星图',
  skin_rail: '夏末列车', skin_whale: '星海鲸游', skin_court: '雨夜球场', skin_firebird: '朱雀破晓', skin_cat: '天台电台',
  setBack: '牌背', matchBack: '随牌材',
  back_pine: '墨绿', back_navy: '藏青', back_wine: '酒红', back_bone: '象牙白',
  back_ink: '墨黑', back_honey: '琥珀', back_violet: '黛紫', back_azure: '湖蓝',
  fin_ivory: '奶油瓷', fin_pearl: '贝母', fin_porcelain: '青花瓷',
  fin_celadon: '青玉', fin_glacier: '冰晶', fin_agate: '樱玛瑙',
  tenpai: '听牌', tenpaiTip: '已经听牌：再来一张就能胡',
  fitHint: '竖过来再横回去，就能全屏',
  tingWait: '听', tingAfter: '打{tile}听', tingLeft: '{tile}剩 {n} 张', twAria: '，打了能听牌',
  // 结算页「关键一手」复盘（src/client/hand-review.ts）；「未见」包括其他三家手牌和牌墙，不是牌墙余牌
  hrTitle: '关键一手 · 换一张打呢？', hrLead: '点一张牌，看看换打后能听什么', hrHandAria: '当时的手牌',
  hrPlayed: '实打', hrTry: '换成', hrBack: '回到实打', hrNoWait: '打{tile}后不听牌', hrLeft: '{tile}未见 {n} 张', hrTotal: '共未见 {n} 张', hrUnseen: '未见',
  hrTileAria: '对比改打{tile}', hrPlayedAria: '{tile}，当时实际打出', hrOff: '当时不能打',
  hrNote: '未见包括其他三家的手牌和牌墙。',
  rotateTitle: '请把手机横过来', rotateBody: '这个游戏横屏玩，牌更大、看得更清楚。', rotateKeep: '先竖着看',
  diceFlash: '{wind}家 {name} 坐庄，开牌',
  avatarPick: '换头像', avatarAuto: '自动', avatarMine: '我上传的', avatarN: '头像 {n}', avatarUpload: '上传自己的照片', avatarUploading: '上传中…', avatarLoginToUpload: '登录后可以上传自己的照片', avatarSaved: '头像换好了', err_badAvatar: '这张图用不了，换一张照片试试', err_badPhoto: '读不了这个文件，请选一张照片', err_avatarLimit: '今天换照片次数用完了，明天再换',
  renamePrompt: '新名字（最多 16 个字）', renameSave: '保存', renameDone: '名字改好了', err_guestLen: '名字要 1–16 个字', err_renameLimit: '今天改名次数用完了，明天再改', renameAcctNote: '账号名 3–16 个字，一天最多改 3 次；登录也用新名字',
  bn_chi: '吃', bn_peng: '碰', bn_gang: '杠', bn_agang: '暗杠', bn_bgang: '补杠', bn_hu: '胡', bn_zimo: '自摸', bn_liuju: '流局',
  // 好友五局小赛
  fiveOpt: '局数', five_0: '不限局数', five_1: '五局赛', fiveDoneN: '已打 {n}/5 局', fiveHand: '第 {n}/5 局', fiveAgain: '再赛五局',
  fiveReport: '五局成绩', fiveScore: '五局分', fiveRank: '第 {n} 名', fiveTied: '并列第 {n} 名', fiveChamp: '冠军', fiveChampTied: '并列冠军', fiveStandings: '全桌排名', fiveSpectate: '本场未参赛，只有参赛者可以分享个人战报。', fiveSpectateTie: '本场未参赛，只有参赛者可以分享个人战报。冠军并列。',
  fiveWins: '胜 {n} 局', fiveBestOne: '单局最佳 {v}', fiveBot: '电脑', fiveNoScore: '第 {n} 局没参赛', fiveNoRows: '这场还没有成绩',
  fiveYouRank: '你第 {n} 名', fiveLead: '领先：{name}', fiveBoardTip: '看五局榜',
  fiveHl_best: '最大单局', fiveHl_streak: '最长连庄', fiveHl_comeback: '逆转', fiveStreakN: '{n} 连庄', fiveMore: ' 等 {n} 人',
  fiveNote: '五局分只算这五局，不含房间累计分。', fiveRaw: '看本局结算和复盘',
  fiveSkip: '不等离线，重赛', fiveSkipShort: '不等了', fiveSkipHint: '牌友掉线了。可以等他回来，或让电脑代打。',
  fiveShare: '匿名分享', fiveShareTip: '匿名分享，不含名字和房号', fiveCopy: '复制战报文字', fiveShared: '战报已分享', fiveSaved: '战报图已保存', fiveCopied: '战报文字已复制', fiveShareFail: '分享没成功，可以改点复制',
  fiveCopyFail: '复制没成功，请再试一次', err_inSeries: '这场五局赛还没打完，不能改赛制',
};
export type Key = keyof typeof zh;

const en: Record<Key, string> = {
  title: 'Taizhou Jiaojiang Mahjong',
  langToggle: 'Chinese',
  langToggleAria: 'Switch to Chinese',
  nickname: 'Nickname',
  nicknamePh: 'Your name',
  create: 'New room',
  join: 'Join',
  roomCode: 'Room code',
  rules: 'Rules & scoring',
  leave: 'Leave table',
  leaveWatch: 'Stop watching',
  close: 'Close',
  chat: 'Quick chat',
  sound: 'Sound',
  soundOn: 'Game sounds on',
  soundOff: 'Game sounds off',
  mute: 'Mute',
  unmute: 'Unmute',
  mutedBadge: 'Muted',
  throwAt: 'Throw an emote at {name}',
  you: 'You',
  host: 'Host',
  dealer: 'Dealer',
  offline: 'Offline',
  auto: 'Auto', sitHere: 'Sit here', stayHere: 'Stay', seatSet: 'Seat set', sitBot: 'Take this seat', swapAsk: 'Swap', swapWaiting: 'Waiting…', swapPrompt: '{name} wants to swap seats with you', swapYes: 'Accept', swapNo: 'Decline', swapDeclined: 'Seat swap declined', swapTimeout: 'No reply in 30 seconds. Swap cancelled.', timeLeft: 'Seconds left', autoOn: 'Auto-play', handVoid: 'Round ended due to inactivity', voidWarn: 'Play now or the round ends ({n}s)',
  empty: 'Empty',
  waitingJoin: 'Waiting for a player',
  addAI: 'Add AI',
  removeAI: 'Remove AI',
  model: 'Model',
  persona: 'Personality',
  passcode: 'Passcode',
  passcodePh: 'Host passcode',
  unlock: 'Unlock paid models',
  unlocked: 'Paid models unlocked',
  needPassTag: 'passcode',
  noKeyTag: 'not set up',
  invite: 'Copy invite link',
  watchLink: 'Copy spectator link',
  copied: 'Copied',
  start: 'Start game',
  waitHost: 'Waiting for the host to start',
  needFour: 'Fill all 4 seats to start',
  seats: 'Seats',
  room: 'Room {code}',
  hand: 'Round {n}',
  lobby: 'Lobby',
  wallLeft: 'Left',
  wallTitle: 'Tiles left in wall',
  wallAria: '{n} tiles left in the wall',
  watching: 'Spectating',
  watchers: '{n} watching',
  turnOf: "{wind}'s turn",
  turnCue: 'Your turn', turnCueTitle: '● Your turn · Mahjong',
  queueTag: 'Queued', queueBar: 'Auto-discard next turn: {tile}', queueCancel: 'Cancel', queueSame: 'Drew {tile}: queued discard cancelled', queueSet: 'Drew a tile that makes a set: queued discard cancelled', queueDeBan: "The wild tile can't be discarded", queueBanNow: "{tile} can't be discarded now: queue cancelled",
  yourTurn: 'Your turn. Double-tap a tile or drag it to the center.',
  dropTip: 'Release to discard',
  actDiscard: 'Discard',
  leaveConfirm: 'Leave this round? A bot will take your place.',
  claimHint: '{who} discarded {tile}',
  robHint: '{who} is adding a kong with {tile}; you can rob it',
  waitOthers: 'Waiting for others',
  reconnecting: 'Connection lost, reconnecting…',
  connecting: 'Connecting…',
  chi: 'Chow', peng: 'Pung', gang: 'Kong', hu: 'Win', pass: 'Pass',
  chiAria: 'Chow {tiles}',
  claimFrom: '{who} discarded {tile}', robFrom: '{who} added a kong: {tile}', relL: 'Left player', relO: 'Opposite player', relR: 'Right player', chiBack: 'Back',
  gangAria: 'Kong {tile}',
  discardAria: 'Discard {tile}',
  diceTitle: 'Dice and opening the wall',
  diceDealer: '{wind} (Dealer) rolls {a} + {b} = {n}',
  diceCount: 'Count {n} seats from the Dealer: {wind}',
  diceSecond: '{wind} rolls {a} + {b} = {s}',
  diceOpen: "Open the wall {n} + {s} = {t} stacks from the right of {wind}'s wall",
  diceDeal: 'Everyone takes 4 tiles, 4 rounds; the Dealer jumps one stack for a 17th tile',
  diceDeal13: 'Everyone takes 4 tiles, 3 rounds; the Dealer jumps for 2, the others take 1 each',
  tilesOpt: 'Tiles', tiles_16: '16 tiles (Jiaojiang)', tiles_13: '13 tiles (quick)', tilesTag: '{n} tiles',
  diceDe: 'Wild (De) flipped from the tail:',
  diceNoWilds: 'No wild tiles this round. White Dragons count as flowers.',
  wildsOpt: 'Wilds (De)', wilds_on: 'On', wilds_off: 'Off', noWildsTag: 'No wilds',
  diceFlower: '{flower} is the flower; flowers are replaced in East, South, West, North order',
  diceNoFlower: 'No flowers in the 13-tile version',
  skip: 'Skip',
  settleTitle: 'Round results',
  draw: 'Draw',
  drawNote: 'No winner with {n} tiles left. Scores stay the same and the dealer moves on.',
  how_zimo: 'Self-draw', how_discard: 'Winner', how_rob: 'Robbed kong', how_manguan: 'Four flowers',
  dealtIn: '{who} discarded the winning tile',
  huPts: 'Base points (Hu)',
  fanPts: 'Doubles (Fan)',
  formula: '{hu} × 2^{fan} = {raw} → rounded up {pts}',
  capped: 'Cap (Liezi)',
  colSeat: 'Seat', colPoints: 'Points', colToWinner: 'Winner', colMutual: 'Others', colTotal: 'Net', colScore: 'Total',
  payTitle: 'Who paid whom',
  payRow: '{from} → {to}',
  payCalc: '{base} ÷ {d}',
  payLiezi: 'Cap {cap} ÷ 10',
  winnerTag: 'Winner',
  g_chi: 'Chow', g_peng: 'Pung', g_mgang: 'Kong', g_agang: 'Concealed Kong', g_bgang: 'Added Kong',
  g_chow: 'Chow', g_pung: 'Pung', g_pair: 'Pair', g_flowers: 'Flowers ×{n}', g_as: 'as {t}', g_self: 'as itself',
  queuedNote: "You’ll join the next round",
  joinedNote: '{name} joined',
  readyTag: 'Ready',
  waitTag: 'Waiting',
  waitFor: 'Waiting for {names}',
  next: 'Next round',
  ready: 'Ready · Waiting for others',
  aiTitle: 'AI usage this round',
  aiCalls: '{n} calls',
  aiTokens: '{i} in / {o} out tokens',
  aiCost: '≈ ${c}',
  aiFallbacks: '{n} fallbacks to the rule bot',
  aiMs: 'avg {ms} ms',
  aiLogTitle: 'Why the AI made each move',
  aiFree: 'Rule bot, free',
  history: 'History',
  legend: 'Tile legend', setLabels: 'Tile labels', showLabels: 'Show tile labels', noMoreLegend: "Don't show again", gotIt: 'Got it',
  wildIs: 'Wild (De): {tile}',
  err_notInRoom: 'You are no longer in this room',
  err_notStarted: 'The round hasn’t started yet',
  err_hostOnly: 'Only the host can do that',
  err_notDuringHand: 'You can switch seats between rounds.',
  err_swapChanged: 'The seats have changed. Choose again.',
  err_swapRefresh: 'Refresh the page to use the updated seat controls.',
  err_swapOffline: 'That player is offline. Try again when they return.',
  err_swapBusy: 'Another swap request is pending. Try again shortly.',
  err_swapCool: 'They just declined. Try again in a minute.',
  err_noSeat: 'That seat is taken',
  err_notBot: 'That seat is not an AI',
  err_noModel: 'Unknown model',
  err_needPass: 'Enter the host passcode to use paid models',
  err_noKey: 'This model has no API key set up',
  err_noPersona: 'Unknown personality',
  err_passLocked: 'Too many wrong tries. Try again in 10 minutes',
  err_badPass: 'Wrong passcode',
  err_started: 'Already started',
  err_needPlayers: 'Fill all 4 seats to start',
  err_emptyName: 'Name cannot be empty',
  err_noPhrase: 'Unknown phrase',
  err_tooFast: 'Slow down: one message every 3 seconds',
  err_noEmote: 'Unknown emote',
  err_noTarget: 'Throw it at whom?',
  err_unknown: 'Unknown action',
  err_full: 'The room is full',
  err_noRoom: 'This room does not exist or has closed',
  err_left: 'You have left this room',
  err_server: 'Server error, please try again',
  err_handOver: 'This round is over',
  err_notYourTurn: 'Not your turn yet',
  err_cantHu: 'You don’t have a winning hand yet.',
  err_playOnly: 'You can only discard now',
  err_notWaiting: 'Nothing to choose right now',
  err_alreadyChosen: 'Already chosen',
  err_cantPeng: 'Cannot Pung',
  err_cantGang: 'Cannot Kong',
  err_cantChi: 'Cannot Chow',
  err_claimOnly: 'Choose Chow, Pung, Kong, Win or Pass',
  err_chiBan: 'You cannot discard the tile you just chowed',
  err_noTile: 'You do not have that tile',
  err_badCode: 'Room codes are 5 digits',
  err_copy: 'Copy failed; copy the address bar instead',
  fb_aiTimeout: 'model timed out',
  fb_aiError: 'model error',
  fb_aiInvalid: 'invalid answer',
  fb_aiNoKey: 'no API key',
  fb_aiBudget: "today's budget is used up",
  fb_ruleBot: 'rule bot',
  fbTag: 'rule bot took over',
  quickStart: 'Play now',
  joinRoom: 'Join a room',
  emptyAuto: 'You’re seated. Bots fill open seats.', seatOptions: 'Change seats (optional)',
  pace: 'AI speed',
  pace_slow: 'Slow', pace_normal: 'Normal', pace_fast: 'Fast',
  rename: 'Change name',
  musicOn: 'Music on', musicOff: 'Music off',
  autoNote: 'The computer is playing for you', unauto: 'I\'ll play',
  pub: 'Points', pubTip: 'Show exposed tile points', tableScore: 'Score', musicVolume: 'Music volume',
  pubHeading: 'Tile points', pubNote: 'These points come from exposed pungs, kongs and flowers. Your score updates when the round ends.', pubRound: 'Rounded up to the next 10',
  hintOff: "Don't show again",
  tutTitle: 'Quick guide', tutOff: "Don't show this again", tutNext: 'Next', tutPrev: 'Back', tutSkip: 'Skip', tutDone: "Let's play", tutOpen: 'Open the quick guide',
  acctEntry: 'Log in / Sign up', login: 'Log in', register: 'Sign up', acctName: 'Username', acctPw: 'Password',
  acctNameHint: '3–16 letters or numbers', acctPwHint: 'At least 6 characters',
  pwRemember: 'Remember your password yourself: there is no email, so it cannot be recovered.',
  myRecord: 'My record', totalScore: 'Total score', statGames: 'Rounds', statWins: 'Wins', statZimo: 'Self-draws', statBest: 'Best round',
  logout: 'Log out', changePw: 'Change password', oldPw: 'Current password', newPw: 'New password', pwChanged: 'Password changed. Other devices need to log in again.',
  histEmpty: 'No results yet. Log in and finish a round to see it here.',
  hTime: 'Time', hRoom: 'Room', hTiles: 'Tiles', hSeat: 'Seat', hResult: 'Result', hNet: 'Net', hMates: 'Table',
  resWin: 'Won', resZimo: 'Self-draw', resLose: '—', botTag: 'CPU', pagePrev: 'Previous page', pageNext: 'Next page', pageOf: 'Page {p} of {n}',
  err_nameLen: 'Usernames are 3–16 characters', err_nameChars: 'Use only letters, numbers, _ and -', err_nameReserved: "That name isn't allowed. Try another.",
  err_nameTaken: 'That name is taken', err_pwLen: 'Passwords are 6–64 characters', err_badLogin: 'Wrong username or password',
  err_locked: 'Too many tries. Try again in {m} min.', err_badOld: 'Current password is wrong', err_noSession: 'Session expired. Please log in again.',
  err_regLimit: 'Too many sign-ups. Try again later.', err_net: "Can't reach the server. Try again later.", err_accountName: 'Logged-in players use their account name',
  saveLook: 'Save set', unsaveLook: 'Remove this set from favorites', lookSaved: 'Saved', savedLooks: 'Favorites · {n}',
  cyclingSaved: 'Cycling · {n}', onlyLooks: 'Cycle favorites only', removeLook: 'Remove {name} from favorites', lookLocal: 'Storage unavailable. Changes last until you reload.',
  themeEntry: 'Settings · Table, tiles & backs', themeRotate: 'Change each round', themeOpening: 'Deal · {skin} · {tiles}', themeNext: 'Next · {skin} · {tiles}', themeFixed: 'Current theme locked',
  wishTitle: 'Request a theme', wishPrompt: 'What table, tile material or back would you like?', wishSend: 'Send to team', wishSending: 'Sending…', wishDone: 'Received, thank you!', wishFailed: 'Not sent. Try again.', wishBusy: 'Please try again in a minute.',
  settings: 'Settings', setTable: 'Table', setTiles: 'Tile material', setLang: 'Language', setPlay: 'Play options',
  setHandSize: 'Tile size', handCustom: 'Custom', handSize_small: 'Small', handSize_normal: 'Default', handSize_large: 'Large',
  setRiver: 'Discards', river_tidy: 'Tidy', river_nat: 'Natural',
  skin_jade: 'Jade', skin_night: 'Night', skin_autumn: 'Autumn', skin_purple: 'Violet',
  skin_dragon: 'Gold Dragon', skin_koi: 'Lotus Pond', skin_moon: 'Moonrise', skin_crane: 'Red Crane',
  skin_tide: 'Tide', skin_grove: 'Bamboo', skin_plum: 'Plum', skin_sand: 'Dunes', skin_stars: 'Stars',
  skin_rail: 'Coast Rail', skin_whale: 'Sky Whale', skin_court: 'Night Court', skin_firebird: 'Firebird', skin_cat: 'Rooftop Cat',
  setBack: 'Tile backs', matchBack: 'Match tiles',
  back_pine: 'Pine', back_navy: 'Navy', back_wine: 'Wine', back_bone: 'Ivory',
  back_ink: 'Ink', back_honey: 'Amber', back_violet: 'Plum', back_azure: 'Azure',
  fin_ivory: 'Cream', fin_pearl: 'Pearl', fin_porcelain: 'Porcelain',
  fin_celadon: 'Jade', fin_glacier: 'Ice', fin_agate: 'Agate',
  tenpai: 'Ready', tenpaiTip: 'Ready: one tile away from winning',
  fitHint: 'Turn to portrait and back for full screen',
  tingWait: 'Waits', tingAfter: 'Drop {tile} → waits', tingLeft: '{tile}, {n} left', twAria: ', leaves you ready',
  hrTitle: 'Key discard · What if?', hrLead: 'Tap a tile to try that discard.', hrHandAria: 'Your hand then',
  hrPlayed: 'Played', hrTry: 'Instead', hrBack: 'Back to played', hrNoWait: 'Dropping {tile} leaves no wait', hrLeft: '{tile}, {n} unseen', hrTotal: '{n} unseen in all', hrUnseen: 'unseen',
  hrTileAria: 'Compare dropping {tile}', hrPlayedAria: '{tile}, the tile you played', hrOff: 'Could not be discarded then',
  hrNote: 'Unseen includes tiles in other hands and the wall.',
  rotateTitle: 'Turn your phone sideways', rotateBody: 'This game plays in landscape: bigger tiles, easier to read.', rotateKeep: 'Stay in portrait',
  diceFlash: '{wind} {name} deals',
  avatarPick: 'Change avatar', avatarAuto: 'Auto', avatarMine: 'My photo', avatarN: 'Avatar {n}', avatarUpload: 'Upload a photo', avatarUploading: 'Uploading…', avatarLoginToUpload: 'Log in to upload your own photo', avatarSaved: 'Avatar updated', err_badAvatar: "That image can't be used. Try another photo.", err_badPhoto: "Can't read that file. Please pick a photo.", err_avatarLimit: 'No more photo changes today. Try tomorrow.',
  renamePrompt: 'New name (up to 16 characters)', renameSave: 'Save', renameDone: 'Name changed', err_guestLen: 'Names are 1–16 characters', err_renameLimit: 'No more name changes today. Try tomorrow.', renameAcctNote: 'Usernames are 3–16 characters, up to 3 changes a day; you log in with the new name',
  bn_chi: 'Chow', bn_peng: 'Pung', bn_gang: 'Kong', bn_agang: 'Kong', bn_bgang: 'Kong', bn_hu: 'Win', bn_zimo: 'Self-draw', bn_liuju: 'Draw',
  fiveOpt: 'Rounds', five_0: 'Unlimited', five_1: '5 rounds', fiveDoneN: 'Played {n}/5', fiveHand: 'Round {n}/5', fiveAgain: 'Play 5 more',
  fiveReport: 'Match results', fiveScore: 'Match score', fiveRank: 'No. {n}', fiveTied: 'Tied No. {n}', fiveChamp: 'Champion', fiveChampTied: 'Joint champions', fiveStandings: 'Standings', fiveSpectate: 'You were not in this match. Only players can share a personal report.', fiveSpectateTie: 'You were not in this match. Only players can share a personal report. The top spot is tied.',
  fiveWins: 'Won {n}', fiveBestOne: 'Best round {v}', fiveBot: 'AI', fiveNoScore: 'Sat out round {n}', fiveNoRows: 'No results yet',
  fiveYouRank: 'You: No. {n}', fiveLead: 'Leading: {name}', fiveBoardTip: 'Show the standings',
  fiveHl_best: 'Best round', fiveHl_streak: 'Longest streak', fiveHl_comeback: 'Comeback', fiveStreakN: '{n} in a row', fiveMore: ' +{n}',
  fiveNote: 'Only these five rounds count toward your match score.', fiveRaw: 'Review this round',
  fiveSkip: 'Play without them', fiveSkipShort: 'Go on', fiveSkipHint: 'A player dropped. Wait for them, or let the AI take over.',
  fiveShare: 'Share', fiveShareTip: 'Share anonymously, no names or room code', fiveCopy: 'Copy report text', fiveShared: 'Report shared', fiveSaved: 'Report image saved', fiveCopied: 'Report text copied', fiveShareFail: 'Could not share; try Copy instead',
  fiveCopyFail: 'Copy failed; try again', err_inSeries: 'Finish this match before changing the number of rounds.',
};

export const DICT: Record<Lang, Record<Key, string>> = { zh, en };

// ---------- 语言选择：自己点过的 > 链接里的 lang > 浏览器 ----------
const LS = 'mj-lang';
export function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(LS);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch { /* 隐私模式 */ }
  const q = new URLSearchParams(location.search).get('lang');
  if (q === 'zh' || q === 'en') return q;
  return /^zh\b/i.test(navigator.language || '') ? 'zh' : 'en';
}
export let lang: Lang = 'zh';
export function setLang(l: Lang, remember = false) {
  lang = l;
  document.documentElement.lang = l === 'zh' ? 'zh-CN' : 'en';
  if (remember) try { localStorage.setItem(LS, l); } catch { /* 忽略 */ }
}

export function t(k: Key, vars?: Record<string, string | number>): string {
  let s = DICT[lang][k] ?? k;
  if (vars) for (const [a, b] of Object.entries(vars)) s = s.split('{' + a + '}').join(String(b));
  return s;
}
export function errText(code: string): string {
  const k = ('err_' + code) as Key;
  return k in zh ? t(k) : t('err_unknown');
}

// ---------- 牌名、风、术语 ----------
const NUM = '一二三四五六七八九';
const HONOR_ZH = ['东风', '南风', '西风', '北风', '红中', '发财', '白板'];
const HONOR_EN = ['East', 'South', 'West', 'North', 'Red Dragon', 'Green Dragon', 'White Dragon'];
/** 牌面代码（设计会话的文件名）：m 万、s 条、p 筒；we ws ww wn；dr dg dw */
export function code(k: number): string {
  if (k < 9) return 'm' + (k + 1);
  if (k < 18) return 's' + (k - 8);
  if (k < 27) return 'p' + (k - 17);
  return ['we', 'ws', 'ww', 'wn', 'dr', 'dg', 'dw'][k - 27];
}
/** 英文牌名用角标同一套：3C=三万、3B=三条、3D=三筒 */
export function tileName(k: number): string {
  if (k < 0) return '';
  if (lang === 'zh') return k < 27 ? NUM[k % 9] + '万条筒'[Math.floor(k / 9)] : HONOR_ZH[k - 27];
  return k < 27 ? (k % 9) + 1 + 'CBD'[Math.floor(k / 9)] : HONOR_EN[k - 27];
}
const WIND_ZH = '东南西北';
const WIND_EN = ['East', 'South', 'West', 'North'];
/** 座位风：中文「南」，英文「南 South」（风字保留，规则允许） */
export function windLabel(w: number): string {
  return lang === 'zh' ? WIND_ZH[w] : WIND_ZH[w] + ' ' + WIND_EN[w];
}
export function windShort(w: number): string { return WIND_ZH[w]; }
export function windWord(w: number): string { return lang === 'zh' ? WIND_ZH[w] : WIND_EN[w]; }

const BOT_EN: Record<string, string> = { 阿福: 'Ah Fu', 阿旺: 'Ah Wang', 小玲: 'Xiao Ling', 老林: 'Lao Lin' };
/** 电脑和默认名字按语言显示；玩家自己起的名字原样 */
export function seatName(name: string): string {
  if (lang === 'zh') return name;
  if (Object.hasOwn(BOT_EN, name)) return BOT_EN[name]; // 不读原型上的 constructor、toString（dir3 13）
  let m = /^电脑(\d)$/.exec(name);
  if (m) return 'CPU ' + m[1];
  m = /^玩家(\d+)$/.exec(name);
  if (m) return 'Player ' + m[1];
  return name;
}

const PERSONA_EN: Record<string, string> = { 稳健老手: 'Steady veteran', 激进赌徒: 'Bold gambler', 话痨阿姨: 'Chatty auntie', 冷面高手: 'Stone-faced pro' };
export function personaLabel(p: string): string { return lang === 'zh' ? p : PERSONA_EN[p] ?? p; }

export function modelLabel(id: string, label: string): string {
  if (lang === 'zh') return label;
  if (id === 'rule') return 'Rule bot';
  if (id === 'deepseek') return 'DeepSeek (official)';
  if (id === 'minimax') return 'MiniMax (official)';
  return label.replace('（OpenRouter）', ' (OpenRouter)').replace(/[（]/g, ' (').replace(/[）]/g, ')');
}

export function phrase(i: number): string { return i >= MEMORY_FIRST ? memoryPhrase(i, lang !== 'zh') : (lang === 'zh' ? PHRASES : PHRASES_EN)[i] ?? ''; }
export function emoteLabel(i: number): string { const e = EMOTES[i]; return e ? (lang === 'zh' ? e.label : e.en) : ''; }

// ---------- 算分项 ----------
export interface Item { label: string; k?: string; t?: number; n?: number; why?: string; hu?: number; fan?: number }
const ITEM: Record<string, [string, string]> = {
  'meld:peng': ['碰', 'Pung'], 'meld:chi': ['吃', 'Chow'], 'meld:mgang': ['明杠', 'Exposed kong'],
  'meld:bgang': ['补杠', 'Added kong'], 'meld:agang': ['暗杠', 'Concealed kong'],
  'pung:exposed': ['明刻', 'Exposed pung'], 'pung:concealed': ['暗刻', 'Concealed pung'], pair: ['将', 'Pair'],
  flower: ['花', 'Flowers'], single: ['单吊', 'Single wait'], closed: ['嵌档', 'Middle wait'], edge: ['靠柄', 'Edge wait'],
  selfDraw: ['自摸', 'Self-draw'], pure: ['清一色', 'Full flush'], mixed: ['混一色', 'Half flush'],
  allPungs: ['碰碰胡', 'All pungs'], ping: ['平胡', 'All chows'], natural: ['得（赖子）还原', 'Wild as itself'],
  kongBloom: ['杠上开花', 'Win on kong replacement'], robKong: ['抢杠胡', 'Robbing the kong'], lastTile: ['海底捞月', 'Last tile'],
  bigHook: ['大吊车', 'Big hook (one tile left)'], selfDrawWild: ['自摸得（赖子）', 'Self-drawn Wild'], fourWinds: ['四风会齐', 'Four winds'],
  base: ['底胡', 'Base'], manguan: ['满贯', 'Four flowers'],
};
export function itemText(it: Item): string {
  const k = it.k ?? '';
  const L = lang === 'zh' ? 0 : 1;
  const sep = lang === 'zh' ? ' ' : ' · ';
  if (k === 'wilds') {
    if (!it.n) return lang === 'zh' ? '手里无得（赖子）' : 'No Wilds in hand';
    return lang === 'zh' ? `${it.n} 张得（赖子）` : `${it.n} Wilds in hand`;
  }
  if (k === 'flower' || k === 'natural' || k === 'manguan') return `${ITEM[k][L]} ×${it.n ?? 0}`;
  const base = ITEM[k]?.[L] ?? (lang === 'zh' ? it.label : k);
  let s = it.t !== undefined && it.t >= 0 ? base + sep + tileName(it.t) : base;
  if (it.why === 'seatWind') s += lang === 'zh' ? '（门风）' : ' (seat wind)';
  return s;
}
