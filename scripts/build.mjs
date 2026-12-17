// 构建：打包客户端、拷贝素材，最后生成 Worker 的提示词
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';
import { buildTileInk } from './tile-ink.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const p = (x) => root + x;
const out = p('public/');

mkdirSync(out, { recursive: true });

// design/ 的文件只读，拷过来改路径
const css = existsSync(p('design/mockup/table.css'))
  ? readFileSync(p('design/mockup/table.css'), 'utf8').replaceAll('../assets/', 'assets/').replaceAll('../tiles/', 'tiles/')
  : '';
// 功能包各自的样式接在后面（连庄特效、主屏幕应用和二维码）
const extraCss = ['src/client/streak.css', 'src/client/pwa.css', 'src/client/wild.css', 'src/client/coast.css', 'src/client/finishes.css'].filter((f) => existsSync(p(f))).map((f) => readFileSync(p(f), 'utf8')).join('\n');
const styles = css + '\n' + readFileSync(p('src/client/app.css'), 'utf8') + '\n' + extraCss;
writeFileSync(out + 'app.css', (await transform(styles, { loader: 'css', minify: true, target: ['safari15', 'chrome100'] })).code);

if (existsSync(p('design/tiles'))) cpSync(p('design/tiles'), out + 'tiles', { recursive: true, filter: (f) => !f.endsWith('.html') });
buildTileInk(p('design/tiles/'), out + 'tiles/ink/');
// 网站入口沿用牌桌的红中，方形画布内保留象牙侧面和绿色牌底，小标签页也能识别。
const redDragon = readFileSync(out + 'tiles/dr.svg', 'utf8').replace('<svg ', '<svg x="4" y="1" width="64" height="70" preserveAspectRatio="none" ');
writeFileSync(out + 'mahjong.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 80">
  <rect x="4" y="7" width="64" height="72" rx="8" fill="#096447"/>
  <rect x="4" y="4" width="64" height="71" rx="7" fill="#d7bf91"/>
  ${redDragon}
</svg>`);
if (existsSync(p('design/assets'))) cpSync(p('design/assets'), out + 'assets', { recursive: true, filter: (f) => !f.endsWith('.md') });
// 下架的牌材和图案牌背（12-14）留在 design/retired-finishes/ 备回滚，不发布；旧构建留在 public/ 的也清掉
if (existsSync(p('design/retired-finishes'))) {
  for (const f of readdirSync(p('design/retired-finishes')).filter((f) => f.endsWith('.webp'))) rmSync(out + 'assets/' + f, { force: true });
}
if (existsSync(p('static'))) cpSync(p('static'), out, { recursive: true });
// 有配音包（主仓库）时：代码里会放的每句配音都要有文件，缺一个就构建失败（开源仓库没有配音包，跳过）
if (existsSync(p('static/voice'))) {
  const { missingVoice } = await import('./check-voice.mjs');
  const miss = missingVoice(p('static/voice'));
  if (miss.length) { console.error(`语音缺 ${miss.length} 个文件：\n- ${miss.slice(0, 30).join('\n- ')}\n用 scripts/gen-voice.py 补。`); process.exit(1); }
}

const assets = existsSync(out + 'assets') ? readdirSync(out + 'assets').filter((f) => /\.(webp|png|svg|jpg)$/.test(f)) : [];
const version = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);

await build({
  entryPoints: [p('src/client/main.ts')], bundle: true, minify: true, format: 'iife', target: 'es2020',
  outfile: out + 'app.js', legalComments: 'none',
});

// 斗地主（DDZ.md 4.1）：单独打包，页面 /ddz（ddz.html）
await build({
  entryPoints: [p('src/client/ddz/main.ts')], bundle: true, minify: true, format: 'iife', target: 'es2020',
  outfile: out + 'ddz.js', legalComments: 'none',
});
writeFileSync(out + 'ddz.css', readFileSync(p('src/client/ddz/ddz.css'), 'utf8'));
// 斗地主素材（design/ddz/HANDOFF.md）：牌面、图标、特效、首页卡拷到 public/ddz/；插画原图、生成脚本、样张不拷
for (const d of ['cards', 'icons', 'fx', 'home']) {
  if (existsSync(p('design/ddz/' + d))) cpSync(p('design/ddz/' + d), out + 'ddz/' + d, { recursive: true });
}
writeFileSync(out + 'ddz.html', `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#1E5E44">
<title>斗地主</title>
<link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png">
<link rel="icon" type="image/svg+xml" sizes="any" href="/mahjong.svg">
<link rel="stylesheet" href="ddz.css?v=${version}">
</head>
<body>
<div id="app"></div>
<script>window.ASSETS=${JSON.stringify(assets)};window.BUILD="${version}";</script>
<script src="ddz.js?v=${version}"></script>
</body>
</html>
`);

// String.raw：正则里的 \d、\b 不能被模板字符串吃掉
const EARLY_WS = String.raw`<script>/* 邀请链接一落地就连 WebSocket，和 app.css、app.js 的下载并行；app.js 里的 Conn 接手这条连接（老大 12-13：朋友点开链接房主要马上看到）。
pid、默认名字的规则和 main.ts 的 rid()/ensureName()/detectLang() 一致 */
(function(){try{var q=new URLSearchParams(location.search),r=q.get('room')||'';if(!/^[1-9]\d{4}$/.test(r))return;var L=localStorage,p;
if(q.get('watch')==='1')p={room:r,watch:'1'};else{var id=L.getItem('mj-pid');if(!id){var a=new Uint8Array(24),c='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';crypto.getRandomValues(a);id='';for(var i=0;i<24;i++)id+=c[a[i]&63];L.setItem('mj-pid',id)}
var n=L.getItem('mj-name');if(!n){var sv=L.getItem('mj-lang'),ql=q.get('lang'),lg=sv==='zh'||sv==='en'?sv:ql==='zh'||ql==='en'?ql:/^zh\b/i.test(navigator.language||'')?'zh':'en';n=(lg==='zh'?'玩家':'Player ')+(100+Math.floor(Math.random()*900));L.setItem('mj-name',n)}p={room:r,pid:id,name:n}}
var u=(location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/ws?'+new URLSearchParams(p),s=new WebSocket(u),Q=[];s.onmessage=function(e){Q.push(e)};window.__ews={url:u,ws:s,q:Q,t:Date.now()}}catch(e){}})();</script>
`;

writeFileSync(out + 'index.html', `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#1E5E44">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="椒江麻将">
<title>台州椒江麻将</title>
<link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png">
<link rel="icon" type="image/svg+xml" sizes="any" href="/mahjong.svg">
${EARLY_WS}<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<link rel="preload" as="script" href="app.js?v=${version}">
<link rel="stylesheet" href="app.css?v=${version}">
</head>
<body>
<div id="app"></div>
<script>window.ASSETS=${JSON.stringify(assets)};window.BUILD="${version}";</script>
<script src="app.js?v=${version}"></script>
</body>
</html>
`);
// 主屏幕应用比这个构建号判断有没有新版本（/api/health 的 build）
writeFileSync(out + 'version.json', JSON.stringify({ build: version }));
// Worker 监听 src/。等 public/ 就绪再更新生成文件，避免检查读到拷贝中的素材。
execFileSync('node', [p('scripts/gen-prompts.mjs')], { stdio: 'inherit' });
console.log('built', version, 'assets:', assets.length);
