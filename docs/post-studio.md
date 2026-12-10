# 发文工作台接手说明

| 入口 | 用途 |
| --- | --- |
| [线上工作台](https://potato-writing-studio.potato-writing-studio.workers.dev/) | 用 Cloudflare Access 邮箱验证码登录后写作、发文和管理文章 |
| [本机工作台](http://127.0.0.1:4783/) | Mac 上运行的同一套界面 |
| [公开博客](https://monicaxiux.github.io/potato/) | GitHub Pages，发布后读者使用的地址 |
| [GitHub Actions](https://github.com/Monicaxiux/potato/actions/workflows/blog-pages.yml) | 查看发文队列处理、Astro 构建和部署结果 |

仓库是 `Monicaxiux/potato`，发布分支是 `main`。简体文章以 `astro-src/src/content/blog/zh/` 下的 Markdown 为准。Astro 构建前用 OpenCC 生成繁体版本，构建后生成旧链接跳转和 sitemap。公开站点的 base 是 `/potato`。

## 代码入口

| 文件 | 职责 |
| --- | --- |
| [index.html](../astro-src/tools/studio/index.html)、[studio.js](../astro-src/tools/studio/studio.js)、[studio.css](../astro-src/tools/studio/studio.css)、[terms.js](../astro-src/tools/studio/terms.js) | 本机和云端共用的界面。草稿、主题和发布回执按浏览器和访问地址保存在 localStorage |
| [server.mjs](../astro-src/tools/studio/server.mjs)、[publish.mjs](../astro-src/tools/studio/publish.mjs) | 本机 Node HTTP 服务和 Git 发布逻辑。服务绑定回环地址，写操作检查来源。发布从最新远端建立临时 Git worktree，在隔离目录构建并用仓库的 SSH 发布身份推送 |
| [cloud/worker.mjs](../astro-src/tools/studio/cloud/worker.mjs)、[cloud/access.mjs](../astro-src/tools/studio/cloud/access.mjs) | Cloudflare Worker。验证 Access 签名和允许的邮箱，提供界面、预览、文章列表及排队接口 |
| [cloud/run-jobs.mjs](../astro-src/tools/studio/cloud/run-jobs.mjs)、[cloud/github.mjs](../astro-src/tools/studio/cloud/github.mjs) | Actions 读取队列，用工作流自带的仓库令牌更新 `main`，把结果和文章列表回写 D1 |
| [blog-pages.yml](../.github/workflows/blog-pages.yml) | 处理队列、运行 Astro 构建、把 `astro-src/dist/` 部署到 GitHub Pages |
| [cloud/wrangler.json](../astro-src/tools/studio/cloud/wrangler.json)、[cloud/schema.sql](../astro-src/tools/studio/cloud/schema.sql) | Worker 名称、静态资源、D1 绑定与建表脚本 |

## 线上发布流程

1. 点击「发布」后，Worker 在 D1 的 `studio_jobs` 记录请求。队列一次接收一项待处理任务，浏览器轮询结果。
2. GitHub Actions 约每 5 分钟取队列一次，也可以在 Actions 页面手动运行 `Publish blog to GitHub Pages`。有文章变更时，工作流提交 Markdown，再构建并部署该提交。GitHub 的排队时间和 Pages 部署时间会影响最终上线时间。
3. 工作流把文章列表和 Git 提交写入 D1 的 `studio_snapshot`。工作台打开时预加载该列表。D1 的 `studio_terms` 存放预创建的分类和标签，文章实际关联以 Markdown 的 frontmatter 为准。

线上工作台以标题生成网址，同名加编号。删除文章会移除对应的 Markdown。删除已使用的分类或标签会更新关联文章的 frontmatter，保留正文。云端的预创建分类和标签保存在 D1，本机版保存在 Git 公共目录下的 `studio-terms.json`。两个地址下的浏览器草稿各自独立。

## 部署与授权

- 公开博客的 GitHub Pages 发布来源设为 **GitHub Actions**。推送 Astro 源码会触发博客发布。仓库根目录也由 `bun run ship` 镜像生成的静态文件，按 [AGENTS.md](../AGENTS.md) 验证、提交并推送。
- 云端工作台是独立的 Worker，名称为 `potato-writing-studio`。改动共享界面或 Worker 后，另行部署 Worker。
- Cloudflare Access 有两条独立规则。工作台主站仅允许指定邮箱通过验证码登录，会话为 7 天。`/api/runner` 使用 Cloudflare 服务令牌规则，Worker 再检查独立的队列密钥。
- Worker Secrets 使用 `ACCESS_ISSUER`、`ACCESS_AUDIENCE`、`ACCESS_EMAIL` 和 `RUNNER_SECRET`。GitHub Actions Secrets 使用 `STUDIO_ACCESS_ID`、`STUDIO_ACCESS_SECRET` 和 `STUDIO_RUNNER_SECRET`。后者与 Worker 的 `RUNNER_SECRET` 对应。文档与 Git 只记录变量名，值由对应平台的 Secrets 管理。

在仓库根目录执行：

```bash
cd astro-src/tools/studio/cloud
npm ci --ignore-scripts
node worker.test.mjs
node prepare.mjs
npx --yes wrangler@4.172.1 deploy --dry-run
```

`prepare.mjs` 从当前仓库的站点产物复制手写字体、纹理、样式和工作台界面，生成被 Git 忽略的 `.assets/`，并输出预览所用的公开样式地址。主题构建的 CSS 文件名变化后，确认 [wrangler.json](../astro-src/tools/studio/cloud/wrangler.json) 中的 `BLOG_STYLESHEET` 指向仍可访问的样式。确认目标 Cloudflare 账号、D1 绑定和 Access 规则后，在同一目录运行 `npx --yes wrangler@4.172.1 deploy`。首次新建 D1 或更新数据库结构时，再按 `schema.sql` 和现有表结构执行迁移。

## 验证和排查

- **本机工作台**。在仓库根目录运行 `node astro-src/tools/studio/style-check.mjs` 检查正在运行的服务和字体。运行 `bun astro-src/tools/studio/publish.test.mjs` 用临时 Git 仓库验证发布、删除和分类标签。重新安装 macOS 登录自启动用 `bun astro-src/tools/studio/install-macos.mjs`。日志在 `~/Library/Logs/local.potetou.blog-studio.log`。
- **线上登录**。退出登录或用无痕窗口打开线上入口，应跳转至 Cloudflare Access。完成邮箱验证码验证后，应显示工作台和已发布文章。
- **队列一直等待**。从工作台的等待提示进入 GitHub Actions，查看最近的 `studio` 任务。定时任务延迟时，点击 **Run workflow** 处理已有队列。队列返回 403 时，核对 `/api/runner` 的 Service Auth 规则、服务令牌有效期，以及两端的队列密钥是否一致。
- **已处理但博客还没更新**。在同一次 Actions 运行中检查 `build`、`deploy` 和提交 SHA，再打开公开文章地址或 RSS。区分 Markdown 已提交和 GitHub Pages 已部署两个状态。
