# 斗地主视觉素材 · 交接

给斗地主页面（`src/client/ddz/`）用。全部原创：牌面和图标是代码画的 SVG，插画、特效和首页卡是 AI 生成的（OpenAI 图像模型，经 Codex CLI 调用），提示词里没有点名任何现有游戏。字转成了路径，SVG 里不留文字；用的字是仓库里已有的 Barlow Condensed Bold（SIL OFL 1.1，见 `design/assets/fonts/LICENSES.md`）。

## 目录

| 路径 | 内容 |
|---|---|
| `cards/{点}{花}.svg` | 52 张：点 `3–9 T J Q K A 2`，花 `s h c d`；viewBox `0 0 250 350`（1:1.4） |
| `cards/bj.svg` `cards/sj.svg` | 大王、小王 |
| `cards/back.svg` | 牌背（翡翠绿，和麻将牌背一套） |
| `icons/landlord.svg` `icons/farmer.svg` | 名牌上的地主帽、农民斗笠，按 20–28px 画（viewBox 32） |
| `icons/landlord-lg.svg` `icons/farmer-lg.svg` | 64px 大版本，结算时用（viewBox 64） |
| `fx/bomb.webp` `fx/rocket.webp` `fx/plane.webp` `fx/spring.webp` | 炸弹、王炸、飞机、春天特效，透明底，图里没有字 |
| `home/mahjong.webp` `home/ddz.webp` | 首页选游戏卡，320×400（按 160×200 显示的 2 倍） |
| `art/*.webp` | 人头牌和王的插画成品，已经嵌进牌面 SVG；页面不用直接引用 |
| `gen/cards.py` `gen/art.py` | 重新生成用的脚本（见文末） |
| `mockup/cards.html` `mockup/table.html` `mockup/icons.html` `mockup/fx.html` | 样张：整副牌和各种尺寸的叠放效果、牌桌摆位、图标、特效动画参考实现 |

## 牌面怎么排

- 左边 52 单位宽（牌宽 21%）是角标条：点数在上，字高 91（牌高 26%），窄体，「10」也在条里；花色在下，宽 44。竖屏手牌只露这一条也认得出。
- 花色没有按牌高 21%（73 单位）画：条只有 52 宽，花色按原比例放不下 73 高，现在宽 44、高 40–48（约牌高 12–14%）。要更大只能把花色压扁，没这么做。
- 3–10 和 2：右下角一个大花色。A：中间一个更大的花色。J Q K：右边 178×326 的框里放插画，同一张画按花色上四种颜色（黑桃蓝、红桃红、梅花翠绿、方块赭红）。
- 大小王：角标条是竖排的 JOKER 加一颗星，大王红、小王墨色，15px 宽也分得出；插画大王彩色、小王单色。
- 颜色：底色象牙 `#FBF8F1`，红 `#C4262E`（对底 5.4:1），墨 `#1B2333`（14:1）。深色模式下牌面不变。
- 圆角 18（按牌宽的 7.2%），CSS 里 `border-radius` 按 `calc(var(--cw) * .072)` 给阴影用就能对齐。

## 地主 / 农民标识

- 地主是瓜皮帽（圆顶加红顶珠），农民是斗笠（宽三角）。两个外形差别大，20px 也分得开，不靠颜色。
- 都有深色描边，放在深色名牌和浅色底上都看得清（截图见 `mockup/icons.html`）。

## 特效

图里没有字，「炸弹」「王炸」「飞机」「春天」这些字由页面用 i18n 叠上。`mockup/fx.html` 是一份能直接抄的参考实现：

| 特效 | 文件 | 时长 | 动法 |
|---|---|---|---|
| 炸弹 | `fx/bomb.webp` | 0.9s | 从中心放大炸开再淡出 |
| 王炸 | `fx/rocket.webp` | 1.2s | 从下往上冲、在中间炸开 |
| 飞机 | `fx/plane.webp` | 1.0s | 从左往右横穿屏幕（机头朝右） |
| 春天 | `fx/spring.webp` | 1.5s | 花环放大浮现；中间是空的，字放中间 |

开了「减少动画」（`prefers-reduced-motion: reduce`）就只淡入淡出。炸弹和王炸是黑底发光图转的透明图，叠在牌桌上用普通混合就行。

## 牌桌摆位（样张）

`mockup/table.html`（横屏）和 `mockup/table.html?o=p`（竖屏）：自己在下，上家左、下家右；地主帽或斗笠挂在头像右上角；底牌在顶栏中间。尺寸按 `layout()` 的 `--cw/--ch/--step`。只示意，真实页面以代码为准。

## 重新生成

在仓库根目录：

```
python3 design/ddz/gen/art.py <原图目录>   # 原图 → art/ fx/ home/
python3 design/ddz/gen/cards.py            # 牌面 SVG（嵌入 art/ 里的插画）
```

依赖 Pillow、numpy、fontTools（含 brotli）。AI 原图不进仓库。
