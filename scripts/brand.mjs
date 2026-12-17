// 牌面取自游戏内的红中。标签页去掉底板，主屏图标留出圆角裁剪区。
// 更新 PNG 时在项目根目录运行 node scripts/brand.mjs（需 rsvg-convert）。
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function brand(size = 0.965) {
  const art = readFileSync(new URL('../design/tiles/dr.svg', import.meta.url), 'utf8');
  const glyph = art.match(/<g transform="translate[^]*<\/g>/)?.[0];
  if (!glyph) throw new Error('找不到红中牌面的字形');
  const app = size < 0.965;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs>
    <linearGradient id="jade" x2="1" y2=".3">
      <stop stop-color="#00543c"/><stop offset=".18" stop-color="#09b784"/>
      <stop offset=".73" stop-color="#008965"/><stop offset="1" stop-color="#004f3d"/>
    </linearGradient>
    <linearGradient id="face" x2=".4" y2="1">
      <stop stop-color="#fff"/><stop offset=".65" stop-color="#fff9e9"/><stop offset="1" stop-color="#f4dfb3"/>
    </linearGradient>
    <linearGradient id="red" x2=".25" y2="1">
      <stop stop-color="#f3371f"/><stop offset="1" stop-color="#ab0b04"/>
    </linearGradient>
    <radialGradient id="felt" cx=".36" cy=".2" r=".95">
      <stop stop-color="#158462"/><stop offset="1" stop-color="#003c2c"/>
    </radialGradient>
  </defs>
  ${app ? '<path fill="url(#felt)" d="M0 0H100V100H0Z"/>' : ''}
  <g transform="translate(50 50) scale(${size}) rotate(-8) translate(-50 -50)">
    ${app ? '<rect x="14" y="12" width="75" height="87" rx="14" fill="#002b20" opacity=".65"/>' : ''}
    <rect x="13" y="12" width="74" height="84" rx="13" fill="url(#jade)" stroke="#003e2f" stroke-width="1.6"/>
    <rect x="13" y="7" width="74" height="80" rx="12" fill="#cf9c52"/>
    <rect x="13" y="4" width="74" height="79" rx="12" fill="url(#face)" stroke="#bd8a43" stroke-width="1.3"/>
    <rect x="15.5" y="6.5" width="69" height="74" rx="10" fill="none" stroke="#fff" stroke-width="2"/>
    <g transform="translate(7.4 -1.6) scale(1.42 1.13)">
      ${glyph.replace('#A9271F','url(#red)')}
    </g>
  </g>
</svg>`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [name, px, scale] of [['apple-touch-icon',180,.88],['icon-192',192,.88],['icon-512',512,.88],['icon-maskable-512',512,.69]]) {
    const png = execFileSync('rsvg-convert', ['-w',String(px),'-h',String(px)], { input: brand(scale) });
    writeFileSync(new URL('../static/icons/' + name + '.png', import.meta.url), png);
  }
}
