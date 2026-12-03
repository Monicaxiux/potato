# 破忒头的博客迁移到 Astro Air 设计

日期：2026-12-03

## 意图

把现在这套 Hexo + anzhiyu 的博客，换成与 https://blog.guoqi.dev/en/ 视觉一致的站。参考站用的就是开源主题 Astro Air（GPL-3.0，github.com/sun0225SUN/astro-air），所以直接采用主题源码，而不是另仿一套。

## 目标

- 站点外观、字体、动效、信息结构与参考站一致：48rem 居中窄栏、手写体（Excalifont + 小赖体）、噪点纹理、大号站名、导航下一行简介、按年分组归档、深浅色切换、页面过渡。
- 保留自己的内容：站名、简介、14 篇文章、关于页、分类与标签。
- 语言切换可用：简体（默认，无前缀）与繁體（`/zh-tw/`），繁體由 OpenCC 机械转换，不人工改写。
- 继续部署在 https://monicaxiux.github.io/potato/，发布流程一条命令完成。

## 非目标

- 不翻译成英文或其他语言。
- 不保留 anzhiyu 的评论、本地搜索、封面图、打字机首屏等特性；参考站没有这些。
- 不改站点 URL（不启用新域名）。

## 关键决定（已与用户确认）

1. 技术路线：迁移到 Astro Air，不在 Hexo 内复刻。
2. 第二语言：简体 + 繁體，使用 OpenCC。
3. 语言切换图标：保留，且功能与参考站一致（有第二种语言可跳转）。

## 备选方案

- **在 Hexo 里复刻外观**：保留现有写作流程，但需要手抄 Tailwind 产出的类名、复制交互脚本，工作量大且无法保证相似度，主题上游更新也拿不到。已排除。
- **用自己的 Astro 布局从零写**：可控但同样无法保证 97% 相似度，且重复造轮子。已排除。

## 技术设计

### 仓库结构

```
/                      GitHub Pages 根目录，Astro 构建产物（不手改）
astro-src/             新源码：Astro Air 主题 + 内容 + 发布脚本
  src/config.ts        站点身份、语言、导航
  src/content/blog/zh  文章（唯一真源）
  src/content/blog/zh-tw  构建前由 OpenCC 生成（gitignore）
  src/content/pages/   关于页
  public/fonts/        主题字体
  tools/               转换、发布脚本
docs/superpowers/     本设计文档（发布时保留）
README.md              更新后的说明
```

`blog-src/`（Hexo 源码）删除，git 历史里仍可找回。

### 子路径部署（关键）

GitHub Pages 项目站地址是 `/potato/`，但主题假设部署在域名根目录。处理方式：

- `astro.config.mjs` 设置 `site: 'https://monicaxiux.github.io'` 与 `base: '/potato'`。
- 主题内部有若干处按「根目录部署」写的路径逻辑（`contentPath()` 解析 pathname、语言检测脚本、字体/噪点/favicon/RSS 地址），逐处改为 base 感知：
  - `contentPath()` 先剥掉 `BASE_URL` 前缀再解析。
  - 语言检测脚本接收 base，跳转目标带前缀。
  - 字体与噪点图片移入 `src/assets/`，CSS 用相对路径引用，由 Vite 输出带 base 的地址。
  - favicon、RSS 链接用 `import.meta.env.BASE_URL` 拼接。
- 构建后验证：`astro preview` 与本地静态服务器都以 `/potato/` 路径访问一遍。
- 构建产物补 `.nojekyll`，否则 GitHub Pages 会忽略 `_astro/` 目录。
- 如果实测 `getRelativeLocaleUrl` 不带 base，则在构建后统一给根绝对地址加前缀（同一脚本处理 HTML/CSS/XML），不逐组件手改。判据以第一次构建输出的实际链接为准。

### 内容迁移

- 14 篇 Hexo Markdown → `src/content/blog/zh/<原文件名>.md`：`date → pubDate`、`updated → updatedDate`、`categories[0] → category`、`tags` 原样。
- 关于页 → `src/content/pages/zh/about.md`，正文改写成「Astro Air + GitHub Pages」。
- 站名「破忒头的小站」，简介「记下踩过的坑，也记下想明白的事」。
- 导航：首页 / 归档 / 标签 / 关于，四项，与参考站结构一致。
- 繁體版本：构建前脚本用 `opencc-js`（s2twp）把 `zh/` 下全部 Markdown 转成 `zh-tw/`，文件名不变。

### 繁体与站点身份

OpenCC 同时转换 `src/content/**` 与站名、作者名：`破忒头的小站` → `破忒頭的小站`，`破忒头` → `破忒頭`。为此把 `config.title`、`config.author` 改为按语言取值，并在页头、页面标题、文章署名处取当前语言的值。品牌名转换是可逆的机械转换，不改变含义。

### 旧链接

旧站实际暴露的路径（来自 sitemap.xml）：14 篇 `/yyyy/mm/dd/<slug>/`、`/archives/`、`/archives/yyyy/`、`/archives/yyyy/mm/`、`/page/2/`、`/categories/`、`/tags/`、各分类与标签页、`/about/`、`/atom.xml`、`/sitemap.xml`。

处理：

- 文章旧地址 → `/posts/<slug>/` 的 meta-refresh 跳转页。
- 归档、分类、标签索引与分页旧地址 → 对应的新列表页；面板级的年月归档统一跳到 `/posts/`。
- `/about/` 无需跳转（新站同路径）。
- `/atom.xml`：由构建生成一份合法的 Atom feed（同样只含简体文章），不能只放跳转页，因为订阅器不执行 HTML 跳转。
- `/sitemap.xml`：构建后生成包含全部新页面的 sitemap。
- 所有跳转页带 canonical 与可见链接，避免只对浏览器生效。

### 发布

`astro-src/package.json` 增加 `ship`：构建 → 生成旧链接跳转、`atom.xml`、`sitemap.xml` → 将 `dist/` 镜像到仓库根目录（保留 `.git`、`.gitignore`、`README.md`、`astro-src`、`docs`）→ 提交 → 推送到 main。沿用现有 SSH key 与提交信息风格。

### 验证

- `astro build` 通过，`astro preview` 下检查首页、归档、标签、关于、文章页、深浅色、简繁切换、移动端宽度。

### RSS 与署名

- `/rss.xml` 与 `/atom.xml` 只收录简体文章，避免简繁两份重复；条目用摘要（主题默认），不塞全文。
- 页脚保留 Astro Air 的主题署名与外链（GPL-3.0 要求保留许可与来源），作者一行改成「© 2026 破忒头」，不再声称「由 Guoqi Sun 设计」。
- 仓库内放主题的 GPL-3.0 许可证副本，`astro-src/README` 说明来源与修改点。
- 不在每篇文章底部加旧站的 CC BY-NC-SA 声明，与参考站保持一致；版权说明放到关于页。

- 与参考站并排截图对比，确认布局与字体一致。
- 确认 `/potato/` 子路径下字体、噪点、favicon、RSS 均可加载。

## 风险

- Astro 7 / Tailwind v4 对 Node 版本有要求；本机有 Bun 1.4.5，按主题要求用 Bun 构建。
- Xiaolai 字体共约 12 MB，浏览器按 unicode-range 按需加载，首次阅读中文会下载若干子集；不做裁剪，避免破坏字形。
- 繁体转换是机械转换，专有名词可能与台湾用法不同；可接受。

## 留给实现者

- 组件内零散硬编码路径的具体改法（以构建后实际链接为准）。
- 旧链接跳转页的具体样式（纯 HTML 即可）。
- README 的措辞与目录说明。
