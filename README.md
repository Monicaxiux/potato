# 破忒头的博客

https://monicaxiux.github.io/potato/

源码位置：`astro-src/`。根目录的 HTML/CSS/字体由构建脚本生成。线上 GitHub Pages 由 GitHub Actions 部署 `astro-src/dist/`。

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

线上入口和部署维护见 [发文工作台接手说明](docs/post-studio.md)。

### 本地发文工作台

在这台 Mac 上打开 [发文工作台](http://127.0.0.1:4783/)，填写标题和正文，可用工具栏排版、切换预览，再点击发布。草稿保存在当前浏览器里，建议用同一浏览器和地址继续写。

工作台在当前用户登录 macOS 后自动启动。需要重新安装自启动服务时，在仓库根目录运行 `bun astro-src/tools/studio/install-macos.mjs`。服务日志在 `~/Library/Logs/local.potetou.blog-studio.log`。

发布按钮会从 GitHub 最新的 `main` 创建独立工作目录，生成简繁文章页并推送到 `origin/main`。当前仓库里未提交的改动会留在本机。推送成功后，GitHub Pages 还需要一点时间更新线上页面。

点击工作台的「管理文章」，可以从已发布列表中选中一篇文章，确认删除并推送。GitHub Pages 构建完成后，简繁页面和订阅源会同步更新。

### 命令行写作

```bash
cd astro-src
bun install          # 首次
bun run dev          # 本地预览 http://localhost:4321/potato/
```

一行生成带 frontmatter 的文件，文件名就是文章 slug（第二个参数可省略，中文标题直接当 slug）：

```bash
bun run new -- "标题" [slug]
```

也可以手建 `astro-src/src/content/blog/zh/<slug>.md`：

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
