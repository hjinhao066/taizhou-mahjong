/* 新手指南 / How to play（12-12）
   从首页「新手指南」或牌桌里的规则按钮进。浮层两个标签：新手指南 | 完整规则。
   指南 5 关，一关一屏，左右翻（按钮、方向键、手指左右滑）。前两关是能点的小练习。
   牌桌里打开时按这桌的设置改说法：tiles=13 / 16，wilds=false（无赖子）。
   参数：s=guide&lv=1..5（叠在首页上）；guide=open（任何状态上打开）；gt=13；gw=0；tab=rules
   数字全部以 RULES.md 第 5 节为准。 */
(function () {
  const U = window.MJUI;
  const EN = U.EN;
  const P = new URLSearchParams(location.search);
  const L = (zh, en) => EN ? en : zh;
  const T = (c, cls = '') => U.T(c, cls + ' nod');
  const DE = (c) => U.T(c, 'g-de').replace('</span>', '<i class="de" aria-label="' + L('得', 'Wild') + '"></i></span>');
  const row = (cs, cls = '') => `<span class="g-set ${cls}">${cs.map(c => c === '_' ? '<span class="t g-gap" aria-label="' + L('空位', 'gap') + '"></span>' : T(c)).join('')}</span>`;
  const ICON = {
    prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    no: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15M14 6l6 6-6 6"/></svg>',
  };

  /* ---------- 文案：中英对照（HANDOFF 的对照表就照这里抄） ---------- */
  function levels(o) {
    const n = o.tiles, sets = n === 13 ? 4 : 5, win = n + 1;
    return [
      { // 1 怎么赢
        short: L('怎么赢', 'Win'),
        title: L(`凑齐 ${sets} 组 + 1 对，就胡`, `${sets} sets + 1 pair wins`),
        lines: [
          L('一组是<b>顺子</b>（同花色连着三张）或<b>刻子</b>（三张一样）。', 'A set is a <b>run</b> (three in a row, one suit) or <b>three of a kind</b>.'),
          L(`起手 ${n} 张，第 ${win} 张正好凑齐，就点「胡」。`, `You hold ${n} tiles. When tile ${win} completes the hand, tap <b>Win</b>.`),
          n === 13 ? L('16 张版是 5 组 + 1 对。', 'The 16-tile game needs 5 sets + 1 pair.') : L('13 张版是 4 组 + 1 对。', 'The 13-tile game needs 4 sets + 1 pair.'),
        ],
        art: practiceWin,
      },
      { // 2 吃 碰 杠
        short: L('吃碰杠', 'Claims'),
        title: L('吃、碰、杠', 'Chow, Pung, Kong'),
        lines: [
          L('<b>吃</b>：只能吃<b>上家</b>（左手边）打的牌，凑成顺子。字牌不能吃。', '<b>Chow</b>: only from the player on your <b>left</b>, to make a run. Number tiles only.'),
          L('<b>碰</b>：谁打的都能碰，凑成三张一样。', '<b>Pung</b>: from anyone, to make three of a kind.'),
          L('<b>杠</b>：四张一样。杠完从牌尾补一张。', '<b>Kong</b>: four of a kind. Then draw one from the end of the wall.'),
        ],
        art: practiceClaim,
      },
      { // 3 白板和得
        short: L('白板和得', 'Flowers'),
        title: o.wilds ? L('白板和「得」', 'White Dragon and the Wild') : L('白板（花）', 'White Dragon (flower)'),
        lines: [
          L('摸到<b>白板</b>会自动亮在你名牌旁边，再补一张。每张白板 <b>+4 胡</b>，还<b>翻一倍</b>。', 'A <b>White Dragon</b> is laid out next to your name and replaced. Each one adds <b>4 points</b> and <b>doubles</b> your score.'),
          o.wilds
            ? L('开局翻一张牌定「<b>得</b>」，跟它一样的另外 3 张能当<b>任何牌</b>用。别人打出的得不能吃、碰、胡。', 'At the start one tile is flipped. Its other 3 copies are <b>Wild</b>: each can be <b>any tile</b>. A discarded Wild can\'t be claimed.')
            : L('这桌没有「得」：每张牌只当它自己用。', 'No Wilds at this table: every tile is just itself.'),
          o.wilds ? L('得正好翻到白板时，改由红中当花。', 'If the Wild is the White Dragon, the Red Dragon becomes the flower.') : '',
        ].filter(Boolean),
        art: artFlowerWild,
      },
      { // 4 分怎么来
        short: L('算分', 'Points'),
        title: L('分怎么来', 'Where points come from'),
        lines: [
          L('胡了先有<b>底胡 10</b>，再加手里每组的胡数。', 'A win starts at <b>10</b>, plus points for each set.'),
          L('每 <b>1 番</b>，总数<b>乘 2</b>。常见的番：每张白板、自家门风刻、中发刻各 1 番；碰碰胡 2 番；清一色 4 番。', 'Each <b>double</b> multiplies the total by <b>2</b>. Common ones: each flower, your seat wind or a dragon set: 1 each; all sets three of a kind: 2; one suit only: 4.'),
          L('结算页会一条条算好，不用自己算。', 'The results screen adds it all up for you.'),
        ],
        art: artPoints,
      },
      { // 5 怎么付钱
        short: L('付钱', 'Paying'),
        title: L('怎么付钱', 'Paying up'),
        lines: [
          L('牌点往上取整到十位，<b>再除以 10</b> 就是要付的钱。', 'Round the points <b>up</b> to the next 10, then <b>divide by 10</b>: that is the payment.'),
          L('跟<b>庄家</b>有关的都付全额；两个闲家之间<b>减半</b>。', 'Anything with the <b>dealer</b> is paid in full; between two other players it\'s <b>half</b>.'),
          L('最多 400，叫「<b>劣子</b>」，每家付 40。没胡的人之间也按牌点互相比。', 'Points are capped at <b>400</b> (each pays 40). Players who didn\'t win also settle with each other.'),
        ],
        art: artPay,
      },
    ];
  }

  /* ---------- 第 1 关练习：点出能胡的那张 ---------- */
  function practiceWin(o, st) {
    const done = st.win === 'm3';
    const groups = [
      [['m1', 'm2', done ? 'm3' : '_'], L('顺子', 'Run')], [['p5', 'p5', 'p5'], L('刻子', '3 of a kind')], [['s7', 's8', 's9'], L('顺子', 'Run')],
      [['we', 'we', 'we'], L('刻子', '3 of a kind')], [['dr', 'dr', 'dr'], L('刻子', '3 of a kind')], [['dg', 'dg'], L('对子', 'Pair')],
    ].filter((_, i) => !(o.tiles === 13 && i === 4));   // 13 张版少一组：去掉红中那组，空位那组一定留着
    const hand = groups.map(([cs, cap], i) => `<figure class="g-grp${done || i ? '' : ' need'}">${row(cs)}<figcaption>${cap}</figcaption></figure>`).join('');
    const opts = [['m4', L('一二四不连着', '1-2-4 is not a run')], ['m3', ''], ['s9', L('九条凑不成顺子', '9 Bamboo doesn\'t fit')]];
    const pick = opts.map(([c, why]) => {
      const on = st.win === c, ok = c === 'm3';
      return `<button type="button" class="g-pick${on ? (ok ? ' ok' : ' bad') : ''}" data-win="${c}" aria-pressed="${on}">${T(c)}${on ? `<i class="g-mark">${ok ? ICON.ok : ICON.no}</i>` : ''}</button>`;
    }).join('');
    const msg = !st.win ? L('还差一张就胡。点出能胡的那张：', 'One tile from winning. Tap the tile that wins:')
      : done ? L(`对了！三万补成一二三，${o.tiles === 13 ? 4 : 5} 组 + 1 对，胡！`, `Yes! The 3 makes 1-2-3: ${o.tiles === 13 ? 4 : 5} sets + 1 pair. Win!`)
      : opts.find(x => x[0] === st.win)[1] + L('，再试一张。', '. Try another.');
    return `<div class="g-hand${done ? ' won' : ''}">${hand}</div>
      <p class="g-q${done ? ' ok' : st.win ? ' bad' : ''}" role="status">${msg}</p>
      ${done ? '' : `<div class="g-picks">${pick}</div>`}`;
  }

  /* ---------- 第 2 关练习：吃还是碰 ---------- */
  const CLAIM_Q = [
    { who: L('上家', 'Left player'), c: 'm4', ans: 'chi', why: { peng: L('碰要手里有两张四万', 'A pung needs two 4s in your hand'), pass: L('能吃就别放过', 'You can use it — don\'t pass') }, ok: L('对！上家的四万配五万六万，吃成四五六。', 'Right! The 4 with your 5 and 6 makes a run.') },
    { who: L('对家', 'Player opposite'), c: 'p9', ans: 'peng', why: { chi: L('只能吃上家的牌', 'You can only chow from your left'), pass: L('你有两张九筒，能碰', 'You hold two 9 Dots — pung it') }, ok: L('对！谁打的都能碰，九筒凑成三张。', 'Right! Pung works from anyone: three 9 Dots.') },
  ];
  function practiceClaim(o, st) {
    const i = Math.min(st.claimI || 0, CLAIM_Q.length);
    if (i >= CLAIM_Q.length) {
      return `<div class="g-kong"><div class="g-eq">${row(['we', 'we', 'we'])}<span class="g-plus">+</span>${row(['we'])}${ICON.arrow}${row(['we', 'we', 'we', 'we'], 'kong')}</div>
        <p class="g-q ok" role="status">${L('两题全对。再记一条：四张一样就能<b>杠</b>，杠完从牌尾补一张。', 'Both right. One more: four of a kind is a <b>Kong</b>, then you draw a replacement.')}</p>
        <button type="button" class="g-again" data-claim="reset">${L('再练一次', 'Try again')}</button></div>`;
    }
    const q = CLAIM_Q[i];
    const res = st.claim;
    const lab = { chi: L('吃', 'Chow'), peng: L('碰', 'Pung'), pass: L('过', 'Pass') };
    const btns = ['pass', 'chi', 'peng'].map(k => `<button type="button" class="ab g-ab${k === 'pass' ? ' pass' : ''}${res === k ? (k === q.ans ? ' ok' : ' bad') : ''}" data-claim="${k}">${lab[k]}</button>`).join('');
    const msg = !res ? L(`${q.who}打出这张，你要不要？`, `The ${q.who.toLowerCase()} discards this. Your move?`)
      : res === q.ans ? q.ok : q.why[res] + L('，再选一次。', '. Pick again.');
    return `<div class="g-claim">
        <div class="g-disc"><span class="g-who">${q.who}</span>${T(q.c, 'big')}</div>
        <div class="g-mine"><span class="g-who">${L('你手里', 'Your hand')}</span>${row(['m5', 'm6'])}${row(['p9', 'p9'])}${row(['s2', 'wn'])}</div>
      </div>
      <p class="g-q${res ? (res === q.ans ? ' ok' : ' bad') : ''}" role="status">${msg}</p>
      ${res === q.ans ? `<button type="button" class="g-again" data-claim="next">${i ? L('看看杠', 'See kong') : L('下一题', 'Next question')}</button>` : `<div class="g-abs">${btns}</div>`}
      <ol class="g-dots" aria-label="${L('第', 'Question ')}${i + 1}/2">${CLAIM_Q.map((_, k) => `<li class="${k < i ? 'done' : k === i ? 'on' : ''}"></li>`).join('')}</ol>`;
  }

  /* ---------- 第 3 关图例：白板 + 得 ---------- */
  function artFlowerWild(o) {
    const fl = `<div class="g-card"><div class="g-eq">${T('dw', 'big')}${ICON.arrow}<span class="g-plate">${U.avatar(1)}<b>${L('我', 'Me')}</b><span class="g-fl">${T('dw')}<i>×1</i></span></span></div>
      <p>${L('+4 胡，翻一倍', '+4 points, ×2')}</p></div>`;
    if (!o.wilds) return `<div class="g-cards one">${fl}</div>`;
    const wd = `<div class="g-card"><div class="g-eq"><span class="g-flip">${T('p8')}<small>${L('翻出', 'Flipped')}</small></span>
        ${row(['m3'])}${DE('p8')}${row(['m5'])}<span class="g-plus">=</span>${row(['m3', 'm4', 'm5'])}</div>
      <p>${L('这局得是八筒：得当四万用', 'Wild is the 8 Dots here: it plays as the 4')}</p></div>`;
    return `<div class="g-cards">${fl}${wd}</div>`;
  }

  /* ---------- 第 4 关图例：胡数表 + 番 ---------- */
  function artPoints() {
    const tr = (name, ex, a, b) => `<tr><th>${name}</th><td class="g-ex">${ex}</td><td>${a}</td><td>${b}</td></tr>`;
    return `<table class="g-tbl"><thead><tr><th></th><th></th><th>${L('2–8', '2–8')}</th><th>${L('一九、字', '1, 9, honors')}</th></tr></thead><tbody>
      ${tr(L('碰', 'Pung'), row(['p5', 'p5', 'p5']), 2, 4)}
      ${tr(L('暗刻', 'Concealed'), row(['m9', 'm9', 'm9']), 4, 8)}
      ${tr(L('明杠', 'Open kong'), row(['s3', 's3', 's3', 's3']), 8, 16)}
      ${tr(L('暗杠', 'Hidden kong'), row(['wn', 'wn', 'wn', 'wn']), 16, 32)}</tbody></table>
      <p class="g-formula">${L('牌点 = (10 + 胡数) × 2<sup>番</sup>', 'Score = (10 + points) × 2<sup>doubles</sup>')}</p>`;
  }

  /* ---------- 第 5 关图例：付钱小例子 ---------- */
  function artPay() {
    const r = (from, to, amt, note) => `<li><span class="g-p">${from}</span>${ICON.arrow}<span class="g-p">${to}</span><b class="num">${amt}</b><small>${note}</small></li>`;
    return `<div class="g-pay">
      <p class="g-ex-h">${L('南家（闲家）胡，牌点 132，进位成', 'South (not dealer) wins with 132, rounded up to')} <b class="num">140</b></p>
      <ol>${r(L('庄家', 'Dealer'), L('南', 'South'), 14, L('全额', 'full'))}${r(L('西', 'West'), L('南', 'South'), 7, L('减半', 'half'))}${r(L('北', 'North'), L('南', 'South'), 7, L('减半', 'half'))}</ol></div>`;
  }

  /* ---------- 浮层 ---------- */
  let st = null;
  function open(opt = {}) {
    U.closePops();
    st = { tab: opt.tab || 'guide', lv: Math.min(5, Math.max(1, +(opt.lv || st?.lv || 1))), tiles: opt.tiles || 16, wilds: opt.wilds !== false, win: null, claim: null, claimI: 0 };
    draw();
  }
  function close() { document.querySelector('.guide')?.remove(); document.removeEventListener('keydown', onKey); }
  function onKey(e) {
    if (e.key === 'Escape') close();
    if (st.tab !== 'guide') return;
    if (e.key === 'ArrowRight') go(st.lv + 1);
    if (e.key === 'ArrowLeft') go(st.lv - 1);
  }
  function go(n) { if (n < 1 || n > 5) return; st.lv = n; draw(); }

  function rulesTab() {
    const sec = [
      [L('牌', 'Tiles'), L('136 张：万、条、筒各 1–9，东南西北，中发白。白板当花。', '136 tiles: Characters, Bamboo, Dots 1–9, four winds, three dragons. White Dragon is a flower.')],
      [L('座位和轮次', 'Seats and turns'), L('庄家坐东，逆时针出牌。庄家胡就连庄。', 'Dealer sits East; play goes counter-clockwise. A dealer who wins deals again.')],
      [L('吃、碰、杠', 'Claims'), L('胡 > 杠、碰 > 吃。过胡不胡，过碰不碰。', 'Win beats kong and pung, which beat chow.')],
      [L('胡牌', 'Winning'), L('5 组 + 1 对。四张白板直接封顶。', '5 sets + 1 pair. Four flowers win at the cap.')],
      [L('算分', 'Scoring'), L('胡数、番数、牌点、结算，含两个完整例子。', 'Points, doubles, settlement, with two full examples.')],
      [L('13 张版、无赖子版', '13-tile and no-Wild tables'), L('房主开局前可以切换。', 'The host can switch before a hand starts.')],
    ];
    return `<div class="g-rules">${sec.map(([h, t]) => `<details><summary>${h}</summary><p>${t}</p></details>`).join('')}</div>`;
  }

  function draw() {
    const LV = levels(st);
    let el = document.querySelector('.guide');
    const first = !el;
    if (first) {
      el = document.createElement('section');
      el.className = 'guide'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
      document.body.appendChild(el);
      document.addEventListener('keydown', onKey);
      let x0 = null;
      el.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
      el.addEventListener('touchend', e => {
        if (x0 == null || st.tab !== 'guide') return;
        const dx = e.changedTouches[0].clientX - x0; x0 = null;
        if (Math.abs(dx) > 60) go(st.lv + (dx < 0 ? 1 : -1));
      });
    }
    el.setAttribute('aria-label', L('新手指南', 'How to play'));
    const lv = LV[st.lv - 1];
    const tabs = `<div class="g-tabs" role="tablist">${[['guide', L('新手指南', 'How to play')], ['rules', L('完整规则', 'Full rules')]].map(([k, t]) =>
      `<button type="button" role="tab" aria-selected="${st.tab === k}" class="${st.tab === k ? 'on' : ''}" data-tab="${k}">${t}</button>`).join('')}</div>`;
    const steps = st.tab === 'guide' ? `<ol class="g-steps">${LV.map((x, i) => `<li><button type="button" class="${i + 1 === st.lv ? 'on' : i + 1 < st.lv ? 'done' : ''}" data-lv="${i + 1}" aria-label="${L('第', 'Level ')}${i + 1}${L('关', '')} · ${x.short}" aria-current="${i + 1 === st.lv ? 'step' : 'false'}"><b class="num">${i + 1}</b><span>${x.short}</span></button></li>`).join('')}</ol>` : '';
    const head = `<header class="g-head">${tabs}${steps}${U.ib('close', L('关闭', 'Close'), 'g-close')}</header>`;
    let body, foot;
    if (st.tab === 'rules') {
      body = rulesTab();
      foot = `<footer class="g-foot"><span></span><button type="button" class="btn primary" data-act="g-play">${L('开始游戏', 'Start game')}</button></footer>`;
    } else {
      body = `<div class="g-body lv${st.lv}"><div class="g-text"><h2><span class="g-no num">${st.lv}</span>${lv.title}</h2><ul>${lv.lines.map(t => `<li>${t}</li>`).join('')}</ul></div>
        <div class="g-art">${lv.art(st, st)}</div></div>`;
      const prev = `<button type="button" class="g-nav" data-lv="${st.lv - 1}" aria-label="${L('上一关', 'Previous')}" title="${L('上一关', 'Previous')}"${st.lv === 1 ? ' disabled' : ''}>${ICON.prev}</button>`;
      foot = st.lv < 5
        ? `<footer class="g-foot">${prev}<button type="button" class="btn primary g-next" data-lv="${st.lv + 1}">${L('下一关', 'Next')}${ICON.next}</button></footer>`
        : `<footer class="g-foot">${prev}<div class="g-end"><button type="button" class="btn ghost" data-tab="rules">${L('看完整规则', 'Full rules')}</button><button type="button" class="btn primary" data-act="g-play">${L('开始游戏', 'Start game')}</button></div></footer>`;
    }
    el.innerHTML = head + `<div class="g-main">${body}</div>` + foot;
    el.querySelector('[data-act="g-close"]').onclick = close;
    el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; U.store('mj-guide-tab', st.tab); draw(); });
    el.querySelectorAll('[data-lv]').forEach(b => b.onclick = () => go(+b.dataset.lv));
    el.querySelectorAll('[data-win]').forEach(b => b.onclick = () => { st.win = b.dataset.win; draw(); });
    el.querySelectorAll('[data-claim]').forEach(b => b.onclick = () => {
      const k = b.dataset.claim;
      if (k === 'next') { st.claimI++; st.claim = null; }
      else if (k === 'reset') { st.claimI = 0; st.claim = null; }
      else st.claim = k;
      draw();
    });
    el.querySelectorAll('[data-act="g-play"]').forEach(b => b.onclick = close);
    if (first) el.querySelector('.g-next, .btn.primary')?.focus({ preventScroll: true });
  }

  window.MJGuide = { open, close };

  // 直接打开（效果稿截图用）
  const want = P.get('s') === 'guide' || P.get('guide') === 'open';
  if (want) {
    open({ tab: P.get('tab') === 'rules' ? 'rules' : 'guide', lv: P.get('lv') || 1, tiles: P.get('gt') === '13' ? 13 : 16, wilds: P.get('gw') !== '0' });
    if (P.get('win')) { st.win = P.get('win'); draw(); }
    if (P.get('claim')) { const [i, k] = P.get('claim').split(':'); st.claimI = +i; st.claim = k || null; draw(); }
  }
})();
