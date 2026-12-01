---
title: 只剩构建产物的博客，怎么救回来
date: 2026-11-24 22:30:00
updated: 2026-11-24 22:30:00
categories:
  - 折腾
tags:
  - Hexo
  - 博客
description: 仓库里只有 public 产物、源码早已不见时，改 HTML 是治标，重建源站才是治本。
cover: /img/default_cover.jpg
---

克隆下自己的博客仓库，打开一看：`index.html`、`archives/`、`css/`、`js/`，还有一篇 `hello-world`。就这些。

源码去哪了？不知道。可能是某次换电脑，也可能只是从来没提交过。总之现在手上只有 Hexo 的**输出**，没有**输入**。

## 直接改产物不行

一开始想得很简单：既然只有 HTML，那就直接改 HTML。

打开 `index.html`——36 KB，一行。压缩过的。里面能找到 `<title>Hexo</title>`、`<meta name="author" content="John Doe">`，这些改掉倒是不难。

难的是往后：

- 加一篇新文章，得手写 `2026/11/24/slug/index.html`，把标题、日期、上下篇链接、sitemap、atom.xml、首页卡片、归档页挨个改一遍
- 改一次标题，要改 `index.html`、`archives/`、每篇文章页、`atom.xml`、`sitemap.xml`
- 主题升级？没有的事

这不是维护，这是给静态文件当人肉模板引擎。而且每改一次都在赌自己没漏掉某个文件。

## 产物里其实有线索

好在构建产物把配置泄露得相当彻底。`index.html` 里嵌着一大段 `GLOBAL_CONFIG`：

```js
const GLOBAL_CONFIG = {
  root: '/potato/',
  highlight: { plugin: 'highlight.js', ... },
  copy: { success: 'Copy successfully', ... },
  ...
}
```

再看 `<meta name="generator" content="Hexo 7.3.0">`，主题名在 CSS 类名和文件名里（`anzhiyu`），甚至能看出旧配置打开了哪些开关——导航、底部徽章、打赏全都是开了的状态。

这些信息够我反推出 `_config.yml` 和主题配置该长什么样，然后把站点重建出来。

## 重建，然后让产物可以被覆盖

重建之后有个布局问题：GitHub Pages 从仓库根目录发布，而 Hexo 的输出在 `public/`。

两种做法：

1. 把 `public/` 的内容构建到仓库根目录（源和产物混在一起）
2. 源码放子目录，构建完再同步到根目录

选了第二种。源码进 `blog-src/`，构建输出在 `blog-src/public/`，再用一个脚本同步到仓库根：

```bash
rsync -a --delete \
  --exclude .git --exclude blog-src \
  blog-src/public/ ./
```

`--delete` 有必要，否则删掉的文章会一直留在仓库里。`--exclude .git` 更是必须的——不然连版本库一起删了。（写这行的时候手心出汗。）

仓库设置一个字没改，Pages 继续服务根目录的 `index.html`，只是现在有了真正的源。

## 一点想法

博客这种东西，产物随时可以重新生成，源码丢了才是真丢。所以从今天起 `blog-src/` 跟产物一起提交，`node_modules/` 和 `public/` 进 `.gitignore`。换台电脑 `npm install && npm run build` 就能起来。

顺便把 `404.html` 也补上了——之前那个是 0 字节的空文件，访问不存在的页面返回 404 但什么都没有，白屏。
