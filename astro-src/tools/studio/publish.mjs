import { execFile } from 'node:child_process'
import { access, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { parseDocument } from 'yaml'

const exec = promisify(execFile)
const repository = process.env.STUDIO_REPO || fileURLToPath(new URL('../../../', import.meta.url))
const postsDir = 'astro-src/src/content/blog/zh/'
const photosDir = 'astro-src/src/content/photos/zh/'
const photoAssetsDir = 'astro-src/src/assets/photos/'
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

// 摘要不再手填：取正文第一段纯文本，去掉 Markdown 标记后截断。
function summarize(body) {
  const paragraph = body.split(/\n\s*\n/).map(line => line.trim()).find(line => line && !/^[#>`\-*|!\[]/.test(line)) || body.trim()
  const text = paragraph
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_~`#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return [...text].slice(0, 80).join('')
}

function articleFields(article) {
  const { title, body, slug = '', tags = [], date = '', description } = article || {}
  if (![title, body, slug, date].every(v => typeof v === 'string') ||
      !Array.isArray(tags) || tags.some(t => typeof t !== 'string')) fail('文章字段格式有误。')
  if (!title.trim() || !body.trim()) fail('请填写文章标题和正文。')
  const explicitSlug = slug.trim().normalize('NFC').toLowerCase()
  const reserved = ['index', 'page', 'tag', 'category']
  if (explicitSlug && (!/^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u.test(explicitSlug) ||
      Buffer.byteLength(explicitSlug) > 240 || reserved.includes(explicitSlug))) fail('文章网址格式有误。')
  const derived = title.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
  const shortSlug = [...derived].slice(0, 56).join('').replace(/-$/, '')
  const automaticSlug = reserved.includes(shortSlug) ? `post-${shortSlug}` : shortSlug || 'post'
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toJSON()?.slice(0, 10) !== date)) fail('请填写有效的发布日期。')
  const cleanTags = [...new Map(tags.filter(tag => tag.trim()).map(tag => {
    const name = termName(tag)
    return [termKey(name), name]
  })).values()]
  if (!cleanTags.length) fail('请至少填写一个标签。')
  return {
    slug: explicitSlug || automaticSlug, explicitSlug, date,
    markdown(day) {
      const tagLines = '\n' + cleanTags.map(tag => '  - ' + JSON.stringify(tag)).join('\n')
      const summary = typeof description === 'string' && description.trim() ? description.trim() : summarize(body)
      return `---\ntitle: ${JSON.stringify(title.trim())}\ndescription: ${JSON.stringify(summary)}\npubDate: ${day}\ntags:${tagLines}\n---\n\n${body.trimEnd()}\n`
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
  return trackedPostsOf(git, ref, postsDir)
}

async function trackedPostsOf(git, ref, dir) {
  const tree = await git(['ls-tree', '-r', '-z', ref, '--', dir])
  const pattern = dir === postsDir || dir === photosDir ? /^100(?:644|755) blob ([a-f0-9]+)\t(.+\.mdx?)$/u : /^100(?:644|755) blob ([a-f0-9]+)\t(.+)$/u
  return tree.split('\0').flatMap(line => {
    const entry = pattern.exec(line)
    return entry ? [{ path: entry[2], blob: entry[1] }] : []
  })
}

const frontmatter = /^(?:\uFEFF)?---[ \t]*\r?\n([\s\S]*?)(?:^|\n)---[ \t]*(?:\r?\n|$)/

function metadata(raw) {
  const block = frontmatter.exec(raw)
  return block ? (parseDocument(block[1]).toJS() ?? {}) : {}
}

// 使用与博客路由相同的标签键。
function termKey(value) {
  return value.trim().toLocaleLowerCase().replace(/[\\/]+/g, '-').replace(/\s+/g, '-')
}

function termName(value) {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!/[\p{L}\p{N}]/u.test(name) || /[\\/\x00-\x1f%#?"<>&]/u.test(name) || Buffer.byteLength(name) > 180)
    fail('名称须包含文字或数字，且不能含有斜线、引号或网址特殊字符。')
  return name
}

function termSelection(data) {
  const { kind, name } = data ?? {}
  if (kind !== 'tags') fail('请选择标签。')
  if (typeof name !== 'string' || !name.trim()) fail('请填写名称。')
  return { kind, name: name.trim() }
}

function postTerms(post) {
  return Array.isArray(post.tags) ? post.tags.filter(name => typeof name === 'string' && name.trim()) : []
}

async function termFile() {
  return join(await repoGit(['rev-parse', '--path-format=absolute', '--git-common-dir']), 'studio-terms.json')
}

async function savedTerms() {
  return JSON.parse(await existingText(await termFile()) ?? '{}')
}

async function writeTerms(terms) {
  const file = await termFile()
  const temporary = file + '.tmp'
  await writeFile(temporary, JSON.stringify(terms), { mode: 0o600 })
  await rename(temporary, file)
}

export async function listTerms(posts = undefined) {
  posts ??= await listPosts()
  const saved = await savedTerms()
  return Object.fromEntries(['tags'].map(kind => {
    const entries = new Map()
    for (const post of posts) {
      const used = new Map(postTerms(post, kind).map(name => [termKey(name), name]))
      for (const [key, name] of used) {
        const term = entries.get(key) ?? { name, count: 0 }
        term.count += 1
        entries.set(key, term)
      }
    }
    for (const name of saved[kind] ?? []) {
      const key = termKey(name)
      if (!entries.has(key)) entries.set(key, { name, count: 0 })
    }
    return [kind, [...entries.values()].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))]
  }))
}

export async function createTerm(data) {
  const { kind, name } = termSelection(data)
  termName(name)
  const terms = await listTerms()
  const existing = terms[kind].find(term => termKey(term.name) === termKey(name))
  if (existing) return { name: existing.name, terms }
  const saved = await savedTerms()
  saved[kind] = [...(saved[kind] ?? []), name]
  await writeTerms(saved)
  terms[kind].push({ name, count: 0 })
  terms[kind].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  return { name, terms }
}

let cachedPosts
export async function listPhotos() {
  const ref = await repoGit(['rev-parse', remoteMain])
  const tree = await repoGit(['ls-tree', '-r', '-z', ref, '--', photosDir])
  const entries = tree.split('\0').flatMap(line => {
    const entry = /^100(?:644|755) blob ([a-f0-9]+)\t(.+\.mdx?)$/u.exec(line)
    return entry ? [{ path: entry[2], blob: entry[1] }] : []
  })
  const photos = []
  for (const entry of entries) {
    const data = metadata(await repoGit(['show', entry.blob]))
    if (data.draft === true) continue
    photos.push({
      path: entry.path,
      blob: entry.blob,
      title: typeof data.title === 'string' ? data.title : entry.path.slice(photosDir.length),
      description: typeof data.description === 'string' ? data.description : '',
      takenAt: String(data.takenAt ?? '').slice(0, 16).replace('T', ' '),
      photo: typeof data.photo === 'string' ? data.photo : '',
    })
  }
  return photos.sort((a, b) => b.takenAt.localeCompare(a.takenAt))
}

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
    post.tags = postTerms(data)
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

async function ship(dir, git, posts, message, checkBuild) {
  const src = join(dir, 'astro-src')
  await run(src, bun, ['install', '--frozen-lockfile', '--ignore-scripts'], '安装构建依赖')
  await run(src, bun, ['run', 'build'], '博客构建')
  await checkBuild?.(join(src, 'dist'))
  await run(src, bun, ['tools/publish.mjs'], '生成站点文件')
  const generated = await readdir(join(src, 'dist'))
  // 该年份最后一篇文章删除后，旧版日期跳转目录可能整体消失。
  const removed = await git(['diff', '--diff-filter=D', '--name-only', '-z'])
  const legacy = removed.split('\0').filter(path => /^\d{4}\/\d{2}\/\d{2}\/[^/]+\/index\.html$/.test(path))
  await git(['--literal-pathspecs', 'add', '-A', '--', ...posts, ...generated, ...legacy])
  await git(['-c', 'user.name=破忒头', '-c', 'user.email=1336472689@qq.com', 'commit', '-m', message])
  const commit = await git(['rev-parse', 'HEAD'])
  await run(dir, 'git', ['push', 'origin', 'HEAD:refs/heads/main'], '推送至 main')
  await syncCheckout(commit)
  return commit
}

// 发布在临时 worktree 里完成，本机检出仍停在旧提交，根目录镜像和本机工作台样式会跟着旧下去。
// 推成功后把检出快进到同一提交；失败只提示，不影响已经完成的发布。
async function syncCheckout(commit) {
  try {
    // 只在 main 上同步：别的分支是用户自己的活儿，不去动它。
    if (await repoGit(['rev-parse', '--abbrev-ref', 'HEAD']) !== 'main') return
    if (await repoGit(['rev-parse', 'HEAD']) === commit) return
    await repoGit(['merge', '--ff-only', '--quiet', commit])
  } catch (error) {
    console.warn('已发布，但本机检出未能同步到最新提交：', error.message)
  }
}

export async function publish(article) {
  const { slug, explicitSlug, date, markdown } = articleFields(article)
  return withWorktree(async (dir, git) => {
    const src = join(dir, 'astro-src')
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
    const site = JSON.parse(await readFile(join(src, 'site.json'), 'utf8'))
    const urlFor = name => new URL(`${site.base.replace(/\/+$/, '')}/posts/${encodeURIComponent(name)}/`, site.url).href
    await mkdir(join(dir, postsDir), { recursive: true })
    const names = new Set((await readdir(join(dir, postsDir))).filter(file => /\.mdx?$/.test(file))
      .map(file => file.replace(/\.mdx?$/, '').normalize('NFC').toLowerCase()))
    const candidates = [slug]
    if (!explicitSlug) candidates.push(...[...names].filter(name => name.startsWith(slug + '-') && /^\d+$/.test(name.slice(slug.length + 1))))
    for (const name of candidates) {
      if (!names.has(name)) continue
      const post = `${postsDir}${name}.md`
      const previous = await existingText(join(dir, post))
      const day = date || previous?.match(/^pubDate: (\d{4}-\d{2}-\d{2})$/m)?.[1] || today
      if (previous === markdown(day)) return { url: urlFor(name), commit: await git(['log', '-1', '--format=%H', '--', post]) }
    }
    if (explicitSlug && names.has(slug)) fail('这个文章网址已有文章，请换一个网址后发布。', 409)
    let name = slug
    for (let index = 2; names.has(name); index += 1) name = `${slug}-${index}`
    const post = `${postsDir}${name}.md`
    await writeFile(join(dir, post), markdown(date || today), { flag: 'wx' })
    const commit = await ship(dir, git, [post], `post: ${article.title.trim()}`, dist =>
      access(join(dist, 'posts', name, 'index.html')),
    )
    return { url: urlFor(name), commit }
  })
}

export async function deleteTerm(data) {
  const { kind, name } = termSelection(data)
  if (!Number.isInteger(data.count) || data.count < 0) fail('请从列表中选择要删除的项目。')
  const key = termKey(name)
  const matches = value => typeof value === 'string' && termKey(value) === key

  const commit = await withWorktree(async (dir, git) => {
    const updated = []
    for (const post of await trackedPosts(git, 'HEAD')) {
      const file = join(dir, post.path)
      const raw = await readFile(file, 'utf8')
      const block = frontmatter.exec(raw)
      if (!block) continue
      const document = parseDocument(block[1])
      const article = document.toJS()
      if (!article || article.draft === true || !postTerms(article, kind).some(matches)) continue
      for (let index = article.tags.length - 1; index >= 0; index -= 1) {
        if (matches(article.tags[index])) document.deleteIn(['tags', index])
      }
      const yaml = document.toString({ lineWidth: 0 }).trimEnd()
      updated.push({ file, path: post.path, markdown: `---\n${yaml}\n---\n${raw.slice(block[0].length)}` })
    }
    if (updated.length !== data.count) fail('使用这个项目的文章数量已变化，请确认最新列表后重试。', 409)
    if (!updated.length) return null
    for (const post of updated) await writeFile(post.file, post.markdown)
    return ship(dir, git, updated.map(post => post.path), `post: 删除标签 ${name}`)
  })

  const saved = await savedTerms()
  const remaining = (saved[kind] ?? []).filter(item => !matches(item))
  if (remaining.length !== (saved[kind] ?? []).length) {
    saved[kind] = remaining
    await writeTerms(saved)
  }
  return { commit, terms: await listTerms() }
}

// 照片：二进制存 assets（交给 Astro 优化），元信息存 content/photos 的 Markdown。
export async function publishPhoto(photo) {
  const { title, description = '', takenAt = '', dataUrl = '', slug: rawSlug = '' } = photo || {}
  if (![title, description, takenAt, dataUrl, rawSlug].every(value => typeof value === 'string')) fail('照片字段格式有误。')
  if (!title.trim()) fail('请填写照片标题。')
  const stamp = spreadTakenAt(takenAt)
  const name = [...title.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')]
    .slice(0, 56).join('').replace(/-$/, '') || 'photo'
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
  if (!match) fail('请选择一张 JPEG、PNG 或 WebP 图片。')
  const binary = Buffer.from(match[2], 'base64')
  if (!binary.length) fail('图片内容为空，请重新选择。')
  if (binary.length > 4 * 1024 * 1024) fail('图片超过 4 MB，请压缩后再上传。')
  const extension = match[1] === 'jpeg' ? 'jpg' : match[1]

  return withWorktree(async (dir, git) => {
    const names = new Set((await readdir(join(dir, photosDir)).catch(() => [])).filter(file => /\.mdx?$/.test(file))
      .map(file => file.replace(/\.mdx?$/, '').normalize('NFC').toLowerCase()))
    let slug = name
    for (let index = 2; names.has(slug); index += 1) slug = `${name}-${index}`
    const assetPath = `${photoAssetsDir}${slug}.${extension}`
    const photoPath = `${photosDir}${slug}.md`
    await mkdir(join(dir, photoAssetsDir), { recursive: true })
    await mkdir(join(dir, photosDir), { recursive: true })
    await writeFile(join(dir, assetPath), binary)
    await writeFile(join(dir, photoPath), `---\ntitle: ${JSON.stringify(title.trim())}\ndescription: ${JSON.stringify(description.trim())}\ntakenAt: ${stamp}\nphoto: "../../../assets/photos/${slug}.${extension}"\n---\n\n`)
    const commit = await ship(dir, git, [photoPath, assetPath], `photo: ${title.trim()}`)
    return { commit, path: photoPath }
  })
}

// 拍摄时间接受 "YYYY-MM-DDTHH:mm" 或 "YYYY-MM-DD"。
function spreadTakenAt(value) {
  const trimmed = value.trim()
  if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(trimmed)) fail('请填写有效的拍摄时间。')
  const date = new Date(trimmed.length === 10 ? `${trimmed}T00:00` : trimmed)
  if (Number.isNaN(date.valueOf())) fail('请填写有效的拍摄时间。')
  // 保留原样的本地时间，不做时区换算。
  return trimmed.length === 10 ? `${trimmed}T00:00` : trimmed
}

export async function deletePhoto(selection) {
  const { path, blob } = selection ?? {}
  if (typeof path !== 'string' || !path.startsWith(photosDir) || typeof blob !== 'string' || !/^[a-f0-9]{40}$/.test(blob))
    fail('请选择照片列表中的一张照片。')
  return withWorktree(async (dir, git) => {
    const entry = (await trackedPostsOf(git, 'HEAD', photosDir)).find(item => item.path === path)
    if (!entry) fail('这张照片已不存在，请刷新列表。', 404)
    if (entry.blob !== blob) fail('这张照片已有更新，请刷新列表后重新确认。', 409)
    const raw = await git(['show', entry.blob])
    const data = metadata(raw)
    // 图片文件跟着一起删，否则会留下没人引用的孤图。
    const assetMatch = /^"\.\.\/\.\.\/\.\.\/(assets\/photos\/.+)"$/.exec(String(data.photo ?? '').trim())
    const changes = [path]
    if (assetMatch) {
      const assetPath = 'astro-src/src/' + assetMatch[1]
      if ((await trackedPostsOf(git, 'HEAD', 'astro-src/src/assets/photos/')).some(item => item.path === assetPath)) changes.push(assetPath)
    }
    for (const item of changes) await rm(join(dir, item))
    const commit = await ship(dir, git, changes, `photo: 删除 ${data.title || path.slice(photosDir.length)}`)
    return { commit }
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
    const commit = await ship(dir, git, [post.path], `post: 删除 ${data.title || post.path.slice(postsDir.length)}`)
    return { commit }
  })
}
