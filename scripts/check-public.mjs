// 部署前的闸（12-12 事故：从没有 design/ 的 worktree 部署，public/ 缺牌面和素材、app.css 只有 32KB，线上整页没样式）
// wrangler.jsonc 的 build.command 会在 wrangler deploy / dev 之前跑它；不满足就退出非 0，wrangler 拒绝继续
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';

const p = (f) => new URL('../public/' + f, import.meta.url);
const bad = [];
for (const d of ['tiles', 'assets']) {
  if (!existsSync(p(d)) || readdirSync(p(d)).length === 0) bad.push(`public/${d}/ 不存在或是空的`);
}
if (!existsSync(p('tiles/dr.svg'))) bad.push('public/tiles/dr.svg 不存在');
const glyphs = [...'mps'].flatMap(suit => [...'123456789'].map(n => suit + n)).concat(['we','ws','ww','wn','dr','dg','dw']);
for (const f of ['assets/estuary-felt.webp', 'assets/zimo.webp', 'tiles/ink/back.svg',
  ...glyphs.flatMap(code => ['','en/'].map(lang => `tiles/ink/${lang}${code}.svg`)),
  'assets/estuary-felt-thumb.webp', 'assets/enamel-dials.webp',
  ...['ivory','pearl','porcelain','celadon','glacier','amber','bamboo','agate'].flatMap(f => ['face','back'].map(side => `assets/stone-${f}-${side}.webp`)),
  ...['dragon', 'koi', 'moon', 'crane', 'rail', 'whale', 'court', 'firebird', 'cat'].flatMap(s => ['', '-tall', '-thumb'].map(size => `assets/table-${s}${size}.webp`)),
  ...['day', 'night'].flatMap(s => ['', '-small'].map(size => `assets/estuary-${s}${size}.webp`))]) {
  if (!existsSync(p(f)) || !statSync(p(f)).size) bad.push('public/' + f + ' 缺失或为空');
}
const css = existsSync(p('app.css')) ? statSync(p('app.css')).size : 0;
if (css < 80 * 1024) bad.push(`public/app.css 只有 ${Math.round(css / 1024)}KB（正常约 100KB，少于 80KB 说明没拷进 design/mockup/table.css）`);
// 配音：缺一句线上就没声（以前会退回浏览器机器音，老大 12-13 嫌难听，现在去掉了兜底）
// 只在有配音包的检出（主仓库）里卡；开源仓库、没拷配音的 worktree 没有 static/voice，语音不出声，照样能跑
if (existsSync(new URL('../static/voice', import.meta.url))) {
  const { missingVoice } = await import('./check-voice.mjs');
  const miss = missingVoice(fileURLToPath(new URL('../public/voice', import.meta.url)));
  if (miss.length) bad.push(`public/voice 缺 ${miss.length} 个配音文件，比如 ${miss.slice(0, 5).join('、')}`);
}
// 斗地主（/ddz）：页面三件、牌面（54 张 + 牌背）、地主/农民图标、特效（复审 25 提的：以前这里不查斗地主）
for (const f of ['ddz.html', 'ddz.js', 'ddz.css', 'ddz/cards/back.svg', 'ddz/cards/bj.svg', 'ddz/icons/landlord.svg', 'ddz/icons/farmer.svg', 'ddz/fx/bomb.webp']) {
  if (!existsSync(p(f))) bad.push(`public/${f} 不存在`);
}
const ddzCards = existsSync(p('ddz/cards')) ? readdirSync(p('ddz/cards')).filter((f) => f.endsWith('.svg')).length : 0;
if (ddzCards < 55) bad.push(`public/ddz/cards 只有 ${ddzCards} 张 SVG（要 54 张牌面 + 牌背）`);
if (existsSync(p('ddz.js')) && !/ddzRulesHTML|rules-body/.test(readFileSync(p('ddz.js'), 'utf8'))) bad.push('public/ddz.js 里没有规则页（构建不是最新的）');
if (bad.length) {
  console.error('拒绝部署：public/ 不完整。先在有 design/ 的主仓库里 npm run build。\n- ' + bad.join('\n- '));
  process.exit(1);
}
console.log(`public/ 检查通过：tiles ${readdirSync(p('tiles')).length} 个，assets ${readdirSync(p('assets')).length} 个，app.css ${Math.round(css / 1024)}KB，斗地主牌面 ${ddzCards} 张`);
