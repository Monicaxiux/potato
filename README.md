# 破忒头的博客

https://monicaxiux.github.io/potato/

源码位置：`astro-src/`。根目录里的 HTML/CSS/字体是构建产物，GitHub Pages 从这里发布，不要手改。

## 结构

```
.              构建产物（发布目标）
astro-src/     Astro 源码
  src/content/blog/zh     文章（简体，唯一真源）
  src/content/pages/zh    关于等独立页面
  src/content/blog/zh-tw  构建前由 OpenCC 生成，不提交
  tools/                  转换、旧链接、发布脚本
docs/          设计与实施文档
```

主题是 [Astro Air](https://github.com/sun0225SUN/astro-air)（GPL-3.0），许可证见 `astro-src/LICENSE`。页脚保留主题署名与外链。

## 写作

```bash
cd astro-src
bun install          # 首次
bun run dev          # 本地预览 http://localhost:4321/potato/
```

在 `astro-src/src/content/blog/zh/` 新建 Markdown 文件，文件名就是文章 slug：

```markdown
---
title: "标题"
description: "列表页和 RSS 里显示的摘要"
pubDate: 2026-12-03
category: "折腾"
tags: ["Astro"]
---
```

繁體版本不用手写：`bun run dev` 与 `bun run build` 都会先把简体内容用 OpenCC 机械转换成繁體，写入 `src/content/blog/zh-tw/`（已忽略，不提交）。代码块与行内代码保持原样。

## 发布

```bash
cd astro-src
bun run ship -- "post: 提交说明"
```

依次执行：生成繁體 → 构建 → 生成旧链接跳转、atom、sitemap → 把 `dist/` 镜像到仓库根目录 → 提交 → 推送 main。

只构建不推送：

```bash
bun run build
```

## 部署细节

- 站点挂在 `/potato/` 子路径：`astro.config.ts` 里 `base: '/potato'`，主题中按根目录部署写死的路径已改为 base 感知（`src/lib/content.ts`、`src/middleware.ts`、`src/components/site/LocaleDetect.astro`、字体与噪点资源）。
- 根目录需要 `.nojekyll`，否则 GitHub Pages 会忽略 `_astro/`。
- 旧 Hexo 地址（`/yyyy/mm/dd/slug/`、`/archives/`、`/categories/`、`/tags/`、`/page/2/`）在 `bun run build` 后由 `tools/legacy-urls.mjs` 生成跳转页。
- `/atom.xml` 是 `src/pages/atom.xml.ts` 生成的 Atom feed；`/rss.xml` 由主题路由生成，只含简体文章。
- 字体：Excalifont（拉丁）与小赖体（中文），放在 `src/assets/fonts`，由 Vite 输出。
