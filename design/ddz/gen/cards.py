#!/usr/bin/env python3
"""斗地主 54 张牌面 + 牌背：生成 design/ddz/cards/*.svg

用法（在仓库根目录）：python3 design/ddz/gen/cards.py
依赖：fontTools（含 brotli，读 woff2）。字取自 design/assets/fonts/num-700.woff2（Barlow Condensed Bold 子集，SIL OFL 1.1），转成路径，SVG 里不留文字。
人头牌和王的插画读 design/ddz/art/*.webp（AI 生成后处理好的成品，见 HANDOFF.md），没有就画占位框。
"""
import base64, os, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
OUT = os.path.join(ROOT, 'design', 'ddz', 'cards')
ART = os.path.join(ROOT, 'design', 'ddz', 'art')
FONT = TTFont(os.path.join(ROOT, 'design', 'assets', 'fonts', 'num-700.woff2'))
GS = FONT.getGlyphSet(); CMAP = FONT.getBestCmap()

W, H = 250, 350
PAPER, EDGE = '#FBF8F1', '#D6CEBE'
RED, INK = '#C4262E', '#1B2333'          # 对象牙底：红 5.4:1，墨 14:1
SUITS = {'s': INK, 'h': RED, 'c': INK, 'd': RED}
STRIP = 52                                 # 左边 21% 宽：竖屏手牌只露这一条
RANK_H = 91                                # 点数字高 = 牌高 26%
RANKS = ['3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A', '2']

# 花色：100×100 方框里的路径
SUIT_PATH = {
    'h': 'M50 94C22 72 3 52 3 31C3 14 15 3 29 3C39 3 46 9 50 18C54 9 61 3 71 3C85 3 97 14 97 31C97 52 78 72 50 94Z',
    'd': 'M50 1C61 20 74 36 90 50C74 64 61 80 50 99C39 80 26 64 10 50C26 36 39 20 50 1Z',
    's': 'M50 2C63 22 96 38 96 62C96 77 85 85 73 85C64 85 57 81 53 74C54 84 59 92 68 98H32C41 92 46 84 47 74C43 81 36 85 27 85C15 85 4 77 4 62C4 38 37 22 50 2Z',
    'c': 'M50 4A21 21 0 0 1 68.5 35A21 21 0 1 1 55 73C56 83 60 91 68 98H32C40 91 44 83 45 73A21 21 0 1 1 31.5 35A21 21 0 0 1 50 4Z',
}
# 每种花色的实际墨迹框（x0,y0,x1,y1），用来居中、按宽度缩放
SUIT_BOX = {'h': (3, 3, 97, 94), 'd': (10, 1, 90, 99), 's': (4, 2, 96, 98), 'c': (8, 4, 92, 98)}


def suit(s, cx, top, width, color, extra=''):
    x0, y0, x1, y1 = SUIT_BOX[s]
    k = width / (x1 - x0)
    tx, ty = cx - (x0 + (x1 - x0) / 2) * k, top - y0 * k
    return f'<path d="{SUIT_PATH[s]}" fill="{color}" transform="translate({tx:.2f} {ty:.2f}) scale({k:.4f})"{extra}/>', (y1 - y0) * k


def glyphs(text, cap, max_w, x, top, color, track=-0.04):
    """一串字转路径：字高 cap，总宽超过 max_w 就横向压窄；左对齐 x、顶对齐 top。"""
    upm = FONT['head'].unitsPerEm
    capH = FONT['OS/2'].sCapHeight or 700
    k = cap / capH
    names = [FONT.getBestCmap()[ord(c)] for c in text]
    adv = [GS[n].width for n in names]
    # 墨迹宽：首字左边距到末字右边距
    bp0 = BoundsPen(GS); GS[names[0]].draw(bp0)
    bp1 = BoundsPen(GS); GS[names[-1]].draw(bp1)
    pen_x = 0; pos = []
    for i, n in enumerate(names):
        pos.append(pen_x); pen_x += adv[i] + track * upm
    ink_l = bp0.bounds[0]; ink_r = pos[-1] + bp1.bounds[2]
    ink_w = (ink_r - ink_l) * k
    sx = min(1.0, max_w / ink_w)
    out = []
    for i, n in enumerate(names):
        sp = SVGPathPen(GS)
        GS[n].draw(sp)
        d = sp.getCommands()
        tx = x + (pos[i] - ink_l) * k * sx
        out.append(f'<path d="{d}" transform="translate({tx:.2f} {top + cap:.2f}) scale({k * sx:.5f} {-k:.5f})"/>')
    return f'<g fill="{color}">' + ''.join(out) + '</g>', ink_w * sx


def frame(inner, label):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="img" aria-label="{label}">'
            f'<rect x="1.5" y="1.5" width="{W - 3}" height="{H - 3}" rx="18" fill="{PAPER}" stroke="{EDGE}" stroke-width="3"/>'
            + inner + '</svg>\n')


