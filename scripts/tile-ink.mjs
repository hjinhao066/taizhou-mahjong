// 复用项目现有的矢量牌字（含英文角标），剥离象牙底板。新材质共用一份字形缓存。
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

export function buildTileInk(source, target) {
  for (const lang of ['', 'en/']) {
    const files = readdirSync(source + lang).filter(f => /^(?:[mps][1-9]|w[eswn]|d[rgw])\.svg$/.test(f));
    if (files.length !== 34) throw new Error(`Incomplete tiles in ${source + lang}`);
    mkdirSync(target + lang, { recursive: true });
    for (const file of files) {
      const svg = readFileSync(source + lang + file, 'utf8');
      const face = svg.indexOf('<g transform=', svg.indexOf('</defs>'));
      const header = svg.indexOf('<defs>');
      if (header < 0 || face < header || /url\(#/.test(svg.slice(face))) throw new Error('Check tile artwork ' + file);
      writeFileSync(target + lang + file, svg.slice(0, header) + svg.slice(face));
    }
  }
  // 透明占位保留旋转牌和暗牌的几何尺寸，图案与断网底色由 CSS 统一提供。
  writeFileSync(target + 'back.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 80"/>');
}
