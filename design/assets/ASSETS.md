# 台州椒江麻将 · 视觉素材

## 2026-12-13 对局桌景与牌材

用 image_gen 分别生成横幅，再以对应横幅为参考重绘竖版，最后用 cwebp 压缩。主景放在两翼，给牌河和风位盘留出深色区域。牌字、花色与英文角标沿用项目矢量牌。

| 文件 | 使用位置 |
|---|---|
| `table-{dragon,koi,moon,crane}.webp` | 横屏金龙出海、锦鲤游莲、水阁邀月、松鹤朱漆 |
| `table-*-tall.webp` | 同题竖版，跟随对局方向 |
| `table-*-thumb.webp`、`estuary-felt-thumb.webp` | 设置里的预览，翡翠从旧桌面缩小 |
| `enamel-dials.webp` | 风位盘四格，左上金龙、右上锦鲤、左下水阁、右下松鹤 |
| `enamel-faces.webp`、`enamel-backs.webp` | 两份图集均为四列两行。上排依次为象牙、玉髓贝母、青花瓷、青玉，下排为冰晶、琥珀、竹纹、赤玛瑙 |

图集格位对应 `src/client/finishes.css` 的 `--inlay`、`--col` 与 `--row`。改动素材名称时同步检查 `scripts/check-public.mjs`。

## 2026-12-12 首批素材

生成：AI 生图（OpenAI 图像模型，经 Codex CLI 的 image_gen 调用），每项 2 张候选挑 1，压缩用 cwebp。生成日期 2026-12-12。牌面（`../tiles/`）是从一张 AI 生成的青花麻将整副牌图逐张抠出、描成矢量的。

