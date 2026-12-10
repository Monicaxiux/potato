# 破忒头的博客

https://monicaxiux.github.io/potato/

Astro 7 + Tailwind 4 博客，简体/繁體双语，GitHub Pages 发布。线上构建由 GitHub Actions 完成，发文工作台跑在 Cloudflare Workers 上。

## 目录

```
astro-src/                 Astro 源码（唯一真源）
  src/content/blog/zh      文章，简体，唯一真源
  src/content/pages/zh     关于等独立页面
  src/content/photos/zh    照片的描述与拍摄时间
  src/assets/photos        照片原图，构建时由 Astro 优化
  src/content/blog/zh-tw   构建前由 OpenCC 生成，不提交
  src/assets/fonts         字体（Excalifont 拉丁、小赖体中文）
  tools/                   构建、转换、发布脚本
  tools/studio/            发文工作台（本机 Node + 云端 Worker）
  tools/studio/cloud/      Cloudflare Worker、队列与 Worker 部署脚本
  dist/                    构建产物，不提交
.github/workflows/         Pages 构建部署 + 发文队列处理
/ （仓库根）              构建产物镜像，见「仓库根的静态文件」
```

主题是 [Astro Air](https://github.com/sun0225SUN/astro-air)（GPL-3.0），许可证见 `astro-src/LICENSE`。页脚保留主题署名与外链。

## 写作

四个入口，同一套界面和交互：

| 入口 | 说明 |
| --- | --- |
| [线上工作台](https://potato-writing-studio.potato-writing-studio.workers.dev/) | Cloudflare Access 邮箱验证码登录，任何设备可用 |
| [本机工作台](http://127.0.0.1:4783/) | Mac 上随登录自启，只监听回环地址 |
| 命令行 | 见下方「命令行写作」 |

草稿、主题和发布回执按浏览器 + 访问地址存在 localStorage，线上与本机互不相通。

### 命令行写作

```bash
cd astro-src
bun install            # 首次
bun run dev            # 本地预览 http://localhost:4321/potato/
bun run new -- "标题" [slug] "标签1,标签2"   # 标签必填
```

也可以手建 `astro-src/src/content/blog/zh/<slug>.md`，文件名即 slug：

```markdown
---
title: "标题"
description: "列表页和 RSS 里显示的摘要"
pubDate: 2026-12-03
tags: ["Astro", "折腾"]
---
```

文章只用标签归并，没有分类这一层；每篇至少一个标签，缺失时构建会直接失败。摘要不用手填，发布时自动取正文第一段并去掉 Markdown 标记，截到 80 字。

繁體不用手写：`dev` 与 `build` 都会先用 OpenCC 机械转换简体内容到 `zh-tw/`（已忽略，不提交），代码块与行内代码保持原样。

### 照片

站点有独立的[摄影页](https://monicaxiux.github.io/potato/photography/)，每张照片有标题、描述和拍摄时间。照片走两处：

- 原图放 `astro-src/src/assets/photos/`，构建时由 Astro 转成多种尺寸的 WebP，文件名带内容哈希。
- 描述、拍摄时间放 `astro-src/src/content/photos/zh/<slug>.md`，`photo` 指向上面的原图。

工作台上点「发布照片」，选图后会在浏览器里压到长边 1600px 的 JPEG 再上传，手机原图也能直接发。云端走队列时同样先压缩，压完才进 D1 的载荷。

## 发布

### 博客（GitHub Actions）

GitHub Pages 的发布来源是 **GitHub Actions**。推送 `astro-src/**` 或 `.github/workflows/blog-pages.yml` 到 `main` 会自动构建并部署；也可以在 Actions 页面手动运行 `Publish blog to GitHub Pages`。

工作流分三段：`studio` 处理发文队列、`build` 跑 Astro 构建并上传 `astro-src/dist/`、`deploy` 部署。构建前会校验 `dist/index.html`、`dist/rss.xml`、`dist/zh-tw/index.html` 存在。

只构建不推送：

```bash
cd astro-src && bun run build
```

### 仓库根的静态文件

`bun run ship -- "说明"` 会构建、把 `dist/` 镜像到仓库根目录、提交并推送。CI 接管线上构建之后，根目录这些 HTML 不再是线上来源，但**仍然有用**：`tools/studio/cloud/prepare.mjs` 和工作台本机服务都从根目录读取站点产物。所以：

- 改主题样式或字体后跑一次 `ship`，让根目录镜像和工作台资源跟上。
- 只用命令行发文章时，直接提交 `astro-src/` 下的 Markdown 即可，CI 会构建。
- `tools/publish.mjs` 的 `KEEP` 白名单决定根目录哪些文件不被清理，`AGENTS.md`、`README.md`、`astro-src`、`docs` 都在其中。

## 发文工作台架构

Cloudflare Workers 负责界面和排队，GitHub Actions 负责写仓库和发布，中间用 D1 连接。

| 文件 | 职责 |
| --- | --- |
| `tools/studio/index.html`、`studio.js`、`studio.css`、`terms.js` | 本机与云端共用的界面 |
| `tools/studio/server.mjs`、`publish.mjs` | 本机 Node 服务与 Git 发布逻辑。从最新远端建临时 worktree，隔离目录内构建并用 SSH 身份推送 |
| `tools/studio/cloud/worker.mjs`、`access.mjs` | Worker：校验 Access 签名与允许邮箱，提供界面、预览、文章列表和排队接口 |
| `tools/studio/cloud/run-jobs.mjs`、`github.mjs` | Actions 侧：取队列，用工作流自带仓库令牌更新 `main`，把结果与文章列表回写 D1 |
| `tools/studio/cloud/wrangler.json`、`schema.sql` | Worker 名称、静态资源、D1 绑定与建表脚本 |

### 线上发布流程

1. 点「发布」后，Worker 在 D1 的 `studio_jobs` 记一条 `pending` 任务，浏览器轮询结果。`status='pending'` 上的唯一索引保证队列同时只有一项。
2. Actions 每 5 分钟取一次队列，也可手动 `Run workflow`。有变更时提交 Markdown，再构建并部署该提交。
3. 工作流把文章列表和 head SHA 写入 `studio_snapshot`，工作台打开时预加载。`studio_terms` 存预创建的标签；文章实际归属以 frontmatter 为准。

线上版用标题生成网址，重名加编号。删除文章会移除对应 Markdown；删除已使用的标签会改写关联文章 frontmatter 并保留正文。云端预创建的标签存在 D1，本机版存在 Git 公共目录的 `studio-terms.json`。

设计上有两点值得留意：Worker 不持有任何 GitHub 凭据（写仓库的是 Actions 的临时令牌）；`run-jobs.mjs` 直接 `import { runMutation } from './worker.mjs'`，队列两端跑同一份代码。

### 并发与一致性

`github.mjs` 用 head SHA + `force: false` 更新 ref，撞车即 409，不会静默覆盖。删除文章时还要比对 blob SHA，避免删掉刚被改过的版本。

### 部署 Worker

共享界面或 Worker 逻辑改动后需要单独部署 Worker：

```bash
cd astro-src/tools/studio/cloud
npm ci --ignore-scripts
node worker.test.mjs
node prepare.mjs
npx --yes wrangler@4.172.1 deploy --dry-run
npx --yes wrangler@4.172.1 deploy
```

`prepare.mjs` 从 `astro-src/dist/` 复制字体、纹理、样式和工作台界面，生成被 Git 忽略的 `.assets/`，并把当前 `Layout.<hash>.css` 的地址写回 `wrangler.json` 的 `BLOG_STYLESHEET`。主题样式一改文件名就变，这一步会顺带纠正，不用手工同步——否则正文预览会静默丢样式。

wrangler 要求 Node ≥ 22.12，本机默认 Node 20 跑不了，需切换或交给有新版 Node 的环境。首次新建 D1 或改表结构时按 `schema.sql` 执行迁移。

### 授权与密钥

Cloudflare Access 有两条独立规则：工作台主站只允许指定邮箱验证码登录（会话 7 天），`/api/runner` 用服务令牌规则，Worker 再校验独立的队列密钥。

- Worker Secrets：`ACCESS_ISSUER`、`ACCESS_AUDIENCE`、`ACCESS_EMAIL`、`RUNNER_SECRET`
- Actions Secrets：`STUDIO_ACCESS_ID`、`STUDIO_ACCESS_SECRET`、`STUDIO_RUNNER_SECRET`（与 `RUNNER_SECRET` 对应）

文档只记录变量名，值由对应平台管理，不要写进仓库。

## 验证与排查

- **本机工作台**：`node astro-src/tools/studio/style-check.mjs` 检查服务与字体；`bun astro-src/tools/studio/publish.test.mjs` 用临时 Git 仓库验证发布、删除与标签；`bun astro-src/tools/studio/cloud/worker.test.mjs` 验证签名登录、预览、文章列表与防覆盖。重装自启用 `bun astro-src/tools/studio/install-macos.mjs`，日志在 `~/Library/Logs/local.potetou.blog-studio.log`。
- **线上登录**：无痕窗口打开线上入口应跳转 Cloudflare Access，验证码通过后显示工作台和已发布文章。
- **队列一直等待**：从工作台的等待提示进入 GitHub Actions，查看最近的 `studio` 任务；定时任务延迟时点击 **Run workflow** 处理已有队列。返回 403 时核对 `/api/runner` 的 Service Auth 规则、服务令牌有效期、两端队列密钥是否一致。
- **已处理但博客没更新**：看同一次运行的 `build`、`deploy` 与提交 SHA。区分「Markdown 已提交」和「Pages 已部署」两个状态。
- **预览样式丢失**：多半是 `BLOG_STYLESHEET` 指向了旧的 CSS 哈希，重跑 `prepare.mjs`。

## 部署细节

- 站点挂在 `/potato/` 子路径：`astro.config.ts` 的 `base: '/potato'`，主题里按根目录部署写死的路径已改为 base 感知（`src/lib/content.ts`、`src/middleware.ts`、`src/components/site/LocaleDetect.astro`、字体与噪点资源）。站点 URL 与子路径的单一来源是 `site.json`。
- 根目录需要 `.nojekyll`，否则 GitHub Pages 会忽略 `_astro/`。
- 旧 Hexo 地址（`/yyyy/mm/dd/slug/`、`/archives/`、`/categories/`、`/tags/`、`/page/2/`）在 `bun run build` 后由 `tools/legacy-urls.mjs` 生成跳转页；分类已并入标签，`/categories/X/` 指向同名标签页。
- `/atom.xml` 由 `src/pages/atom.xml.ts` 生成；`/rss.xml` 由主题路由生成。两者都只收简体文章，避免简繁重复。
- 语言只有 `zh`（默认，无前缀）与 `zh-tw`。

## 相对上游主题的修改

- `site.json`：站点 URL 与子路径的唯一来源，`astro.config.ts`、`src/config.ts` 与发布脚本共用。
- `src/config.ts`：站名、作者、简介按简繁双语取值。
- `src/lib/content.ts`：`contentPath()` 先剥离子路径前缀；新增 `mappedTermPath()`，让标签页在简繁切换时映射到对应语言的 slug。
- `src/middleware.ts`、`src/components/site/LocaleDetect.astro`：默认语言重写与语言检测适配子路径。
- `Layout.astro`、`SiteHeader.astro`、`SiteFooter.astro`、`BlogPost.astro`、`[lang]/index.astro`、`rss.xml.ts`：站名/作者双语、`BASE_URL` 前缀、RSS 只收简体、页脚署名改为本站作者。
- 字体与噪点图移入 `src/assets/`，由 Vite 产出带子路径的地址；`bg-[url('/noise.png')]` 换成 `.site-noise` 类。
- 新增 `src/pages/atom.xml.ts` 与 `tools/` 下的迁移、繁转、旧链接、发布脚本。

## 已知限制

- `tools/publish.mjs` 的镜像步骤与 CI 部署有重叠：根目录产物不是线上来源，但仍是工作台资源的输入。改动主题样式后要记得跑 `ship`。
- 繁体是机械转换，专有名词可能与台湾用法不同。
- Xiaolai 字体约 12 MB，按 unicode-range 分片加载，首次阅读中文会下载若干子集；不裁剪以免破坏字形。
