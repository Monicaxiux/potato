// 新建文章脚手架：在 src/content/blog/zh/ 生成带合规 frontmatter 的 Markdown。
// 用法：bun run new -- "标题" [slug] [标签,标签]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const dir = resolve(here, '..', 'src', 'content', 'blog', 'zh')

const [title, slugArg, tagArg] = process.argv.slice(2)
if (!title) {
  console.error('用法：bun run new -- "标题" [slug] [标签,标签]')
  process.exit(1)
}

// 标签是必填的：内容 schema 要求至少一个，空标签的文件构建会直接失败。
const tags = (tagArg ?? '').split(/[,，、]/u).map(tag => tag.trim()).filter(Boolean)
if (!tags.length) {
  console.error('请至少给一个标签：bun run new -- "标题" [slug] "标签1,标签2"')
  process.exit(1)
}

const now = new Date()
const pad = (n) => String(n).padStart(2, '0')
const ymd = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`

// 中文标题直接做 slug 也能用（浏览器会百分号编码），不想用就自己传 slug
const derived = title
  .toLowerCase()
  .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
  .replace(/^-+|-+$/g, '')
const base = slugArg || derived
if (!base) {
  console.error('标题里没有可用字符，请显式给 slug：bun run new -- "标题" "my-slug"')
  process.exit(1)
}

mkdirSync(dir, { recursive: true })
let slug = base
for (let i = 2; existsSync(join(dir, `${slug}.md`)); i += 1) slug = `${base}-${i}`

const file = join(dir, `${slug}.md`)
const tagLines = tags.map(tag => `  - ${JSON.stringify(tag)}`).join('\n')
const body = `---
title: "${title.replaceAll('"', '\\"')}"
description: ""
pubDate: ${ymd}
tags:
${tagLines}
---

`
writeFileSync(file, body)
console.log(`已创建：${file}`)
console.log('写完正文后运行：cd astro-src && bun run ship -- "post: 标题"')
