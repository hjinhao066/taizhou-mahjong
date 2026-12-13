// 部署前的闸（12-12 事故：从没有 design/ 的 worktree 部署，public/ 缺牌面和素材、app.css 只有 32KB，线上整页没样式）
// wrangler.jsonc 的 build.command 会在 wrangler deploy / dev 之前跑它；不满足就退出非 0，wrangler 拒绝继续
import { existsSync, readdirSync, statSync } from 'node:fs';

const p = (f) => new URL('../public/' + f, import.meta.url);
const bad = [];
for (const d of ['tiles', 'assets']) {
  if (!existsSync(p(d)) || readdirSync(p(d)).length === 0) bad.push(`public/${d}/ 不存在或是空的`);
}
if (!existsSync(p('tiles/dr.svg'))) bad.push('public/tiles/dr.svg 不存在');
const css = existsSync(p('app.css')) ? statSync(p('app.css')).size : 0;
if (css < 80 * 1024) bad.push(`public/app.css 只有 ${Math.round(css / 1024)}KB（正常约 100KB，少于 80KB 说明没拷进 design/mockup/table.css）`);
// 配音：缺一句线上就没声（以前会退回浏览器机器音，老大 12-13 嫌难听，现在去掉了兜底）
// 只在有配音包的检出（主仓库）里卡；开源仓库、没拷配音的 worktree 没有 static/voice，语音不出声，照样能跑
if (existsSync(new URL('../static/voice', import.meta.url))) {
  const { missingVoice } = await import('./check-voice.mjs');
  const miss = missingVoice(new URL('../public/voice', import.meta.url).pathname);
  if (miss.length) bad.push(`public/voice 缺 ${miss.length} 个配音文件，比如 ${miss.slice(0, 5).join('、')}`);
}
if (bad.length) {
  console.error('拒绝部署：public/ 不完整。先在有 design/ 的主仓库里 npm run build。\n- ' + bad.join('\n- '));
  process.exit(1);
}
console.log(`public/ 检查通过：tiles ${readdirSync(p('tiles')).length} 个，assets ${readdirSync(p('assets')).length} 个，app.css ${Math.round(css / 1024)}KB`);
