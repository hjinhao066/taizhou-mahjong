#!/usr/bin/env python3
"""把 AI 出的原图处理成 design/ddz 里的成品（插画、特效、首页卡）。

用法（在仓库根目录）：python3 design/ddz/gen/art.py <原图目录>
原图目录里要有：k.png q.png j.png joker.png fx-bomb.png fx-rocket.png fx-plane.png fx-spring.png card-mahjong.png card-ddz.png
依赖：Pillow、numpy。处理完再跑 cards.py 把插画嵌进牌面。
"""
import os, sys
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
D = os.path.join(ROOT, 'design', 'ddz')
PAPER = np.array([0xFB, 0xF8, 0xF1], float)
TINT = {'s': '#1E4C9A', 'h': '#B8282F', 'c': '#1D6A50', 'd': '#B04A28'}   # 人头牌按花色上色：蓝、红、翠、赭
INK = '#2A3550'
ART_W, ART_H = 223, 408        # 牌面插画框 178×326 的 1.25 倍（横屏手牌显示约 50×90，3 倍屏也够）


def hexrgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)


def crop_to(im, ratio):
    w, h = im.size
    if w / h > ratio:
        nw = round(h * ratio); x = (w - nw) // 2; return im.crop((x, 0, x + nw, h))
    nh = round(w / ratio); y = max(0, (h - nh) // 3)   # 竖向偏上裁，头不丢
    return im.crop((0, y, w, y + nh))


def ink_only(im, ink):
    """单色插画：按深浅映射到「纸色 → 墨色」，白底变成牌面的象牙色。"""
    L = np.asarray(im.convert('L'), float)
    wp, bp = np.percentile(L, 96), np.percentile(L, 0.5)
    d = np.clip((wp - L) / max(1, wp - bp), 0, 1)[..., None]
    out = PAPER * (1 - d) + hexrgb(ink) * d
    return Image.fromarray(out.astype(np.uint8))


def white_to_paper(im):
    a = np.asarray(im.convert('RGB'), float)
    m = (a.min(axis=2, keepdims=True) / 255.0) ** 6            # 越接近纯白越换成纸色
    out = a * (1 - m) + PAPER * m
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def save_webp(im, path, q=80, max_kb=None):
    """存 WebP；超过 max_kb 先降质量到 60，还超就每次缩小 10%。"""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    while True:
        im.save(path, 'WEBP', quality=q, method=6, alpha_quality=70)
        if not max_kb or os.path.getsize(path) <= max_kb * 1024:
            break
        if q > 60: q -= 10
        else: im = im.resize((round(im.width * .9), round(im.height * .9)), Image.LANCZOS)
    return os.path.getsize(path) // 1024


def glow_alpha(im):
    """黑底发光特效：亮度当透明度，颜色反乘回去（加色叠在牌桌上不发灰）。"""
    a = np.asarray(im.convert('RGB'), float) / 255.0
    al = np.clip((a.max(axis=2) - 0.06) / 0.94, 0, 1)
    rgb = np.where(al[..., None] > 0, np.clip(a / np.maximum(al[..., None], 1e-3), 0, 1), 0)
    return Image.fromarray(np.dstack([rgb * 255, al * 255]).astype(np.uint8), 'RGBA')


def key_green(im):
    """绿幕抠图：按「绿比红蓝高多少」算透明度，再去掉边上的绿色溢光。"""
    a = np.asarray(im.convert('RGB'), float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    spill = g - np.maximum(r, b)
    al = 1 - np.clip((spill - 25) / 70, 0, 1)
    g2 = np.minimum(g, np.maximum(r, b) + 10)
    rgb = np.dstack([r, np.where(spill > 0, g2, g), b])
    return Image.fromarray(np.dstack([rgb, al * 255]).astype(np.uint8), 'RGBA')


def trim(im, pad=8):
    bb = im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()
    if not bb: return im
    x0, y0, x1, y1 = bb
    return im.crop((max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)))


def main(raw):
    R = lambda n: Image.open(os.path.join(raw, n + '.png'))
    rep = []
    for r in 'kqj':
        base = crop_to(R(r), ART_W / ART_H).resize((ART_W, ART_H), Image.LANCZOS)
        for s, ink in TINT.items():
            rep.append((f'art/{r}-{s}.webp', save_webp(ink_only(base, ink), f'{D}/art/{r}-{s}.webp', 62, max_kb=22)))
    jb = crop_to(R('joker'), ART_W / ART_H).resize((ART_W, ART_H), Image.LANCZOS)
    rep.append(('art/joker-big.webp', save_webp(white_to_paper(jb), f'{D}/art/joker-big.webp', 70, max_kb=26)))
    rep.append(('art/joker-small.webp', save_webp(ink_only(jb, INK), f'{D}/art/joker-small.webp', 62, max_kb=22)))
    for n, fn, size in (('bomb', glow_alpha, 720), ('rocket', glow_alpha, 900), ('plane', key_green, 720), ('spring', key_green, 1100)):
        im = trim(fn(R('fx-' + n)))
        im.thumbnail((size, size), Image.LANCZOS)
        rep.append((f'fx/{n}.webp', save_webp(im, f'{D}/fx/{n}.webp', 80, max_kb=140)))
    for n in ('mahjong', 'ddz'):
        im = crop_to(R('card-' + n).convert('RGB'), 4 / 5).resize((320, 400), Image.LANCZOS)
        rep.append((f'home/{n}.webp', save_webp(im, f'{D}/home/{n}.webp', 80)))
    for p, kb in rep:
        print(f'{p}\t{kb} KB')


if __name__ == '__main__':
    main(sys.argv[1])
