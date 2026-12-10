// 把 dist/ 镜像到仓库根目录（GitHub Pages 从根目录发布）。
// 用法：bun tools/publish.mjs
import { cpSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const dist = resolve(here, '..', 'dist')
const root = resolve(here, '..', '..')

// 根目录里不许动的：版本库、源码、说明、设计文档、编辑器与工具配置
const KEEP = new Set([
  '.git',
  '.gitignore',
  '.superpowers',
  '.claude',
  '.github',
  '.vscode',
  'README.md',
  'AGENTS.md',
  'astro-src',
  'docs',
])

function prune(dir, relDir) {
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const rel = relDir ? `${relDir}/${name.name}` : name.name
    if (!relDir && KEEP.has(name.name)) continue
    const target = join(dist, rel)
    let exists = false
    try {
      exists = readdirSync(dirname(target)).includes(name.name)
    } catch {
      exists = false
    }
    if (!exists) {
      rmSync(join(dir, name.name), { recursive: true, force: true })
      console.log('removed', rel)
    } else if (name.isDirectory()) {
      prune(join(dir, name.name), rel)
    }
  }
}

prune(root, '')
cpSync(dist, root, { recursive: true })
console.log('published', relative(root, dist), '->', root)