def art_img(name, color):
    p = os.path.join(ART, name + '.webp')
    x, y, w, h = 60, 12, 178, 326
    clip = f'<clipPath id="a"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12"/></clipPath>'
    line = f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="none" stroke="{color}" stroke-opacity=".35" stroke-width="2"/>'
    if not os.path.exists(p):
        return f'<defs>{clip}</defs><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="{color}" fill-opacity=".08"/>' + line
    b64 = base64.b64encode(open(p, 'rb').read()).decode()
    return (f'<defs>{clip}</defs><image href="data:image/webp;base64,{b64}" x="{x}" y="{y}" width="{w}" height="{h}" '
            f'preserveAspectRatio="xMidYMid slice" clip-path="url(#a)"/>' + line)


SUIT_NAME = {'s': '黑桃', 'h': '红桃', 'c': '梅花', 'd': '方块'}
ART_TINT = {'s': 's', 'h': 'h', 'c': 'c', 'd': 'd'}


def card(r, s):
    color = SUITS[s]
    label = '10' if r == 'T' else r
    idx, _ = glyphs(label, RANK_H, STRIP - 8, 6, 14, color, track=-0.01 if r == 'T' else -0.04)
    small, sh = suit(s, STRIP / 2 + 3, 14 + RANK_H + 12, 44, color)
    body = ''
    if r in 'JQK':
        body = art_img(f'{r.lower()}-{s}', color)
    elif r == 'A':
        big, bh = suit(s, 150, 0, 150, color)
        body = big.replace('translate(', f'translate(0 {(H - bh) / 2 + 8:.1f}) translate(', 1)
    else:
        big, bh = suit(s, 180, 0, 104, color)
        body = big.replace('translate(', f'translate(0 {H - 20 - bh:.1f}) translate(', 1)
    return frame(body + idx + small, f'{SUIT_NAME[s]} {label}')


def joker(big):
    color = RED if big else INK
    out = []
    y = 16
    for ch in 'JOKER':
        g, _ = glyphs(ch, 46, 40, 7, y, color)
        out.append(g); y += 46 + 10
    # 五角星收尾（不用花色，免得看成方块）
    cx, cy, ro, ri = STRIP / 2 + 3, y + 16, 15, 6.2
    import math
    pts = ' '.join(f'{cx + (ro if i % 2 == 0 else ri) * math.sin(i * math.pi / 5):.1f},{cy - (ro if i % 2 == 0 else ri) * math.cos(i * math.pi / 5):.1f}' for i in range(10))
    star = f'<polygon points="{pts}" fill="{color}"/>'
    body = art_img('joker-big' if big else 'joker-small', color)
    return frame(body + ''.join(out) + star, '大王' if big else '小王')


def back():
    jade0, jade1, line = '#2E8A63', '#1A5E43', '#E9D9A6'
    lattice = ('<pattern id="q" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
               '<path d="M0 11h22M11 0v22" stroke="#fff" stroke-opacity=".09" stroke-width="2"/></pattern>')
    coin = (f'<g transform="translate(125 175)"><circle r="46" fill="none" stroke="{line}" stroke-opacity=".8" stroke-width="5"/>'
            f'<circle r="34" fill="{jade1}" stroke="{line}" stroke-opacity=".55" stroke-width="2"/>'
            f'<rect x="-13" y="-13" width="26" height="26" fill="none" stroke="{line}" stroke-opacity=".8" stroke-width="5"/>'
            + ''.join(f'<circle cx="{dx}" cy="{dy}" r="4" fill="{line}" fill-opacity=".7"/>' for dx, dy in ((0, -24), (24, 0), (0, 24), (-24, 0)))
            + '</g>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="img" aria-label="牌背">'
            f'<defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{jade0}"/><stop offset="1" stop-color="{jade1}"/></linearGradient>{lattice}</defs>'
            f'<rect x="1.5" y="1.5" width="{W - 3}" height="{H - 3}" rx="18" fill="url(#b)" stroke="#124430" stroke-width="3"/>'
            f'<rect x="1.5" y="1.5" width="{W - 3}" height="{H - 3}" rx="18" fill="url(#q)"/>'
            f'<rect x="14" y="14" width="{W - 28}" height="{H - 28}" rx="10" fill="none" stroke="{line}" stroke-opacity=".55" stroke-width="3"/>'
            f'<rect x="22" y="22" width="{W - 44}" height="{H - 44}" rx="6" fill="none" stroke="{line}" stroke-opacity=".3" stroke-width="1.5"/>'
            + coin + '</svg>\n')


def main():
    os.makedirs(OUT, exist_ok=True)
    n = 0
    for s in 'shcd':
        for r in RANKS:
            open(os.path.join(OUT, f'{r}{s}.svg'), 'w').write(card(r, s)); n += 1
    open(os.path.join(OUT, 'bj.svg'), 'w').write(joker(True))
    open(os.path.join(OUT, 'sj.svg'), 'w').write(joker(False))
    open(os.path.join(OUT, 'back.svg'), 'w').write(back())
    print(n + 2, 'cards + back ->', os.path.relpath(OUT, ROOT))


if __name__ == '__main__':
    main()
