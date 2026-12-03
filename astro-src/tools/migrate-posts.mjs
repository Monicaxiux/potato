// 一次性迁移：Hexo Markdown → Astro 内容集合。
// 用法：bun tools/migrate-posts.mjs
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const source = resolve(here, '../../blog-src/source/_posts')
const target = resolve(here, '../src/content/blog/zh')

function parseFrontMatter(raw) {
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(raw)
  if (!match) throw new Error('missing front matter')
  const lines = match[1].split('\n')
  const data = {}
  let current = null
  for (const line of lines) {
    const listItem = /^\s+-\s+(.*)$/.exec(line)
    if (listItem && current) {
      data[current].push(listItem[1].trim())
      continue
    }
    const pair = /^([\w-]+):\s*(.*)$/.exec(line)
    if (!pair) continue
    const [, key, value] = pair
    if (value === '') {
      data[key] = []
      current = key
    } else {
      data[key] = value.trim()
      current = null
    }
  }
  return { data, body: raw.slice(match[0].length) }
}

function quote(value) {
  return JSON.stringify(String(value))
}

function dateOnly(value) {
  return String(value).slice(0, 10)
}

mkdirSync(target, { recursive: true })

for (const name of readdirSync(source).filter((file) => file.endsWith('.md'))) {
  const raw = readFileSync(join(source, name), 'utf8')
  const { data, body } = parseFrontMatter(raw)
  const tags = Array.isArray(data.tags) ? data.tags : []
  const category = Array.isArray(data.categories) ? data.categories[0] : data.categories
  const lines = [
    '---',
    `title: ${quote(data.title)}`,
    `description: ${quote(data.description ?? '')}`,
    `pubDate: ${dateOnly(data.date)}`,
  ]
  if (data.updated) lines.push(`updatedDate: ${dateOnly(data.updated)}`)
  if (category) lines.push(`category: ${quote(category)}`)
  if (tags.length) {
    lines.push('tags:')
    for (const tag of tags) lines.push(`  - ${quote(tag)}`)
  }
  lines.push('---', '')
  const cleaned = body.replace(/<!--\s*more\s*-->\s*/g, '')
  writeFileSync(join(target, name), `${lines.join('\n')}\n${cleaned.trimStart()}`)
  console.log('migrated', name)
}
