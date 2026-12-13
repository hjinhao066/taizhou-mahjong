/* 效果稿渲染 v4：按 URL 参数画开始页 / 牌桌 / 操作提示 / 结算 / 快捷语 / 表情 / 观战，并按视口算尺寸 token。
   参数：s=home|play|act|end|chat|emote|watch  skin=jade|night|autumn|purple  tiles=ivory|pearl|porcelain  set=open  lang=zh|en  chi=open  legend=open
   v4 按老大 12-12 给的四色主题参照图：所有牌正对屏幕（不倾斜、左右两家的牌也竖着立），八角中控台，胶囊按钮（胡在最右）。 */
(function () {
  const P = new URLSearchParams(location.search);
  const STATE = P.get('s') === 'guide' ? 'home' : (P.get('s') || 'play');  // s=guide：首页上直接打开新手指南（guide.js）
  const EN = P.get('lang') === 'en';
  const WATCH = STATE === 'watch';
  const root = document.documentElement;
  root.dataset.dir = P.get('dir') === 'b' ? 'b' : 'a';
  root.lang = EN ? 'en' : 'zh-CN';
  const SKINS = ['jade', 'night', 'autumn', 'purple'];
  root.dataset.skin = SKINS.includes(P.get('skin')) ? P.get('skin') : P.get('theme') === 'dark' ? 'night' : 'jade';
  const D = window.MJ;
  if (WATCH) D.seats.bottom = D.watch.bottom;
  // 牌面材质（像皮肤一样可切换）：ivory 象牙（默认）/ pearl 玉髓贝母 / porcelain 青花瓷
  const FINS = ['ivory', 'pearl', 'porcelain'];
  const FIN_NAME = { ivory: ['象牙', 'Ivory'], pearl: ['玉髓贝母', 'Pearl'], porcelain: ['青花瓷', 'Porcelain'] };
  const SKIN_NAME = { jade: ['翡翠', 'Jade'], night: ['蓝夜', 'Night'], autumn: ['秋韵', 'Autumn'], purple: ['紫夜', 'Violet'] };
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
  const pickFin = () => [P.get('tiles'), store('mj-tiles')].find(f => FINS.includes(f)) || 'ivory';
  let FIN, TILE_DIR, TILE_BASE;
  function setFin(f) {
    FIN = f; root.dataset.tiles = f;
    TILE_BASE = '../tiles/' + (f === 'ivory' ? '' : f + '/');
    TILE_DIR = TILE_BASE + (EN ? 'en/' : '');
  }
  setFin(pickFin());
  if (!P.get('skin') && SKINS.includes(store('mj-skin'))) root.dataset.skin = store('mj-skin');

  const NAME = { we: '东风', ws: '南风', ww: '西风', wn: '北风', dr: '红中', dg: '发财', dw: '白板' };
  const NUM = '一二三四五六七八九';
  const SUIT = { m: '万', p: '筒', s: '条' };
  const WIND_EN = { 东: 'East', 南: 'South', 西: 'West', 北: 'North' };
  const WIND_K = { 东: 'E', 南: 'S', 西: 'W', 北: 'N' };
  // 英文版界面全英文（牌面汉字保留）：名字、风位、庄、按钮、结算都换英文
  const NM = s => EN ? (s.nameEn || s.name) : s.name;
  const WD = w => EN ? WIND_K[w] : w;
  const tname = c => NAME[c] || (NUM[+c[1] - 1] + SUIT[c[0]]);
  const fmt = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US');
  const isDe = c => c === D.deFlip;
  const PH = EN ? D.phrasesEn : D.phrases;
  const clamp = (a, v, b) => Math.max(a, Math.min(v, b));

  const ICON = {
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.9-.9L3 20.5l1.5-4.6A8.4 8.4 0 0 1 3 11.5 8.5 8.5 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5z"/><path d="M8 10.5h8M8 14h5"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
    mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M23 9l-6 6M17 9l6 6"/></svg>',
    sound: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>',
    rule: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    exit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    signal: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="15" width="3.4" height="6" rx="1"/><rect x="8.5" y="11" width="3.4" height="10" rx="1"/><rect x="14" y="7" width="3.4" height="14" rx="1"/><rect x="19.5" y="3" width="3.4" height="18" rx="1" opacity=".35"/></svg>',
    wall: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="9" width="7" height="11" rx="1.5"/><rect x="14" y="9" width="7" height="11" rx="1.5"/><path d="M5 6h4M15 6h4" stroke-linecap="round"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><path d="M16 6l-4-4-4 4"/><path d="M12 2v13"/></svg>',
  };
  const ib = (icon, label, act = '') => `<button class="ib" type="button" data-act="${act}" aria-label="${label}" title="${label}">${ICON[icon]}</button>`;

  /* 背景：主题场景图 + 一张圆角牌桌（玉石/木边 + 金线 + 绒面） */
  const ORN = '<i class="tbl"></i>';

  /* ---------- 牌 ---------- */
  function T(c, cls = '') {
    const badge = isDe(c) && !cls.includes('nod') ? '<i class="de" aria-label="得"></i>' : '';
    return `<span class="t ${cls}" data-c="${c}"><img src="${TILE_DIR}${c}.svg" alt="${tname(c)}" draggable="false">${badge}</span>`;
  }
  const B = (cls = '') => `<span class="t bk ${cls}" aria-hidden="true"><img src="${TILE_BASE}back.svg" alt="" draggable="false"></span>`;
  const avatar = n => `<img class="av" src="../assets/avatar-${n}.webp" alt="" onerror="this.removeAttribute('src')">`;

  /* ---------- 名牌：头像 + 风位印章 + 庄 + 名字 + 分数 + 亮出的白板张数 ---------- */
  function flowers(pos) {
    const n = D.seats[pos].flowers;
    return `<span class="fl${n ? '' : ' zero'}" title="亮出白板 ${n} 张" aria-label="亮出白板 ${n} 张">${T(D.flowerTile, 'nod')}×${n}</span>`;
  }
  function plate(pos, turn, withFl = true) {
    const s = D.seats[pos];
    const muted = D.muted.includes(pos) ? `<i class="mutebadge" title="已静音" aria-label="已静音">${ICON.mute}</i>` : '';
    const inner = `${avatar(s.avatar)}<i class="seal" aria-label="${EN ? WIND_EN[s.wind] + ' seat' : s.wind + '风位'}">${WD(s.wind)}</i>${s.dealer ? (EN ? '<i class="dlr" title="Dealer" aria-label="Dealer">D</i>' : '<i class="dlr" title="庄家" aria-label="庄家">庄</i>') : ''}${muted}`;
    const av = pos === 'bottom' || WATCH
      ? `<span class="avw">${inner}</span>`
      : `<button type="button" class="avw avb" data-seat="${pos}" aria-label="${EN ? 'Throw emote at ' + NM(s) : '对' + s.name + '扔表情'}" title="${EN ? 'Emote' : '扔表情'}">${inner}</button>`;
    const nm = NM(s);
    return `<div class="plate${turn === pos ? ' turn' : ''}" data-seat="${pos}">${av}
      <div class="pi"><span class="nm"><span>${nm}</span>${withFl ? flowers(pos) : ''}</span><span class="sc ${s.score >= 0 ? 'pos' : 'neg'}">${fmt(s.score)}</span></div></div>`;
  }

  function oppTop(turn) {
    const s = D.seats.top;
    return `<div class="opp opp-top">${plate('top', turn)}
      <div class="backs">${Array.from({ length: s.backs }, () => B()).join('')}</div>
      <div class="melds">${s.melds.map(m => `<div class="meld">${m.map(c => T(c)).join('')}</div>`).join('')}</div></div>`;
  }
  function oppSide(pos, turn) {
    const s = D.seats[pos];
    return `<aside class="opp opp-side opp-${pos}">${plate(pos, turn)}
      <div class="cols"><div class="backs">${Array.from({ length: s.backs }, () => B()).join('')}</div>
      <div class="melds">${s.melds.map(m => `<div class="meld">${m.map(c => T(c)).join('')}</div>`).join('')}</div></div></aside>`;
  }

  /* ---------- 桌心：四家牌河 + 中控台 + 得 ---------- */
  function board(turn, claim) {
    const dz = D.discards;
    const lastPos = turn === 'bottom' ? 'right' : turn;
    const riv = (pos, cls) => dz[pos].map((c, i) => {
      const last = i === dz[pos].length - 1 && pos === lastPos;
      return T(c, `${cls}${last ? ' last' : ''}${last && claim ? ' claim' : ''}`);
    }).join('');
    // 方位盘 v6：圆形深色半透明底、细金线、云纹；四家风字沿内圈，轮到谁谁亮并有一道弧光；中心圆章写轮到那家的风
    const K = { bottom: 'pb', top: 'pt', left: 'pl', right: 'pr' };
    const ANG = { bottom: 180, top: 0, left: 270, right: 90 };
    const TW = w => EN ? WD(w) : (w === '东' ? '東' : w);
    const winds = Object.entries(K).map(([pos, k]) =>
      `<span class="dw ${k}${turn === pos ? ' on' : ''}">${TW(D.seats[pos].wind)}</span>`).join('');
    return `<main class="mid"><div class="board"><img class="ring" src="../assets/felt-ring.svg" alt="" aria-hidden="true">
      <div class="river r-t">${riv('top', '')}</div>
      <div class="river r-l">${riv('left', '')}</div>
      <div class="river r-r">${riv('right', '')}</div>
      <div class="river r-b">${riv('bottom', '')}</div>
      <div class="dial" role="img" aria-label="${EN ? `${WD(D.seats[turn].wind)} to play, ${D.countdown}s` : `轮到${D.seats[turn].wind}家，倒计时 ${D.countdown} 秒`}">
        <i class="dial-cloud"></i><i class="dial-tick"></i><i class="dial-arc" style="--a:${ANG[turn]}deg"></i>${winds}
        <b class="dial-seal">${TW(D.seats[turn].wind)}</b><span class="dial-cd">${D.countdown}</span>
      </div>
      <div class="deslot" title="得（赖子）：${tname(D.deFlip)}" aria-label="得是${tname(D.deFlip)}">${T(D.deFlip, 'nod')}<span>${EN ? 'Wild' : '得'}</span></div></div></main>`;
  }

  function me(hand, drawn, sel, melds = [], turn = '') {
    const tiles = WATCH ? hand.map(() => B()).join('')
      : hand.map((c, i) => T(c, i === sel ? 'sel' : '')).join('') + (drawn ? T(drawn, 'drawn') : '');
    const ml = melds.length ? `<div class="melds">${melds.map(m => `<div class="meld">${m.map(c => T(c)).join('')}</div>`).join('')}</div>` : '';
    if (root.dataset.orient === 'portrait') return `<footer class="me"><div class="row1">${plate('bottom', turn)}${ml}</div><div class="hand">${tiles}</div></footer>`;
    return `<footer class="me">${plate('bottom', turn, false)}${flowers('bottom')}${ml}<div class="hand">${tiles}</div></footer>`;
  }

  function actions(o) {
    const LBL = { chi: ['吃', 'Chow'], peng: ['碰', 'Pung'], gang: ['杠', 'Kong'], hu: ['胡', 'Win'] };
    const order = ['chi', 'peng', 'gang', 'hu'].filter(k => o.options.includes(k));
    const chiPick = (o.chi && o.chi.length > 1) || P.get('chi') === 'open'
      ? `<div class="chi-pick pop">${o.chi.map(g => `<button type="button" aria-label="吃 ${g.map(tname).join(' ')}">${g.map(c => T(c, c === o.claim ? 'claim nod' : 'nod')).join('')}</button>`).join('')}</div>` : '';
    const L = k => EN ? LBL[k][1] : LBL[k][0];
    return `<div class="actions" role="group" aria-label="可选操作">
      <div class="abw"><button type="button" class="ab pass">${EN ? 'Pass' : '过'}</button></div>
      ${order.map(k => `<div class="abw"><button type="button" class="ab${k === 'hu' ? ' primary' : ''}">${L(k)}</button>${k === 'chi' ? chiPick : ''}</div>`).join('')}</div>`;
  }

  function header(turn) {
    const guide = (EN ? ib('help', 'Tile guide', 'legend') : '') + ib('rule', EN ? 'How to play & rules' : '新手指南 · 规则', 'rule');
    const icons = WATCH
      ? `<div class="icons">${guide}${ib('gear', EN ? 'Settings' : '设置', 'set')}</div>`
      : `<div class="icons">${ib('chat', EN ? 'Quick chat' : '快捷语', 'chat')}${guide}${ib('gear', EN ? 'Settings' : '设置', 'set')}</div>`;
    const back = ib('back', WATCH ? (EN ? 'Leave' : '离开观战') : (EN ? 'Leave table' : '离开牌桌'), 'exit');
    const ttl = `<span class="ttl">${EN ? 'Taizhou Mahjong' : '台州麻将'}<i class="sealmk" aria-hidden="true">椒江</i></span>`;
    const rid = `<span class="rid" aria-label="${EN ? 'Room' : '房间'} ${D.roomId}，${EN ? 'latency' : '延迟'} ${D.ping}ms">${EN ? 'Room' : '房间'} <b class="num">${D.roomId}</b><i class="sig">${ICON.signal}<b class="num">${D.ping}ms</b></i></span>`;
    const watch = WATCH ? `<span class="watching" aria-label="观战中，${D.watch.viewers} 人在看">${ICON.eye}<span class="lbl">观战中</span><span class="num">${D.watch.viewers}</span></span>` : '';
    const wall = `<span class="wallc" title="${EN ? 'Tiles left in wall' : '牌墙剩余'}" aria-label="${EN ? D.wall + ' tiles left' : '余 ' + D.wall + ' 张'}">${ICON.wall}<b class="num">${D.wall}</b></span>`;
    const roundTxt = EN ? (VW() < 1600 ? D.roundEnShort : D.roundEn) : D.round;
    const room = `<div class="room"><b>${roundTxt}</b>${wall}${watch}</div>`;
    if (root.dataset.orient === 'portrait') return `<header class="top">${back}${room}${icons}</header>${oppTop(turn)}`;
    return `<header class="top">${back}${ttl}${room}${oppTop(turn)}${icons}${rid}</header>`;
  }

  function table(st) {
    const turn = st.turn;
    return `<div class="bg">${ORN}</div><div class="scene">${header(turn)}${oppSide('left', turn)}${oppSide('right', turn)}
      ${board(turn, st.claim)}${me(st.hand, st.drawn, st.selected, st.melds || [], turn)}</div>${st.options && !WATCH ? actions(st) : ''}`;
  }

  /* ---------- 结算 ---------- */
  function settle() {
    const e = D.end;
    const w = D.seats[e.winner];
    const grp = (g, cls = '') => `<div class="grp">${g.map(c => T(c, cls)).join('')}</div>`;
    const kv = list => list.map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join('');
    const rows = e.rows.map(r => {
      const s = D.seats[r.seat];
      return `<tr class="${r.seat === e.winner ? 'wr' : ''}"><td class="who"><div><img src="../assets/avatar-${s.avatar}.webp" alt="" onerror="this.removeAttribute('src')"><span>${EN ? WIND_EN[s.wind] : s.wind} · ${NM(s)}${r.note ? `<span class="note">${EN ? r.noteEn : r.note}</span>` : ''}</span>${s.dealer ? (EN ? '<i class="dlr" title="Dealer">D</i>' : '<i class="dlr" title="庄家" aria-label="庄家">庄</i>') : ''}</div></td>
        <td>${r.points}</td><td class="${r.toWinner > 0 ? 'pos' : 'neg'}">${fmt(r.toWinner)}</td><td class="${r.mutual > 0 ? 'pos' : r.mutual < 0 ? 'neg' : ''}">${r.mutual ? fmt(r.mutual) : '—'}</td>
        <td class="tot ${r.total > 0 ? 'pos' : 'neg'}">${fmt(r.total)}</td></tr>${r.note ? `<tr class="nr"><td colspan="5">${EN ? r.noteEn : r.note}</td></tr>` : ''}`;
    }).join('');
    return `<div class="veil"><section class="sheet" role="dialog" aria-label="${EN ? 'Hand result' : '本局结算'}">
      <div class="sh-head"><h2>${EN ? e.howEn : e.how}</h2><span class="who">${EN ? WIND_EN[w.wind] : w.wind + '家'} · ${NM(w)}</span><span class="big">${fmt(e.rows[0].total)}</span></div>
      <div class="sh-hand">${e.melds.map(g => grp(g)).join('')}${grp(e.hand)}${grp([e.win], 'win')}</div>
      <div class="sh-calc"><div class="calc-cols">
        <div><h3>${EN ? 'Hu points' : '胡数'} <b>${e.huTotal}</b></h3><div class="kv">${kv(EN ? e.huEn : e.hu)}</div></div>
        <div><h3>${EN ? 'Fan' : '番数'} <b>${e.fanTotal}</b></h3><div class="kv">${kv(EN ? e.fanEn : e.fan)}</div></div></div>
        <div class="fx">${e.huTotal} × 2<sup>${e.fanTotal}</sup> = ${e.raw} → <span class="cap">${e.capped ? (EN ? 'Cap ' : '封顶 ') : ''}${e.points}</span></div></div>
      <div class="sh-pay"><table class="pay"><thead><tr>${(EN ? ['Seat', 'Hand pts', 'To winner', 'Between', 'Total'] : ['座位', '牌点', '付胡家', '互算', '合计']).map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
      <div class="sh-foot">${ib('share', EN ? 'Share result' : '分享战绩')}<button type="button" class="btn primary">${EN ? 'Next hand' : '下一局'}</button></div>
    </section></div>`;
  }

  function home() {
    const s = D.seats.bottom;
    return `<div class="home"><div class="bar"><div class="plate"><span class="avw">${avatar(s.avatar)}</span><span class="sc">${s.score.toLocaleString('en-US')}</span></div>${ib('rule', EN ? 'Rules' : '规则', 'rules')}${ib('gear', EN ? 'Settings' : '设置', 'set')}</div>
      <div class="hero"><h1 class="logo-h">${EN ? '<img class="logo logo-en-img" src="../assets/logo-en.svg" alt="Taizhou Mahjong · Jiaojiang rules">' : '<img class="logo" src="../assets/logo.svg" alt="台州椒江麻将">'}</h1>
      <div class="acts"><div class="go-row"><button type="button" class="btn primary">${EN ? 'Start game' : '开始游戏'}</button><button type="button" class="btn guide-btn" data-act="guide">${EN ? 'How to play' : '新手指南'}</button></div>
      <form class="join" onsubmit="return false"><input inputmode="numeric" maxlength="6" placeholder="${EN ? 'Room no.' : '房间号'}" aria-label="${EN ? 'Room number' : '房间号'}"><button type="submit" class="btn jade">${EN ? 'Join' : '加入'}</button></form></div></div></div>`;
  }

  /* ---------- 快捷语音 / 动态表情 / 英文对照 ---------- */
  // 手机只横屏玩：竖着拿时整页转 90°（body 转），这里把屏幕坐标换回页面坐标
  const VW = () => root.dataset.rot === '1' ? innerHeight : innerWidth;
  const VH = () => root.dataset.rot === '1' ? innerWidth : innerHeight;
  const rectOf = el => {
    const s = el.getBoundingClientRect();
    if (root.dataset.rot !== '1') return s;
    const left = s.top, top = innerWidth - s.right, width = s.height, height = s.width;
    return { left, top, width, height, right: left + width, bottom: top + height };
  };
  const center = el => { const r = rectOf(el); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; };
  const avOf = seat => document.querySelector(`.plate[data-seat="${seat}"] .av`);
  const closePops = () => document.querySelectorAll('.pop:not(.chi-pick)').forEach(x => x.remove());

  // 气泡挂在说话那家头像朝桌心的一侧：对家在下方，上家在右，下家在左，自己在上方
  function bubble(seat, text) {
    const av = avOf(seat); if (!av) return;
    const { y, r } = center(av);
    const b = document.createElement('div');
    b.className = 'bubble tail-' + ({ top: 't', left: 'l', right: 'r', bottom: 'b' })[seat];
    b.setAttribute('role', 'status');
    b.innerHTML = `<i>${NM(D.seats[seat])}</i>${text}`;
    document.body.appendChild(b);
    const bw = b.offsetWidth, bh = b.offsetHeight, gap = 12;
    let L, Tp;
    if (seat === 'top') { L = r.left + r.width / 2 - 22; Tp = r.bottom + gap; }
    else if (seat === 'left') { L = r.right + gap; Tp = y - bh / 2; }
    else if (seat === 'right') { L = r.left - gap - bw; Tp = y - bh / 2; }
    else { L = r.left - 6; Tp = r.top - gap - bh; }
    b.style.left = clamp(6, L, VW() - bw - 6) + 'px';
    b.style.top = clamp(6, Tp, VH() - bh - 6) + 'px';
    if (!['chat', 'watch'].includes(STATE)) setTimeout(() => b.classList.add('out'), 3200);
  }

  function chatPanel() {
    closePops();
    const p = document.createElement('section');
    p.className = 'pop chat-panel'; p.setAttribute('aria-label', '快捷语');
    p.innerHTML = `<div class="pop-head"><b>${EN ? 'Quick chat' : '快捷语'}</b>${ib('close', EN ? 'Close' : '关闭')}</div><div class="pop-list">${PH.map((t, i) => `<button type="button" data-i="${i}">${t}</button>`).join('')}</div>`;
    document.body.appendChild(p);
    p.querySelector('.ib').onclick = () => p.remove();
    p.querySelectorAll('[data-i]').forEach(btn => btn.onclick = () => { p.remove(); bubble('bottom', PH[+btn.dataset.i]); });
  }

  function settings() {
    closePops();
    const nm = o => o[EN ? 1 : 0];
    const p = document.createElement('section');
    p.className = 'pop set-panel'; p.setAttribute('aria-label', EN ? 'Settings' : '设置');
    const skins = SKINS.map(k => `<button type="button" class="sw${root.dataset.skin === k ? ' on' : ''}" data-skin="${k}" aria-pressed="${root.dataset.skin === k}"><i class="chip chip-${k}"></i><span>${nm(SKIN_NAME[k])}</span></button>`).join('');
    const fins = FINS.map(f => {
      const base = '../tiles/' + (f === 'ivory' ? '' : f + '/') + (EN ? 'en/' : '');
      return `<button type="button" class="fin${FIN === f ? ' on' : ''}" data-fin="${f}" aria-pressed="${FIN === f}"><span class="fin-tiles fin-${f}">${['m1', 'p5', 'dr'].map(c => `<img src="${base}${c}.svg" alt="">`).join('')}</span><span>${nm(FIN_NAME[f])}</span></button>`;
    }).join('');
    p.innerHTML = `<div class="pop-head"><b>${EN ? 'Settings' : '设置'}</b>${ib('close', EN ? 'Close' : '关闭')}</div>
      <div class="set-body"><h3>${EN ? 'Table' : '桌面'}</h3><div class="sw-row">${skins}</div>
      <h3>${EN ? 'Tiles' : '牌面'}</h3><div class="fin-row">${fins}</div></div>`;
    document.body.appendChild(p);
    p.querySelector('.ib').onclick = () => p.remove();
    p.querySelectorAll('[data-skin]').forEach(b => b.onclick = () => { root.dataset.skin = b.dataset.skin; store('mj-skin', b.dataset.skin); render(); settings(); });
    p.querySelectorAll('[data-fin]').forEach(b => b.onclick = () => { setFin(b.dataset.fin); store('mj-tiles', b.dataset.fin); render(); settings(); });
  }

  function legend() {
    closePops();
    const rows = [['we', 'E', 'East wind'], ['ws', 'S', 'South wind'], ['ww', 'W', 'West wind'], ['wn', 'N', 'North wind'],
      ['dr', 'C', 'Red dragon'], ['dg', 'F', 'Green dragon'], ['dw', 'P', 'White · shown as a flower'],
      ['m5', '5C', 'Characters 1–9 (1C–9C)'], ['p5', '5D', 'Dots 1–9 (1D–9D)'], ['s5', '5B', 'Bamboo 1–9 (1B–9B)']];
    const p = document.createElement('section');
    p.className = 'pop legend'; p.setAttribute('aria-label', 'Tile guide');
    p.innerHTML = `<div class="pop-head"><b>Tile guide</b>${ib('close', 'Close')}</div><table>${rows.map(([c, k, t]) => `<tr><td>${T(c, 'nod')}</td><td class="k">${k}</td><td>${t}</td></tr>`).join('')}
      <tr><td><img src="../tiles/badge-de.svg" alt="" width="22" height="22"></td><td class="k">得</td><td>Wild (dé) · counts as any tile</td></tr></table>`;
    document.body.appendChild(p);
    p.querySelector('.ib').onclick = () => p.remove();
  }

  function emotePick(seat) {
    closePops();
    const s = D.seats[seat], muted = D.muted.includes(seat);
    const p = document.createElement('section');
    p.className = 'pop emote-pick'; p.setAttribute('aria-label', EN ? `Emote at ${NM(s)}` : `对${s.name}扔表情`);
    p.innerHTML = `<div class="pop-head"><b>${EN ? WIND_EN[s.wind] : s.wind} · ${NM(s)}</b>
      <button type="button" class="ib${muted ? ' on' : ''}" aria-pressed="${muted}" aria-label="${EN ? (muted ? 'Unmute ' : 'Mute ') + NM(s) : (muted ? '取消静音' : '静音') + s.name}" title="${EN ? (muted ? 'Unmute' : 'Mute') : (muted ? '取消静音' : '静音')}">${muted ? ICON.mute : ICON.sound}</button></div>
      <div class="emo-grid">${D.emotes.map(e => `<button type="button" data-e="${e.id}" aria-label="${EN ? e.nameEn : e.name}" title="${EN ? e.nameEn : e.name}"><img src="../assets/emote-${e.id}.webp" alt=""></button>`).join('')}</div>`;
    document.body.appendChild(p);
    const { x, y, r } = center(avOf(seat));
    const pw = p.offsetWidth, ph = p.offsetHeight;
    const L = seat === 'right' ? r.left - pw - 12 : seat === 'left' ? r.right + 12 : x - pw / 2;
    const Tp = seat === 'top' ? r.bottom + 12 : y - 30;
    p.style.left = clamp(6, L, VW() - pw - 6) + 'px';
    p.style.top = clamp(6, Tp, VH() - ph - 6) + 'px';
    p.querySelectorAll('[data-e]').forEach(btn => btn.onclick = () => { p.remove(); throwEmote('bottom', seat, btn.dataset.e); });
  }

  // 表情从扔的人头像飞到目标头像（抛物线 700ms），落地换命中图（鸡蛋→蛋液），停 1s 淡出
  function throwEmote(from, to, id) {
    const a = center(avOf(from)), b = center(avOf(to));
    const e = D.emotes.find(x => x.id === id);
    const img = document.createElement('img');
    img.className = 'fly'; img.src = `../assets/emote-${id}.webp`; img.alt = e.name;
    document.body.appendChild(img);
    const dx = b.x - a.x, dy = b.y - a.y, lift = Math.min(160, Math.hypot(dx, dy) * 0.35);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const at = (t, extra = '') => `translate(${a.x + dx * t}px, ${a.y + dy * t - lift * 4 * t * (1 - t)}px) translate(-50%,-50%) ${extra}`;
    const frames = reduce ? [{ transform: at(1) }] : Array.from({ length: 11 }, (_, i) => ({ transform: at(i / 10, `rotate(${i * 54}deg) scale(${0.7 + 0.03 * i})`) }));
    img.animate(frames, { duration: reduce ? 1 : 700, easing: 'cubic-bezier(.3,.1,.6,1)', fill: 'forwards' }).onfinish = () => {
      if (e.hit) img.src = `../assets/emote-${e.hit}.webp`;
      img.animate([{ transform: at(1, 'scale(1.5)') }, { transform: at(1, 'scale(1.15)') }], { duration: 220, fill: 'forwards' });
      setTimeout(() => img.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' }).onfinish = () => img.remove(), 1000);
    };
  }

  function wire(app) {
    document.querySelectorAll('.bubble, .pop:not(.chi-pick), .fly').forEach(x => x.remove());
    app.querySelectorAll('.avb').forEach(b => b.onclick = () => emotePick(b.dataset.seat));
    app.querySelectorAll('[data-act="chat"]').forEach(b => b.onclick = chatPanel);
    app.querySelectorAll('[data-act="legend"]').forEach(b => b.onclick = legend);
    app.querySelectorAll('[data-act="set"]').forEach(b => b.onclick = settings);
    app.querySelectorAll('[data-act="guide"]').forEach(b => b.onclick = () => window.MJGuide && MJGuide.open({ tab: 'guide' }));
    app.querySelectorAll('[data-act="rule"]').forEach(b => b.onclick = () => window.MJGuide && MJGuide.open({ tab: store('mj-guide-tab') || 'guide' }));
    app.querySelectorAll('[data-act="rules"]').forEach(b => b.onclick = () => window.MJGuide && MJGuide.open({ tab: 'rules' }));
    app.querySelectorAll('.hand .t:not(.bk)').forEach(t => t.addEventListener('click', () => {
      const on = t.classList.contains('sel');
      app.querySelectorAll('.hand .t.sel').forEach(x => x.classList.remove('sel'));
      if (!on) t.classList.add('sel');
    }));
    if (STATE === 'chat') { chatPanel(); bubble(D.bubble.seat, PH[D.bubble.text]); }
    if (STATE === 'emote') { emotePick('right'); setTimeout(() => throwEmote('top', 'left', 'egg'), 200); }
    if (WATCH) bubble('left', PH[3]);
    if (EN && P.get('legend') === 'open') legend();
    if (P.get('set') === 'open' && !document.querySelector('.set-panel')) settings();
  }

  /* ---------- 尺寸 token ---------- */
  function currentState() {
    if (STATE === 'act' || STATE === 'end') return D.act;
    if (WATCH) return { ...D.play, drawn: null };
    return D.play;
  }
  function layout() {
    // 手机（窄边 < 600）一律横屏：竖着拿就把整页转 90°，按横屏排版；平板竖屏仍用竖屏排版
    const rot = innerHeight > innerWidth && innerWidth < 600;
    root.dataset.rot = rot ? '1' : '0';
    document.body.style.width = rot ? innerHeight + 'px' : '';
    document.body.style.height = rot ? innerWidth + 'px' : '';
    const W = rot ? innerHeight : innerWidth, H = rot ? innerWidth : innerHeight;
    const portrait = H > W;
    root.style.setProperty('--vw', W + 'px'); root.style.setProperty('--vh', H + 'px');   // 转屏后 CSS 里的 100vw/100dvh 用这两个
    root.dataset.orient = portrait ? 'portrait' : 'landscape';
    root.dataset.compact = H < 520 ? '1' : '0';
    root.dataset.tight = !portrait && W < 900 ? '1' : '0';
    const ui = portrait ? 1 : clamp(1, H / 520, 1.5);
    const v = {};
    if (!portrait) {
      v.top = clamp(44, H * 0.075, 64);
      // 一行要放下：名牌 + 白板张数 + 亮牌（缩 0.72）+ 手牌 + 摸到的牌（隔 0.45 张）
      const st = currentState();
      const units = st.hand.length + (st.drawn ? 1.45 : 0) + (st.melds || []).flat().length * 0.72 + 0.4;
      const fixed = 24 + 46 * ui + 52 * ui + 24;
      v.th = Math.min((W - fixed) / units, H * 0.125, 72);
      v.bottom = v.th * (4 / 3 + 0.13) + 16;
      v.side = clamp(96, W * 0.12, 210);
      const midH = H - v.top - v.bottom;
      const frame = root.dataset.dir === 'b' ? 2.6 : 0;
      v.tr = Math.min((midH - 14) / ((H < 520 ? 14.8 : 15.4) + frame), (W - 2 * v.side) / (16 + frame), 50);
      v.tm = Math.min(clamp(16, v.tr * 1.05, 28), (v.top - 10) * 0.75);
      v.toprow = 0; v.actrow = 0;
    } else {
      v.top = 44;
      v.th = Math.min((W - 32) / 9.3, 60);
      v.side = clamp(40, W * 0.1, 96);
      v.tr = Math.min((W - 2 * v.side - 14) / (15.4 + (root.dataset.dir === 'b' ? 2.6 : 0)), 30);
      v.tm = clamp(16, v.tr * 1.05, 26);
      v.toprow = v.tm * 4 / 3 + 18;
      v.actrow = 84;
      v.bottom = 50 + 2 * v.th * (4 / 3 + 0.13) + v.th * 0.32 + 18;
    }
    v.board = v.tr * 6 + 2 * (v.tr * (!portrait && H < 520 ? 0.2 : 0.45) + 3 * v.tr * 4 / 3 + 6);
    root.style.setProperty('--ui', ui.toFixed(3));
    for (const [k, val] of Object.entries(v)) root.style.setProperty('--' + k, val.toFixed(1) + 'px');
    root.style.setProperty('--sw', (portrait ? Math.min(30, (W - 48) / 14.5) : Math.min(30, (Math.min(W, 1040) - 80) / 19)).toFixed(1) + 'px');
  }

  function render() {
    layout();
    const app = document.getElementById('app');
    if (STATE === 'home') app.innerHTML = home();
    else if (STATE === 'act') app.innerHTML = table(D.act);
    else if (WATCH) app.innerHTML = table({ ...D.play, drawn: null, selected: -1, turn: 'right' });
    else if (STATE === 'end') app.innerHTML = table({ ...D.act, options: null, turn: 'bottom', claim: null }) + settle();
    else app.innerHTML = table(D.play);
    wire(app);
  }
  let raf;
  addEventListener('resize', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); });
  render();
  window.MJUI = { T, ib, ICON, EN, store, avatar, closePops, rerender: () => render() };
})();
