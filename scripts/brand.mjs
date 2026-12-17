// 二条、一筒、三筒。小标签页用满画布，主屏图标为系统裁切留边。
// 更新 PNG 时在项目根目录运行 node scripts/brand.mjs（需 rsvg-convert）。
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function tile(x, y, angle, face, w = 32, h = 51) {
  const rect = `x="${-w / 2}" width="${w}" height="${h}" rx="5"`;
  return `<g transform="translate(${x} ${y}) rotate(${angle})">
    <rect ${rect} y="6" fill="#00916a" stroke="#003e32" stroke-width="2.5"/>
    <rect ${rect} y="2.8" fill="#d4a15a"/>
    <rect ${rect} fill="url(#ivory)" stroke="#593917" stroke-width="1.35"/>
    ${face}
  </g>`;
}

export function brand(app = false, maskable = false) {
  const bamboo = [12, 30].map(y => `<path transform="translate(-3 ${y})" fill="#00724b"
    d="M-5 -4Q0 -1 5 -4L4 0L2.6 1V9L5 10V14Q0 12 -5 14V10L-2.6 9V1L-5 0Z"/>`).join('');
  const three = ['#05664f','#e2371b','#1b4280'].map((color,i) =>
    `<circle cx="${i * 3}" cy="${12 + 13.5 * i}" r="5.3" fill="${color}"/>`).join('');
  const one = `<circle cy="28" r="14.6" fill="#133e65"/><circle cy="28" r="11.8" fill="#fff5ce"/>
    <circle cy="28" r="9.6" fill="#d52f12"/><circle cy="28" r="4.2" fill="#ffcd55"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <defs><linearGradient id="ivory" x2=".3" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#ffe9bb"/></linearGradient>
      <linearGradient id="jade" x2=".3" y2="1"><stop stop-color="#08795c"/><stop offset="1" stop-color="#003931"/></linearGradient></defs>
    ${app ? '<path fill="url(#jade)" d="M0 0H100V100H0Z"/>' : ''}
    <g transform="translate(50 50) scale(${maskable ? .75 : app ? .89 : 1}) translate(-50 -50)">
      ${tile(17,24,-10,bamboo)}
      ${tile(83,24,10,three)}
      ${tile(50,15,0,one,35,56)}
    </g>
  </svg>`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [name, px] of [['apple-touch-icon',180],['icon-192',192],['icon-512',512],['icon-maskable-512',512]]) {
    const png = execFileSync('rsvg-convert', ['-w',String(px),'-h',String(px)], { input: brand(true, name.includes('maskable')) });
    writeFileSync(new URL('../static/icons/' + name + '.png', import.meta.url), png);
  }
}
