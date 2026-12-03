# Astro Air 迁移实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 Hexo + anzhiyu 博客替换为 Astro Air 主题站，简繁双语，部署在 GitHub Pages 的 `/potato/` 子路径。

**Architecture:** `astro-src/` 内是 Astro 项目，主题源码来自 sun0225SUN/astro-air（GPL-3.0），只改配置、路径与内容；构建产物镜像到仓库根目录发布。内容单一真源为简体 Markdown，繁體由 OpenCC 在构建前生成。

**Tech Stack:** Astro 7、Tailwind CSS 4、Bun 1.4、opencc-js、GitHub Pages（分支根目录）。

**Spec:** `docs/superpowers/specs/2026-12-03-astro-air-migration-design.md`

## Global Constraints

- 部署地址固定为 `https://monicaxiux.github.io/potato/`；内部链接一律以 `/potato/` 开头。
- 简体是默认语言且无前缀；繁體在 `/zh-tw/`。
- 文章正文与页面不得手工维护两份，繁體只能由 OpenCC 生成。
- 字体与噪点图不得更换，保证与参考站视觉一致。
- 主题来源与 GPL-3.0 许可必须保留在页脚与仓库中。

## Review Focus

- 子路径：`/potato/` 下字体、噪点、favicon、RSS、语言切换都必须可用。
- 旧链接：14 篇文章与归档/分类/标签旧地址不得 404。
- 简繁切换：在任意页面切换后应停在对应页面；繁体页的站名与署名也应为繁体。
- 空/边界：文章没有分类或标签时列表页不崩；分页只有 2 页时页码正确。
- 构建：Bun 下 `prebuild` 生成的繁體目录必须被 Astro 内容集合读到（构建顺序）。

---

### Task 1: 搭建 astro-src 并跑通子路径构建

**Files:**
- Create: `astro-src/`（从 `/tmp/astro-air` 复制 `src/`、`public/`、`messages/`、`astro.config.mjs`、`tsconfig.json`、`package.json`、`bunfig.toml`、`.gitignore`）
- Modify: `astro-src/src/config.ts`、`astro-src/src/lib/content.ts`、`astro-src/src/components/site/LocaleDetect.astro`、`astro-src/src/layouts/Layout.astro`、`astro-src/src/components/site/SiteFooter.astro`、`astro-src/src/styles/handwriting.css`、`astro-src/src/styles/global.css`
- Delete: `astro-src/src/content/blog/{en,ja,ko,zh,zh-tw}` 演示文章、`astro-src/src/content/pages/*` 演示页面、`astro-src/public/images`
- Create: `astro-src/src/assets/`（从 `public/fonts`、`public/noise.png` 移入）

**Interfaces:**
- Produces: `astro-src/src/config.ts` 的 `config.title`/`config.author` 支持 `{ zh, 'zh-tw' }` 两种取值；`contentPath()` 处理的 pathname 已剥掉 `BASE_URL`。
- Produces: `astro-src/src/lib/site.ts` 新增 `localizedText(value, locale)`。

- [ ] **Step 1: 复制主题源码，清空演示内容，`bun install`**
- [ ] **Step 2: 配置 `site`、`base`、简体/繁體 locales 与站名；构建一次，记录 `getRelativeLocaleUrl` 是否自带 `/potato` 前缀**
- [ ] **Step 3: 按实际输出修正路径：`contentPath` 剥 base、语言检测带 base、favicon/RSS 用 `BASE_URL`**
- [ ] **Step 4: 字体与噪点移入 `src/assets`，CSS 改相对路径，`bg-[url('/noise.png')]` 换成 `.site-noise` 类**
- [ ] **Step 5: 验证：`bun run build` 成功；以 `/potato/` 前缀静态服务 `dist`，首页 HTML 中字体、噪点、favicon、RSS、导航链接均为 `/potato/…`**
- [ ] **Step 6: Commit**

```bash
git add astro-src && git commit -m "feat: 引入 Astro Air 主题并适配 /potato 子路径"
```

### Task 2: 迁移 14 篇文章与关于页

**Files:**
- Create: `astro-src/tools/migrate-posts.mjs`
- Create: `astro-src/src/content/blog/zh/*.md`（14 篇）
- Create: `astro-src/src/content/pages/zh/about.md`
- Modify: 文章内指向旧站的相对链接（若有）

**Interfaces:**
- Consumes: Task 1 的 `astro-src` 项目。
- Produces: blog front matter `title/description/pubDate/updatedDate/category/tags`；页面 `title/description`。

- [ ] **Step 1: 写迁移脚本，按 `date → pubDate`、`updated → updatedDate`、`categories[0] → category` 转换，slug 用原文件名**
- [ ] **Step 2: 运行脚本，人工抽查 3 篇 front matter 与正文**
- [ ] **Step 3: 重写关于页（Astro Air + GitHub Pages，保留联系方式与版权说明）**
- [ ] **Step 4: 构建并确认首页出现最新 8 篇、归档按年分组、分类 `AI 实践` 与全部标签可访问**
- [ ] **Step 5: Commit**

