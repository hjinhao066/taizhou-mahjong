// 构建：生成提示词 → 打包客户端 → 把 design/ 的样式、牌面和素材拷进 public/
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const root = new URL('..', import.meta.url).pathname;
const p = (x) => root + x;
const out = p('public/');

execFileSync('node', [p('scripts/gen-prompts.mjs')], { stdio: 'inherit' });
mkdirSync(out, { recursive: true });

// design/ 的文件只读，拷过来改路径
const css = existsSync(p('design/mockup/table.css'))
  ? readFileSync(p('design/mockup/table.css'), 'utf8').replaceAll('../assets/', 'assets/').replaceAll('../tiles/', 'tiles/')
  : '';
writeFileSync(out + 'app.css', css + '\n' + readFileSync(p('src/client/app.css'), 'utf8'));

if (existsSync(p('design/tiles'))) cpSync(p('design/tiles'), out + 'tiles', { recursive: true, filter: (f) => !f.endsWith('.html') });
if (existsSync(p('design/assets'))) cpSync(p('design/assets'), out + 'assets', { recursive: true, filter: (f) => !f.endsWith('.md') });
if (existsSync(p('static'))) cpSync(p('static'), out, { recursive: true });

const assets = existsSync(out + 'assets') ? readdirSync(out + 'assets').filter((f) => /\.(webp|png|svg|jpg)$/.test(f)) : [];
const version = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);

await build({
  entryPoints: [p('src/client/main.ts')], bundle: true, minify: true, format: 'iife', target: 'es2020',
  outfile: out + 'app.js', legalComments: 'none',
});

writeFileSync(out + 'index.html', `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#1E5E44">
<title>台州椒江麻将</title>
<link rel="icon" href="tiles/dr.svg">
<link rel="stylesheet" href="app.css?v=${version}">
</head>
<body>
<div id="app"></div>
<script>window.ASSETS=${JSON.stringify(assets)};</script>
<script src="app.js?v=${version}"></script>
</body>
</html>
`);
console.log('built', version, 'assets:', assets.length);
