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

## 配置

- `blog-src/_config.yml` —— 站点（标题、作者、URL）
- `blog-src/_config.anzhiyu.yml` —— 主题覆盖项，只写要改的键

主题配置是浅合并：写了的整块替换，没写的回落到主题默认值。清空一个数组要小心，`deepMerge` 会忽略空数组，见 `scripts/clear-reward-qr.js`。

主题会在 `before_post_render` 里给没封面的文章塞默认封面，所以自定义封面脚本必须用**小于 10** 的优先级抢在它前面（见 `hashed-covers.js` 的 `}, 9)`）。