```bash
git add astro-src && git commit -m "feat: 迁移文章与关于页到 Astro 内容集合"
```

### Task 3: OpenCC 繁體生成与站名本地化

**Files:**
- Create: `astro-src/tools/translate-zh-tw.mjs`
- Modify: `astro-src/package.json`（`predev`/`prebuild`）、`astro-src/src/config.ts`、`astro-src/src/components/site/SiteHeader.astro`、`astro-src/src/layouts/Layout.astro`、`astro-src/src/layouts/BlogPost.astro`、`astro-src/src/pages/rss.xml.ts`
- Generated (gitignored): `astro-src/src/content/{blog,pages}/zh-tw/`

**Interfaces:**
- Consumes: `localizedText(value, locale)`。
- Produces: `zh-tw/` 与 `zh/` 文件名一一对应。

- [ ] **Step 1: 实现转换脚本：保护代码围栏与行内代码，front matter 值也转换，文件名不变**
- [ ] **Step 2: 接入 `prebuild`，构建后确认 `/zh-tw/` 首页、文章、关于页均为繁体**
- [ ] **Step 3: 站名/作者按语言取值；`/zh-tw/` 页头显示「破忒頭的小站」，文章署名为「破忒頭」**
- [ ] **Step 4: 验证语言切换：首页、文章页、标签页互跳后停在对应页面**
- [ ] **Step 5: Commit**

```bash
git add astro-src && git commit -m "feat: 构建前用 OpenCC 生成繁體站点"
```

### Task 4: 旧链接、atom 与 sitemap

**Files:**
- Create: `astro-src/tools/legacy-urls.mjs`、`astro-src/src/pages/atom.xml.ts`、`astro-src/public/.nojekyll`
- Modify: `astro-src/package.json`（`postbuild`）

**Interfaces:**
- Consumes: `dist/` 与 `src/content/blog/zh`。
- Produces: `dist/yyyy/mm/dd/<slug>/index.html`、`dist/archives/**`、`dist/categories/**`、`dist/tags/**`、`dist/page/2/index.html` 跳转页；合法 `dist/atom.xml`；`dist/sitemap.xml`。

- [ ] **Step 1: 生成跳转页（meta refresh + canonical + 可见链接），覆盖 sitemap 中全部旧地址**
- [ ] **Step 2: 新增 `atom.xml.ts`，只输出简体文章，频道语言 `zh-CN`**
- [ ] **Step 3: 生成 sitemap.xml，包含简繁两套页面与 about**
- [ ] **Step 4: 验证：逐个访问旧地址得到 200 且跳转目标存在；atom.xml 通过 XML 解析；sitemap 中每个 URL 在 dist 中存在**
- [ ] **Step 5: Commit**

```bash
git add astro-src && git commit -m "feat: 保留旧链接、atom 与 sitemap"
```

### Task 5: 发布脚本、移除 Hexo、更新 README

**Files:**
- Create: `astro-src/tools/publish.mjs`（改编现有镜像脚本）、`astro-src/tools/ship.sh`
- Modify: `astro-src/package.json`、`README.md`、`.gitignore`
- Delete: `blog-src/`（整目录）

**Interfaces:**
- Consumes: `dist/`。
- Produces: 根目录即构建产物；`bun run ship -- "msg"` 一条命令发布。

- [ ] **Step 1: publish.mjs 镜像 `dist` 到根目录，保留 `.git`、`.gitignore`、`README.md`、`astro-src`、`docs`**
- [ ] **Step 2: ship.sh 构建 + 发布 + 提交 + 用现有 SSH key 推送**
- [ ] **Step 3: 删除 `blog-src/`，重写 README（写作、构建、发布、字体与许可）**
- [ ] **Step 4: 验证：干净目录下 `bun run build` 成功，`publish.mjs` 跑完后根目录无 Hexo 残留**
- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "chore: 移除 Hexo，改用 Astro Air 发布流程"
```

### Task 6: 视觉核对与上线

**Files:**
- Modify: 仅当截图对比发现偏差时。

**Interfaces:**
- Consumes: 全部构建产物。

- [ ] **Step 1: 本地以 `/potato/` 路径启动静态服务，截图首页、归档、文章、关于，与 blog.guoqi.dev/en 同页面对比**
- [ ] **Step 2: 用脚本爬一遍站内链接，确认无 404、无漏掉 base 的地址**
- [ ] **Step 3: 移动端 375px 宽度检查导航横滚与文章排版**
- [ ] **Step 4: 合并到 main、推送，等待 GitHub Pages 生效后复查线上首页与一篇旧链接跳转**
