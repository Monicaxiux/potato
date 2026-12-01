---
title: 重搭博客：Hexo 8 + anzhiyu 的三个坑
date: 2026-11-20 21:10:00
updated: 2026-11-20 21:10:00
categories:
  - 折腾
tags:
  - Hexo
  - 博客
  - 前端
description: 把只有构建产物的博客重建成可维护的源站，顺便记下 hexo-cli 不吭声、子路径部署和主题外链三件事。
cover: /img/default_cover.jpg
---

这个博客原先只剩一堆生成好的 HTML，改个标题都得在一万行压缩过的 index.html 里翻。索性推倒重来，用 Hexo 8 加 anzhiyu 主题重建。过程里踩了三个坑，都值得写下来。

## 坑一：hexo-cli 悄悄退化成「三个命令」

按老习惯建目录、`npm init -y`、装 hexo，然后 `npx hexo generate`。结果它没生成任何东西，只打印了一段帮助：

```
Commands:
  help    Get help on a command.
  init    Create a new Hexo folder.
  version Display version information.
```

少得可疑。`clean`、`generate`、`new` 一个都没有。

问题不在依赖装漏了，也不在主题。看 `hexo-cli` 的源码就清楚了：

```js
function checkPkg(path) {
  const pkgPath = path.join(path, 'package.json')
  return readFile(pkgPath).then(content => {
    const json = JSON.parse(content)
    if (typeof json.hexo === 'object') return path   // ← 关键
  }).catch(...)
}
```

它判断「当前目录是不是一个 Hexo 站点」的依据，是 `package.json` 里有没有一个 **对象类型的 `hexo` 字段**，不是 `dependencies` 里有没有装 hexo。

```json
{
  "hexo": { "version": "8.1.2" },
  "dependencies": { "hexo": "^8.1.2" }
}
```

`npm init -y` 生成的文件当然没有这个字段。于是 hexo-cli 认定这里不是站点，只挂载内置的 help / init / version 三个命令，**不报错，不警告**。补上字段，`hexo generate` 立刻正常。

顺带一提，光看 `npx hexo version` 是看不出来的——它打印的版本号、Node 版本、一堆依赖版本全都在，看起来一切正常。真正暴露问题的是命令列表。

## 坑二：项目页要活在自己的子路径里

仓库叫 `potato`，站点地址就是 `https://monicaxiux.github.io/potato/`，根路径是 `/potato/` 而不是 `/`。

```yaml
url: https://monicaxiux.github.io/potato
root: /potato/
```

`root` 写错的表现很有欺骗性：页面能打开，但 CSS、JS、头像全部 404，看起来像主题坏了。原因是模板里所有静态资源都拼 `root` 前缀：

```html
<link rel="stylesheet" href="/potato/css/index.css">
```

顺手把 favicon 之类的资源放一份到 `source/` 根下，Hexo 会原样拷贝，路径就对得上了。

## 坑三：那些「主题官网」链接是配置带出来的

首页底部和导航里原本有 `blog.anheyu.com`、`docs.anheyu.com`、主题的 GitHub 仓库、图床官网。第一反应是去改 HTML——没用，下次 `hexo generate` 全回来了。

它们全都是主题配置项，而且**默认大多是关着的**：

```yaml
# 主题默认 _config.yml
nav:
  enable: false
footer:
  bdageitem:
    enable: false
  list:
    enable: false
```

之前站里能看到，是因为旧配置把它们打开了。Hexo 加载主题配置时是**深合并**：主题的 `_config.yml` 打底，站点根的 `_config.anzhiyu.yml` 覆盖。所以只需要写自己要改的键，不用把 1300 行配置整份抄过来：

```yaml
# _config.anzhiyu.yml —— 只写覆盖项
nav:
  enable: false
footer:
  bdageitem:
    enable: false # 底部 Hexo / 主题徽章
  list:
    enable: false # 底部「主题」「导航」分组链接
  socialBar:
    enable: false
social:
  Github: https://github.com/Monicaxiux || anzhiyu-icon-github
reward:
  enable: false # 打赏二维码也是外链
```

打赏区块容易漏。它的二维码图片直接指向主题作者的 CDN，开着就很出戏。

## 最后

现在改一个标题只要动一行 YAML，写文章就是往 `source/_posts/` 丢一个 Markdown。生成完把 `public/` 同步到仓库根目录，GitHub Pages 照旧从这个分支发布，仓库设置一个字没改。

下次再折腾，大概就是换封面图和加评论系统了。