| 文件 | 尺寸 | 体积 | 用途 | 提示词要点 |
|---|---|---|---|---|
| avatar-1.webp | 256×256 | 10.0 KB (q82) | 玩家/AI 头像（裁圆）：戴毛线帽的渔民大叔 | 3D 风格化人物胸像、正面略侧、深石板蓝→墨绿渐变背景、人设见下表；统一风格词 premium stylized 3D game art / soft studio lighting + rim light / subtle bloom / city-fashion / NOT watercolor/painterly/photoreal / no text（选 a 稿） |
| avatar-2.webp | 256×256 | 11.4 KB (q82) | 玩家/AI 头像（裁圆）：卷发时髦阿姨（珍珠耳环） | 3D 风格化人物胸像、正面略侧、深石板蓝→墨绿渐变背景、人设见下表；统一风格词 premium stylized 3D game art / soft studio lighting + rim light / subtle bloom / city-fashion / NOT watercolor/painterly/photoreal / no text（选 a 稿） |
| avatar-3.webp | 256×256 | 8.5 KB (q82) | 玩家/AI 头像（裁圆）：戴老花镜端茶杯的爷爷 | 3D 风格化人物胸像、正面略侧、深石板蓝→墨绿渐变背景、人设见下表；统一风格词 premium stylized 3D game art / soft studio lighting + rim light / subtle bloom / city-fashion / NOT watercolor/painterly/photoreal / no text（选 a 稿） |
| avatar-4.webp | 256×256 | 10.8 KB (q82) | 玩家/AI 头像（裁圆）：高马尾挂耳机的年轻姑娘 | 3D 风格化人物胸像、正面略侧、深石板蓝→墨绿渐变背景、人设见下表；统一风格词 premium stylized 3D game art / soft studio lighting + rim light / subtle bloom / city-fashion / NOT watercolor/painterly/photoreal / no text（选 a 稿） |
| avatar-5.webp | 256×256 | 6.0 KB (q82) | 玩家/AI 头像（裁圆）：细框眼镜衬衫上班族小伙 | 3D 风格化人物胸像、正面略侧、深石板蓝→墨绿渐变背景、人设见下表；统一风格词 premium stylized 3D game art / soft studio lighting + rim light / subtle bloom / city-fashion / NOT watercolor/painterly/photoreal / no text（选 a 稿） |
| avatar-6.webp | 256×256 | 7.9 KB (q82) | 玩家/AI 头像（裁圆）：银发盘头改良旗袍奶奶 | 3D 风格化人物胸像、正面略侧、深石板蓝→墨绿渐变背景、人设见下表；统一风格词 premium stylized 3D game art / soft studio lighting + rim light / subtle bloom / city-fashion / NOT watercolor/painterly/photoreal / no text（选 a 稿） |
| avatar-7.webp | 256×256 | 8.0 KB (q82) | 玩家/AI 头像（裁圆）：反戴棒球帽的大学生 | 3D 风格化人物胸像、正面略侧、深石板蓝→墨绿渐变背景、人设见下表；统一风格词 premium stylized 3D game art / soft studio lighting + rim light / subtle bloom / city-fashion / NOT watercolor/painterly/photoreal / no text（选 b 稿） |
| avatar-8.webp | 256×256 | 11.3 KB (q82) | 玩家/AI 头像（裁圆）：系围裙的海鲜摊老板娘 | 3D 风格化人物胸像、正面略侧、深石板蓝→墨绿渐变背景、人设见下表；统一风格词 premium stylized 3D game art / soft studio lighting + rim light / subtle bloom / city-fashion / NOT watercolor/painterly/photoreal / no text（选 a 稿） |
| avatar-9.webp（12-13 加） | 256×256 | 9.1 KB (q82) | 玩家可选头像（裁圆）：茶馆说书老先生（长衫、折扇） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-10.webp（12-13 加） | 256×256 | 6.8 KB (q82) | 玩家可选头像（裁圆）：短发干练女老板（西装、珍珠项链） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-11.webp（12-13 加） | 256×256 | 11.0 KB (q82) | 玩家可选头像（裁圆）：码头渔夫小伙（橙色工作马甲、背草帽） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-12.webp（12-13 加） | 256×256 | 10.5 KB (q82) | 玩家可选头像（裁圆）：双麻花辫女大学生（圆框眼镜） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-13.webp（12-13 加） | 256×256 | 12.1 KB (q82) | 玩家可选头像（裁圆）：光头笑面大叔（花衬衫、金链） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-14.webp（12-13 加） | 256×256 | 13.3 KB (q82) | 玩家可选头像（裁圆）：广场舞阿姨（红外套、舞扇） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-15.webp（12-13 加） | 256×256 | 8.0 KB (q82) | 玩家可选头像（裁圆）：出租车司机（鸭舌帽） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-16.webp（12-13 加） | 256×256 | 8.3 KB (q82) | 玩家可选头像（裁圆）：温柔女老师（米色围巾） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-17.webp（12-13 加） | 256×256 | 8.2 KB (q82) | 玩家可选头像（裁圆）：程序员小伙（连帽衫、挂耳机） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-18.webp（12-13 加） | 256×256 | 7.7 KB (q82) | 玩家可选头像（裁圆）：丸子头奶茶店店员（薄荷绿围裙） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-19.webp（12-13 加） | 256×256 | 6.8 KB (q82) | 玩家可选头像（裁圆）：白眉中山装老爷爷 | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-20.webp（12-13 加） | 256×256 | 11.2 KB (q82) | 玩家可选头像（裁圆）：时髦卷发奶奶（墨镜推在头上） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-21.webp（12-13 加） | 256×256 | 7.5 KB (q82) | 玩家可选头像（裁圆）：健身教练（运动背心、搭毛巾） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-22.webp（12-13 加） | 256×256 | 8.5 KB (q82) | 玩家可选头像（裁圆）：汉服姑娘（浅粉汉服、发簪） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-23.webp（12-13 加） | 256×256 | 7.3 KB (q82) | 玩家可选头像（裁圆）：厨师（白色高帽） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-24.webp（12-13 加） | 256×256 | 12.3 KB (q82) | 玩家可选头像（裁圆）：户外运动女生（头带、冲锋衣） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-25.webp（12-13 加） | 256×256 | 10.4 KB (q82) | 玩家可选头像（裁圆）：文艺青年（贝雷帽、络腮胡） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-26.webp（12-13 加） | 256×256 | 12.3 KB (q82) | 玩家可选头像（裁圆）：采茶阿婆（花头巾、竹茶篓） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-27.webp（12-13 加） | 256×256 | 8.7 KB (q82) | 玩家可选头像（裁圆）：中年老板（西装、端茶杯） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| avatar-28.webp（12-13 加） | 256×256 | 8.7 KB (q82) | 玩家可选头像（裁圆）：朋克女生（不对称短发挑染、皮夹克） | 同 avatar-1～8：以 avatar-1、avatar-2 为风格参照图出图；单号男、双号女 |
| start-bg.webp（12-12 重做） | 1920×1080 | 155 KB (q80) | 开始页背景（横屏） | 暖金加翡翠、月洞窗格里挂灯笼、窗外湖上亭子和城市天际线、金边翡翠牌桌（桌面空）加奶油色扶手椅；樱花只在左上、左下角；左 40% 暗墙加云纹给字标留位；无字、无界面、无牌、无人。codex-cli 出图，原 1672×941，放大到 1920×1080。|
| ~~start-bg.webp 旧版~~ | 1920×1080 | 123.3 KB (q78) | 开始页背景（横屏） | 明亮暖光的高级都市麻将馆一角、亮绿呢布+金色细线+浅木桌边、牌背朝上、无人物无文字、左侧（竖版为中上部）留干净区放标题；同一套 3D 风格词 |
| start-bg-portrait.webp（12-12 重做） | 1080×1920 | 144 KB (q80) | 开始页背景（竖屏） | 同横图风格，上方 45% 暗而静，樱花在左上、右上角 |
| ~~start-bg-portrait.webp 旧版~~ | 1080×1920 | 136.9 KB (q78) | 开始页背景（竖屏） | 明亮暖光的高级都市麻将馆一角、亮绿呢布+金色细线+浅木桌边、牌背朝上、无人物无文字、左侧（竖版为中上部）留干净区放标题；同一套 3D 风格词 |
| logo-en.svg | 600×170 | 20 KB | 英文首页字标 | `tools/gen_logo_en.py` 用 Noto Serif Bold（SIL OFL 1.1）转成路径生成 |
| emote-like.webp | 192×192 | 8.1 KB (q85) | 互动表情（点头像扔过去）：like | 4×2 网格一张生成后切开：光滑软胶/陶瓷 3D 贴纸，朱砂红/墨绿/象牙/暖金，纯 #00ff00 绿底，脚本抠绿去溢色转 alpha |
| emote-egg.webp | 192×192 | 5.0 KB (q85) | 互动表情（点头像扔过去）：egg | 4×2 网格一张生成后切开：光滑软胶/陶瓷 3D 贴纸，朱砂红/墨绿/象牙/暖金，纯 #00ff00 绿底，脚本抠绿去溢色转 alpha |
| emote-splat.webp | 192×192 | 10.1 KB (q85) | 互动表情（点头像扔过去）：splat | 4×2 网格一张生成后切开：光滑软胶/陶瓷 3D 贴纸，朱砂红/墨绿/象牙/暖金，纯 #00ff00 绿底，脚本抠绿去溢色转 alpha |
| emote-flower.webp | 192×192 | 12.2 KB (q85) | 互动表情（点头像扔过去）：flower | 4×2 网格一张生成后切开：光滑软胶/陶瓷 3D 贴纸，朱砂红/墨绿/象牙/暖金，纯 #00ff00 绿底，脚本抠绿去溢色转 alpha |
| emote-facepalm.webp | 192×192 | 8.8 KB (q85) | 互动表情（点头像扔过去）：facepalm | 4×2 网格一张生成后切开：光滑软胶/陶瓷 3D 贴纸，朱砂红/墨绿/象牙/暖金，纯 #00ff00 绿底，脚本抠绿去溢色转 alpha |
| emote-laugh.webp | 192×192 | 6.6 KB (q85) | 互动表情（点头像扔过去）：laugh | 4×2 网格一张生成后切开：光滑软胶/陶瓷 3D 贴纸，朱砂红/墨绿/象牙/暖金，纯 #00ff00 绿底，脚本抠绿去溢色转 alpha |
| emote-tea.webp | 192×192 | 11.8 KB (q85) | 互动表情（点头像扔过去）：tea | 4×2 网格一张生成后切开：光滑软胶/陶瓷 3D 贴纸，朱砂红/墨绿/象牙/暖金，纯 #00ff00 绿底，脚本抠绿去溢色转 alpha |
| emote-firecracker.webp | 192×192 | 10.4 KB (q85) | 互动表情（点头像扔过去）：firecracker | 4×2 网格一张生成后切开：光滑软胶/陶瓷 3D 贴纸，朱砂红/墨绿/象牙/暖金，纯 #00ff00 绿底，脚本抠绿去溢色转 alpha |

## 作废 / 未做（如实记录）

- 第一轮水彩国风稿（felt、wood、start-bg 椒江夜景、8 个水彩头像、emblem）：按美术方向调整整体作废，未压缩进本目录。
- 第二轮暗色 3D 开始页、table-bg / table-bg-portrait：方向再调整（桌面改由矢量绘制）后取消，未生成或未导出。
- felt.webp、wood.webp、emblem.webp：不再需要（Logo 由人工矢量制作）。
- 风格参照只用文字风格关键词（12-13 加的 20 个头像另以本目录 avatar-1、avatar-2 作参照图），提示词里未点名任何现有游戏，人物与图形均为原创。
