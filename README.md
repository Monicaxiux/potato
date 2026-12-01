# 破忒头的博客

https://monicaxiux.github.io/potato/

源码位置：`/Users/potetou/Documents/VsCodeWk/HT/破忒头的博客`

## 结构

```
.              构建产物（GitHub Pages 从这里发布，不要手改）
blog-src/      Hexo 源码
  source/      文章与页面
  scripts/     Hexo 插件脚本
  tools/       发布脚本
```

根目录里的 HTML/CSS/JS 全部由 `blog-src/` 生成，改它们会在下次发布时被覆盖。要改内容就去改 `blog-src/source/`。

## 写作

```bash
cd blog-src
npm install                # 首次
npm run new -- "文章标题"   # 生成 source/_posts/文章标题.md
npm run server             # 本地预览 http://localhost:4000/potato/
```

## 发布

```bash
cd blog-src
npm run ship -- "post: 提交说明"   # 构建 + 同步根目录 + 提交 + 推送
```

只构建不推送用 `npm run publish`。

`npm run publish` 会把根目录清理成和 `public/` 完全一致（保留 `.git`、`blog-src`、`README.md`、`.gitignore`），所以删掉的文章不会留在站上。

## 封面

不用手写 `cover`。`scripts/hashed-covers.js` 按「标题 + 日期」哈希为每篇文章生成一张唯一的渐变 SVG，落在 `public/img/covers/`，同一篇文章每次生成的颜色都一样。

想让某篇文章用自己的图，就在 front-matter 里写 `cover: /img/xxx.jpg`，脚本会尊重它。

## 第三方库（自托管）

主题默认从第三方 CDN 拉 18 个脚本，实测首字节要 6 秒，页面会白着不动。现在全部落在 `source/pluginsSrc/`，`CDN.third_party_provider: local`。

首次拉取或主题升级后补齐：

```bash
cd blog-src
npx hexo generate          # 先构建，脚本要扫产物里实际引用的路径
bash tools/vendor-plugins.sh
```

图标字体（`source/pluginsSrc/anzhiyu-theme-static/icon/*.woff2` 等）是脚本外单独抓的，删了会导致全站图标消失。

## 性能

改过的地方和原因都写在 `_config.anzhiyu.yml` 的 `inject.head` 注释里。要点：

- 顶部 SVGs 波浪、代码块展开箭头、作者卡渐变背景、首页下滑箭头原本都是**无限循环动画**，实测每帧触发重排/重绘（60 次/秒）。现在关掉或改成有限次数。
- 预加载遮罩默认会等到所有外部资源就绪，慢网下等于白屏，已关。
- 改完实测：文章页布局 60 → 0 次/秒，主线程 126 → 0 ms/6s；首页 350 → 40 ms/6s。

## 配置

- `blog-src/_config.yml` —— 站点（标题、作者、URL）
- `blog-src/_config.anzhiyu.yml` —— 主题覆盖项，只写要改的键

主题配置是浅合并：写了的整块替换，没写的回落到主题默认值。清空一个数组要小心，`deepMerge` 会忽略空数组，见 `scripts/clear-reward-qr.js`。

主题会在 `before_post_render` 里给没封面的文章塞默认封面，所以自定义封面脚本必须用**小于 10** 的优先级抢在它前面（见 `hashed-covers.js` 的 `}, 9)`）。
