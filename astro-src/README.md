# 破忒头的博客 — Astro 源码

站点主题来自 [Astro Air](https://github.com/sun0225SUN/astro-air)，以 GPL-3.0 发布，许可证全文见 `LICENSE`。页脚保留主题署名与仓库链接。

## 相对上游的修改

- `site.json`：站点 URL 与子路径（`/potato`）的唯一来源，`astro.config.ts`、`src/config.ts` 与发布脚本共用。
- `src/config.ts`：站名、作者、简介改为简体/繁體双语取值；语言只保留 `zh` 与 `zh-tw`。
- `src/lib/content.ts`：`contentPath()` 先剥掉子路径前缀；新增 `mappedTermPath()`，让分类/标签页在简繁切换时按文章集合映射到对应语言的 slug。
- `src/middleware.ts`、`src/components/site/LocaleDetect.astro`：默认语言重写与语言检测适配子路径。
- `src/layouts/Layout.astro`、`SiteHeader.astro`、`SiteFooter.astro`、`BlogPost.astro`、`src/pages/[lang]/index.astro`、`rss.xml.ts`：站名/作者双语取值、`BASE_URL` 前缀、RSS 只收简体文章、页脚署名改为本站作者。
- 字体与噪点图移到 `src/assets/`，由 Vite 产出带子路径的地址；`bg-[url('/noise.png')]` 换成本地 `.site-noise` 类。
- 新增 `src/pages/atom.xml.ts`、`tools/` 下的迁移/繁转/旧链接/发布脚本。

## 内容

`src/content/blog/zh` 与 `src/content/pages/zh` 是唯一真源。`zh-tw/` 由 `tools/translate-zh-tw.mjs` 在构建前生成，已加入 `.gitignore`。
