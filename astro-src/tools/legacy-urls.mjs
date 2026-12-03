// 构建后生成旧站地址的跳转页与 sitemap。
// 用法：bun tools/legacy-urls.mjs
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const dist = join(root, 'dist')
const content = join(root, 'src/content/blog/zh')
const meta = JSON.parse(readFileSync(join(root, 'site.json'), 'utf8'))
const base = meta.base.replace(/\/+$/, '')
const site = meta.url
const redirects = new Map()

function frontMatter(raw) {
  const match = /^---\n([\s\S]*?)\n---/.exec(raw)
  if (!match) return {}
  const data = {}
  let key = null
  for (const line of match[1].split('\n')) {
    const item = /^\s+-\s+(.*)$/.exec(line)
    if (item && key) {
      data[key].push(item[1].replace(/^"|"$/g, ''))
      continue
    }
    const pair = /^([\w-]+):\s*(.*)$/.exec(line)
    if (!pair) continue
    key = pair[1]
    data[key] = pair[2] ? pair[2].replace(/^"|"$/g, '') : []
  }
  return data
}

// 与主题 taxonomySlug 保持一致。
function taxonomySlug(value) {
  return value.trim().toLocaleLowerCase().replace(/[\\/]+/g, '-').replace(/\s+/g, '-')
}

// 旧 Hexo 的标签/分类 slug：保留大小写，空格与点号变成连字符。
function hexoSlug(value) {
  return value.replace(/[^A-Za-z0-9一-鿿]+/g, '-').replace(/^-+|-+$/g, '')
}

const posts = []
const categories = new Set()
const tags = new Set()
for (const name of readdirSync(content).filter((file) => file.endsWith('.md'))) {
  const data = frontMatter(readFileSync(join(content, name), 'utf8'))
  if (data.draft === 'true') continue
  const slug = name.replace(/\.md$/, '')
  const [year, month, day] = String(data.pubDate).split('-')
  posts.push({ slug, year, month, day })
  if (data.category) categories.add(data.category)
  for (const tag of Array.isArray(data.tags) ? data.tags : []) tags.add(tag)
}

for (const post of posts) {
  redirects.set(`${post.year}/${post.month}/${post.day}/${post.slug}`, `posts/${post.slug}`)
}
redirects.set('archives', 'posts')
for (const post of posts) {
  redirects.set(`archives/${post.year}`, 'posts')
  redirects.set(`archives/${post.year}/${post.month}`, 'posts')
}
redirects.set('page/2', 'posts/page/2')
redirects.set('categories', 'posts/category')
redirects.set('tags', 'posts/tag')
for (const category of categories) {
  redirects.set(`categories/${hexoSlug(category)}`, `posts/category/${taxonomySlug(category)}`)
}
for (const tag of tags) {
  redirects.set(`tags/${hexoSlug(tag)}`, `posts/tag/${taxonomySlug(tag)}`)
}

function redirectPage(target) {
  const url = encodeURI(`${base}/${target}/`)
  const absolute = `${site}${url}`
  return `<!doctype html>
<html lang="zh">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url=${url}">
<link rel="canonical" href="${absolute}">
<title>跳转中…</title>
<style>body{font-family:system-ui,sans-serif;max-width:40rem;margin:20vh auto;padding:0 1.5rem;color:#171717}a{color:#2563eb}</style>
</head>
<body>
<p>这个地址已经搬家，正在前往 <a href="${url}">${absolute}</a>。</p>
</body>
</html>`
}

for (const [from, to] of redirects) {
  const dir = join(dist, from)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'index.html'), redirectPage(to))
}

// sitemap 只收录真实页面，不含跳转页。
const redirectDirs = new Set([...redirects.keys()])
const urls = []
function walk(dir, rel = '') {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const next = rel ? `${rel}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      walk(join(dir, entry.name), next)
    } else if (entry.name === 'index.html') {
      const path = rel
      if (redirectDirs.has(path)) continue
      if (path.startsWith('404')) continue
      const loc = path === '' ? `${base}/` : `${base}/${path}/`
      urls.push({ loc })
    }
  }
}
walk(dist)
urls.sort((a, b) => a.loc.localeCompare(b.loc))

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(({ loc }) => `  <url>\n    <loc>${site}${encodeURI(loc)}</loc>\n  </url>`).join('\n')}
</urlset>
`
writeFileSync(join(dist, 'sitemap.xml'), xml)
console.log(`redirects: ${redirects.size}, sitemap: ${urls.length} urls`)
