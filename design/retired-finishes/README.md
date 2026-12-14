# 下架的牌材素材（12-14）

老大 12-14 下架了碳纤维（amber）和榫接竹（bamboo）两款牌材，牌背全部改成纯色（CSS 画，不用图）。
这些图不再发布：`scripts/build.mjs` 只拷 `design/assets/`，并删掉 `public/assets/` 里与本目录同名的旧文件。

回滚：把要用的文件 `git mv` 回 `design/assets/`，再把 `src/client/looks.ts`、`src/client/finishes.css`、
`src/client/i18n.ts` 和 `scripts/check-public.mjs` 改回 tile-finishes 分支之前的版本。
