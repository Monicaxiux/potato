import { execFile } from 'node:child_process'
import { access, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { parse } from 'yaml'

const exec = promisify(execFile)
const repository = process.env.STUDIO_REPO || fileURLToPath(new URL('../../../', import.meta.url))
const postsDir = 'astro-src/src/content/blog/zh/'
const remoteMain = 'refs/remotes/origin/main'
const bun = process.versions.bun ? process.execPath : 'bun'
const env = {
  ...process.env,
  GIT_TERMINAL_PROMPT: '0',
  // 与现有 ship.sh 使用同一发布身份，后台服务不等待交互式密码。
  GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND || 'ssh -o BatchMode=yes -o ConnectTimeout=15 -o IdentitiesOnly=yes -i ~/.ssh/id_ed25519_github_monicaxiux',
}

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status })
}

async function run(cwd, program, args, label = 'Git 操作') {
  try {
    const { stdout } = await exec(program, args, { cwd, env, timeout: 300000, maxBuffer: 8 * 1024 * 1024 })
    return stdout.trim()
  } catch (error) {
    const details = (error.stderr || error.stdout || error.code?.toString() || '')
      .replace(/(https?:\/\/)[^\s/]+@/gi, '$1').trim().slice(-1800)
    fail(`${label}失败。\n${details}`, 502)
  }
}

function articleFields(article) {
  const { title, body, slug = '', category = '', tags = [], date = '', description = '' } = article || {}
  if (![title, body, slug, category, date, description].every(v => typeof v === 'string') ||
      !Array.isArray(tags) || tags.some(t => typeof t !== 'string')) fail('文章字段格式有误。')
  if (!title.trim() || !body.trim()) fail('请填写文章标题和正文。')
  const name = (slug.trim() || title.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')).normalize('NFC').toLowerCase()
  if (!/^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u.test(name) || Buffer.byteLength(name) > 240 ||
      ['index', 'page', 'tag', 'category'].includes(name)) fail('请填写可用的文章网址，只使用文字、数字和连字符，避开站点保留名称。')
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toJSON()?.slice(0, 10) !== date)) fail('请填写有效的发布日期。')
  const cleanTags = [...new Set(tags.map(tag => tag.trim()).filter(Boolean))]
  const section = category.trim() || '折腾'
  for (const term of [section, ...cleanTags]) {
    // 这些字段也用作静态页面的目录名及旧站跳转。
    if (!/[\p{L}\p{N}]/u.test(term) || /[\\/\x00-\x1f%#?"<>&]/u.test(term) || Buffer.byteLength(term) > 180)
      fail('分类和标签需要包含文字或数字，请移除斜线、引号及网址特殊字符。')
  }
  return {
    slug: name, date,
    markdown(day) {
      const tagLines = cleanTags.length ? '\n' + cleanTags.map(tag => '  - ' + JSON.stringify(tag)).join('\n') : ' []'
      return `---\ntitle: ${JSON.stringify(title.trim())}\ndescription: ${JSON.stringify(description.trim())}\npubDate: ${day}\ncategory: ${JSON.stringify(section)}\ntags:${tagLines}\n---\n\n${body.trimEnd()}\n`
    },
  }
}

async function existingText(path) {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

const repoGit = args => run(repository, 'git', args)

let fetchingMain
export function fetchMain() {
  fetchingMain ??= repoGit(['fetch', '--no-tags', 'origin', `refs/heads/main:${remoteMain}`])
    .then(() => repoGit(['rev-parse', remoteMain]))
    .finally(() => { fetchingMain = undefined })
  return fetchingMain
}

async function trackedPosts(git, ref) {
  const tree = await git(['ls-tree', '-r', '-z', ref, '--', postsDir])
  return tree.split('\0').flatMap(line => {
    const entry = /^100(?:644|755) blob ([a-f0-9]+)\t(.+\.mdx?)$/u.exec(line)
    return entry ? [{ path: entry[2], blob: entry[1] }] : []
  })
}

function metadata(raw) {
  const block = /^(?:\uFEFF)?---[ \t]*\r?\n([\s\S]*?)(?:^|\n)---[ \t]*(?:\r?\n|$)/.exec(raw)
  return block ? (parse(block[1]) ?? {}) : {}
}

let cachedPosts
export async function listPosts() {
  const ref = await repoGit(['rev-parse', remoteMain])
  if (cachedPosts?.ref !== ref) {
    const pending = readPosts(ref).catch(error => {
      if (cachedPosts?.pending === pending) cachedPosts = undefined
      throw error
    })
    cachedPosts = { ref, pending }
  }
  return cachedPosts.pending
}

async function readPosts(ref) {
  const posts = await trackedPosts(repoGit, ref)
  for (const post of posts) {
    const data = metadata(await repoGit(['show', post.blob]))
    post.title = typeof data.title === 'string' ? data.title : post.path.slice(postsDir.length)
    post.date = String(data.pubDate ?? '').slice(0, 10)
    post.draft = data.draft === true
  }
  return posts.filter(post => !post.draft).sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title, 'zh-CN'))
}

