// 构建前把简体内容机械转换为繁體，写入 gitignore 的 zh-tw 目录。
// 用法：bun tools/translate-zh-tw.mjs
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as OpenCC from 'opencc-js'

const here = dirname(fileURLToPath(import.meta.url))
const content = resolve(here, '../src/content')
const converter = OpenCC.Converter({ from: 'cn', to: 'twp' })

// 行内代码里的中文保持原样，避免改动示例与命令。
function convertText(text) {
  return text
    .split(/(`[^`]*`)/)
    .map((part, index) => (index % 2 === 1 ? part : converter(part)))
    .join('')
}

// 代码块内的中文同样保持原样，跨行状态机跟踪围栏。
function convertBody(body) {
  let inside = false
  return body
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        inside = !inside
        return line
      }
      return inside ? line : convertText(line)
    })
    .join('\n')
}

function convertMarkdown(raw) {
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(raw)
  if (!match) return convertBody(raw)
  // 图片路径是文件系统里的真实名字，转成繁体就指不到了，先占位再还原。
  const guarded = []
  const placeholder = match[1].replace(/^(\s*photo:\s*)(.+)$/gm, (_, prefix, path) => {
    guarded.push(path)
    return `${prefix}@@PHOTO${guarded.length - 1}@@`
  })
  let frontMatter = converter(placeholder)
  frontMatter = frontMatter.replace(/@@PHOTO(\d+)@@/g, (_, index) => guarded[Number(index)])
  const body = raw.slice(match[0].length)
  return `---\n${frontMatter}\n---\n${convertBody(body)}`
}

function convertTree(kind) {
  const source = join(content, kind, 'zh')
  const target = join(content, kind, 'zh-tw')
  let count = 0
  rmSync(target, { recursive: true, force: true })
  mkdirSync(target, { recursive: true })
  for (const name of readdirSync(source)) {
    if (!/\.(md|mdx)$/.test(name)) continue
    const raw = readFileSync(join(source, name), 'utf8')
    writeFileSync(join(target, name), convertMarkdown(raw))
    count += 1
  }
  return count
}

let total = 0
total += convertTree('blog')
total += convertTree('photos')
total += convertTree('pages')
console.log(`converted ${total} files to zh-tw`)
