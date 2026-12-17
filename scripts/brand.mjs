// 椒江月潮。首页与浏览器用圆章，手机主屏铺满底色，由系统裁切外形。
// 更新 PNG 时在项目根目录运行 node scripts/brand.mjs（需 rsvg-convert）。
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function brand(app = false) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs>
    <linearGradient id="sky" x1="0" x2=".55" y2="1">
      <stop stop-color="#087963"/><stop offset="1" stop-color="#00372f"/>
    </linearGradient>
    <linearGradient id="moon" x2=".28" y2="1">
      <stop stop-color="#fff4b4"/><stop offset="1" stop-color="#ffad32"/>
    </linearGradient>
    <linearGradient id="sea" x2=".8" y2=".6">
      <stop stop-color="#00b996"/><stop offset="1" stop-color="#72f4ce"/>
    </linearGradient>
    <clipPath id="edge">${app ? '<path d="M0 0H100V100H0Z"/>' : '<circle cx="50" cy="50" r="50"/>'}</clipPath>
  </defs>
  <g clip-path="url(#edge)">
    <path fill="url(#sky)" d="M0 0H100V100H0Z"/>
    <circle cx="65" cy="33" r="18" fill="url(#moon)"/>
    <path fill="#fff8dc" d="M-4 57C19 58 21 21 47 23C30 33 34 55 55 58C77 61 92 45 105 29C94 60 71 75 49 72C33 70 26 60 26 52C19 62 9 66-4 67Z"/>
    <path fill="url(#sea)" d="M-5 76Q12 76 23 65C42 85 70 85 99 61C74 98 44 101 19 81Q4 85-5 83Z"/>
  </g>
</svg>`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [name, px] of [['apple-touch-icon',180],['icon-192',192],['icon-512',512],['icon-maskable-512',512]]) {
    const png = execFileSync('rsvg-convert', ['-w',String(px),'-h',String(px)], { input: brand(true) });
    writeFileSync(new URL('../static/icons/' + name + '.png', import.meta.url), png);
  }
}
