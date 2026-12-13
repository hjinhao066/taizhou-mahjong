// 老大 12-12：主屏幕应用横着打开，iOS 在顶上让出 62pt（iOS 27.2 模拟器实测 inner 874×340、screen 402×874）
import { describe, expect, it } from 'vitest';
import { lostTop } from '../src/client/fit';

describe('lostTop 横屏顶上被让掉的高度', () => {
  it('主屏幕应用横着打开：874×340，屏幕短边 402 → 62', () => {
    expect(lostTop({ standalone: true, innerWidth: 874, innerHeight: 340, screenW: 402, screenH: 874 })).toBe(62);
  });
  it('转过一次以后 874×402 → 0', () => {
    expect(lostTop({ standalone: true, innerWidth: 874, innerHeight: 402, screenW: 402, screenH: 874 })).toBe(0);
  });
  it('Safari 里（不是主屏幕应用）地址栏占的高度不算', () => {
    expect(lostTop({ standalone: false, innerWidth: 874, innerHeight: 300, screenW: 402, screenH: 874 })).toBe(0);
    expect(lostTop({ innerWidth: 874, innerHeight: 300, screenW: 402, screenH: 874 })).toBe(0);
  });
  it('竖屏不提示（竖屏状态栏本来就在）', () => {
    expect(lostTop({ standalone: true, innerWidth: 402, innerHeight: 812, screenW: 402, screenH: 874 })).toBe(0);
  });
  it('iPad 横屏状态栏 24pt 本来就在，不算', () => {
    expect(lostTop({ standalone: true, innerWidth: 1366, innerHeight: 1000, screenW: 1024, screenH: 1366 })).toBe(0);
  });
  it('Pro Max：956×440 屏，横着打开 956×378 → 62', () => {
    expect(lostTop({ standalone: true, innerWidth: 956, innerHeight: 378, screenW: 440, screenH: 956 })).toBe(62);
  });
});

// 找虫 12-13 可疑 2：iPad 台前调度的小窗（宽大于高、比整屏小）不是「顶部被让出」，别提示转屏
describe('lostTop 不把 iPad 小窗当成横着打开', () => {
  it('iPad 11 寸整屏 834×1194，窗口 900×600', () => expect(lostTop({ standalone: true, innerWidth: 900, innerHeight: 600, screenW: 834, screenH: 1194 })).toBe(0));
  it('窗口占满屏宽但矮一截才算（iPhone 横着打开 874×340）', () => expect(lostTop({ standalone: true, innerWidth: 874, innerHeight: 340, screenW: 402, screenH: 874 })).toBe(62));
});