async function withWorktree(update) {
  const ref = await fetchMain()
  const dir = await mkdtemp(join(tmpdir(), 'potato-publish-'))
  const git = args => run(dir, 'git', args)
  let attached = false
  try {
    await repoGit(['worktree', 'add', '--detach', dir, ref])
    attached = true
    return await update(dir, git)
  } finally {
    if (attached) await repoGit(['worktree', 'remove', '--force', dir])
    else await rm(dir, { recursive: true, force: true })
  }
}

async function ship(dir, git, post, message, checkBuild) {
  const src = join(dir, 'astro-src')
  await run(src, bun, ['install', '--frozen-lockfile', '--ignore-scripts'], '安装构建依赖')
  await run(src, bun, ['run', 'build'], '博客构建')
  await checkBuild?.(join(src, 'dist'))
  await run(src, bun, ['tools/publish.mjs'], '生成站点文件')
  const generated = await readdir(join(src, 'dist'))
  // 该年份最后一篇文章删除后，旧版日期跳转目录可能整体消失。
  const removed = await git(['diff', '--diff-filter=D', '--name-only', '-z'])
  const legacy = removed.split('\0').filter(path => /^\d{4}\/\d{2}\/\d{2}\/[^/]+\/index\.html$/.test(path))
  await git(['--literal-pathspecs', 'add', '-A', '--', post, ...generated, ...legacy])
  await git(['-c', 'user.name=破忒头', '-c', 'user.email=1336472689@qq.com', 'commit', '-m', message])
  const commit = await git(['rev-parse', 'HEAD'])
  await run(dir, 'git', ['push', 'origin', 'HEAD:refs/heads/main'], '推送至 main')
  return commit
}

export async function publish(article) {
  const { slug, date, markdown } = articleFields(article)
  return withWorktree(async (dir, git) => {
    const src = join(dir, 'astro-src')
    const post = `${postsDir}${slug}.md`
    const previous = await existingText(join(dir, post))
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
    const day = date || previous?.match(/^pubDate: (\d{4}-\d{2}-\d{2})$/m)?.[1] || today
    const content = markdown(day)
    const site = JSON.parse(await readFile(join(src, 'site.json'), 'utf8'))
    const url = new URL(`${site.base.replace(/\/+$/, '')}/posts/${encodeURIComponent(slug)}/`, site.url).href
    if (previous === content) return { url, commit: await git(['log', '-1', '--format=%H', '--', post]) }
    if (previous !== undefined || await existingText(join(dir, post + 'x')) !== undefined)
      fail('这个文章网址已有文章，请换一个网址后发布。', 409)
    await writeFile(join(dir, post), content, { flag: 'wx' })
    const commit = await ship(dir, git, post, `post: ${article.title.trim()}`, dist =>
      access(join(dist, 'posts', slug, 'index.html')),
    )
    return { url, commit }
  })
}

export async function deletePost(selection) {
  const { path, blob } = selection ?? {}
  if (typeof path !== 'string' || !path.startsWith(postsDir) || typeof blob !== 'string' || !/^[a-f0-9]{40}$/.test(blob))
    fail('请选择文章列表中的一篇文章。')
  return withWorktree(async (dir, git) => {
    const post = (await trackedPosts(git, 'HEAD')).find(entry => entry.path === path)
    if (!post) fail('这篇文章已不存在，请刷新文章列表。', 404)
    if (post.blob !== blob) fail('这篇文章已有更新，请刷新列表后重新确认。', 409)
    const raw = await git(['show', post.blob])
    const data = metadata(raw)
    if (data.draft === true) fail('这篇文章目前是草稿，请刷新文章列表。', 409)
    await rm(join(dir, post.path))
    const commit = await ship(dir, git, post.path, `post: 删除 ${data.title || post.path.slice(postsDir.length)}`)
    return { commit }
  })
}
