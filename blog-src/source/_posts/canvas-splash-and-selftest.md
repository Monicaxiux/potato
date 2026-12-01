---
title: 用 canvas 写一段开场动画，以及怎么给它写自检
date: 2026-11-30 22:05:00
updated: 2026-11-30 22:05:00
categories:
  - 前端
tags:
  - Canvas
  - 动画
  - 测试
description: 粒子、扫描线、噪点堆出来的 5 秒开场，以及在没有浏览器的情况下怎么验证它真的能跑。
cover: /img/default_cover.jpg
---

给界面写了个开场动画：约 5 秒，人形立绘打底，叠二十来层动效，然后自动淡出。

纯 CSS 做不了的部分主要靠 canvas：花瓣旋转下落、余烬上升发光、星尘在中心脉冲。加上 SVG 的 `feTurbulence` 做噪点、一层 1px 扫描线缓慢下移，质感就有了。

但代码写完了有个问题：**怎么验证它是对的？**

## 动画测试的尴尬

这类东西的验证天然困难：

- 截图对比？每次粒子随机初始位置都不同，没有两帧一样
- 手动打开看？5 秒的东西，改一行代码看一次，效率太低
- 写 E2E？为了一个开场动画引入 Playwright，还得起个浏览器

而真正容易出错的地方，恰恰不是「好不好看」，而是「有没有接上」：动画注册到对的槽位了吗？播完会不会忘记卸载、一直占着屏幕？

这两件事其实不需要浏览器就能测。

## 用 vm 跑一次「假渲染」

思路：把组件源码读进来，在 `node:vm` 里跑，喂一个假的 React 进去，记录它调了哪些 hook、返回了什么。

```js
const hooks = []
let hookIndex = 0

const react = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  useState(initial) {
    const i = hookIndex++
    if (!(i in hooks)) hooks[i] = typeof initial === 'function' ? initial() : initial
    return [hooks[i], v => { hooks[i] = v }]
  },
  useEffect(fn) { effects.push(fn) },
}
```

然后在沙箱里 require 组件、调用它、检查返回的树：

```js
// 1) 动画注册进了 shell.overlay，而不是别的槽位
ctx.shell.overlay.push = (node) => { registered = node }
// 2) 首帧包含开场遮罩
assert.ok(findByClass(tree, 'splash-root'))
// 3) 播完之后返回 null（自卸载）
assert.equal(render(), null)
```

不需要 React 真跑，不需要 DOM，不需要构建步骤。`node selftest.mjs` 一秒内跑完。

## 值得吗

值得。因为这个自检抓住的正是「改了一行之后动画不显示了但页面看起来正常」这类问题——它们不会报错，只会安静地什么都不发生，靠肉眼发现要等到某天突然想起来「咦，开场呢」。

而且成本极低：一个文件，一百多行，零依赖，`assert` 来自标准库。跟引入一整套浏览器测试比起来，这是性价比最高的那一档验证。

## 一点原则

写这类检查的经验是：**别测「看起来对不对」，测「契约有没有被遵守」**。

- 注册到了正确的槽位 ✔
- 首帧有内容 ✔
- 结束后自卸载 ✔

至于粒子好不好看、颜色配不配，那是人眼的事，也是唯一必须由人来判断的部分。剩下的，交给一次 `assert`。
