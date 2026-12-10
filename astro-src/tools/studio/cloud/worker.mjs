import { Marked } from 'marked'
import { parseDocument } from 'yaml'
import { allowed } from './access.mjs'
import { commitFiles, createBlob, fail, photosDirectory, postsDirectory, readHead, readPaths, readSources, readTree } from './github.mjs'

const markdown = new Marked({ gfm: true, renderer: { html: () => '' } })
const blog = 'https://monicaxiux.github.io/potato/'
const reserved = ['index', 'page', 'tag', 'category']
const photoAssetsDirectory = 'astro-src/src/assets/photos/'
const frontmatter = /^(?:\uFEFF)?---[ \t]*\r?\n([\s\S]*?)(?:^|\n)---[ \t]*(?:\r?\n|$)/
const termKey = name => name.trim().toLocaleLowerCase().replace(/[\\/]+/g, '-').replace(/\s+/g, '-')
let postsCache

function requiredName(value) {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!/[\p{L}\p{N}]/u.test(name) || /[\\/\x00-\x1f%#?"<>&]/u.test(name) || new TextEncoder().encode(name).byteLength > 180)
    fail('名称须包含文字或数字，且不能含有斜线、引号或网址特殊字符。')
  return name
}

function parsePost(file) {
  const block = frontmatter.exec(file.raw)
  const document = block ? parseDocument(block[1]) : undefined
  const data = document?.toJS() ?? {}
  return {
    ...file, block, draft: data.draft === true,
    title: typeof data.title === 'string' ? data.title : file.path.slice(postsDirectory.length),
    date: String(data.pubDate ?? '').slice(0, 10),
    tags: Array.isArray(data.tags) ? data.tags.filter(tag => typeof tag === 'string' && tag.trim()) : [],
  }
}

async function currentPosts(token) {
  const head = await readHead(token)
  if (postsCache?.head !== head) {
    const tree = await readTree(token, head)
    const posts = (await readSources(token, tree)).map(parsePost)
    const photoTree = await readTree(token, head, photosDirectory)
    const photos = (await readSources(token, photoTree)).map(file => {
      const data = parseDocument(/^(?:\uFEFF)?---[ \t]*\r?\n([\s\S]*?)(?:^|\n)---[ \t]*(?:\r?\n|$)/.exec(file.raw)?.[1] ?? '')?.toJS() ?? {}
      return {
        ...file,
        title: typeof data.title === 'string' ? data.title : file.path.slice(photosDirectory.length),
        description: typeof data.description === 'string' ? data.description : '',
        takenAt: String(data.takenAt ?? '').slice(0, 16).replace('T', ' '),
        photo: typeof data.photo === 'string' ? data.photo : '',
        draft: data.draft === true,
      }
    }).filter(item => !item.draft)
    postsCache = { ...tree, posts, photos }
  }
  return postsCache
}

function publishedPosts(state) {
  return state.posts.filter(post => !post.draft)
    .map(({ path, sha, title, date, tags }) => ({ path, blob: sha, title, date, tags }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title, 'zh-CN'))
}

function termsOf(post) {
  return post.tags
}

export async function snapshot(token) {
  const state = await currentPosts(token)
  return { posts: publishedPosts(state), photos: publishedPhotos(state), head: state.head }
}

function publishedPhotos(state) {
  return state.photos
    .map(({ path, sha, title, description, takenAt, photo }) => ({ path, blob: sha, title, description, takenAt, photo }))
    .sort((a, b) => b.takenAt.localeCompare(a.takenAt))
}

async function listTerms(env, posts) {
  const saved = await env.DB.prepare('SELECT kind, term_key, name FROM studio_terms').all()
  return Object.fromEntries(['tags'].map(kind => {
    const entries = new Map()
    for (const post of posts) {
      for (const [key, name] of new Map(termsOf(post).map(name => [termKey(name), name]))) {
        const term = entries.get(key) ?? { name, count: 0 }
        term.count += 1
        entries.set(key, term)
      }
    }
    for (const term of saved.results) {
      if (term.kind === kind && !entries.has(term.term_key)) entries.set(term.term_key, { name: term.name, count: 0 })
    }
    return [kind, [...entries.values()].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))]
  }))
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

function articleInput(data) {
  const { title, body, description, tags = [] } = data ?? {}
  if (![title, body].every(value => typeof value === 'string') || !title.trim() || !body.trim() || !Array.isArray(tags))
    fail('请填写文章标题与正文。')
  const name = [...title.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')]
    .slice(0, 56).join('').replace(/-$/, '')
  const keywords = [...new Map(tags.filter(tag => typeof tag === 'string' && tag.trim()).map(requiredName).map(tag => [termKey(tag), tag])).values()]
  if (!keywords.length) fail('请至少填写一个标签。')
  const tagsLine = '\n' + keywords.map(tag => '  - ' + JSON.stringify(tag)).join('\n')
  return {
    slug: reserved.includes(name) ? 'post-' + name : name || 'post',
    markdown: date => {
      const summary = typeof description === 'string' && description.trim() ? description.trim() : summarize(body)
      return `---\ntitle: ${JSON.stringify(title.trim())}\ndescription: ${JSON.stringify(summary)}\npubDate: ${date}\ntags:${tagsLine}\n---\n\n${body.trimEnd()}\n`
    },
    title: title.trim(),
  }
}

async function publishArticle(data, token) {
  const article = articleInput(data)
  const state = await currentPosts(token)
  const names = new Set(state.entries.map(entry => entry.path.slice(postsDirectory.length).replace(/\.mdx?$/, '').normalize('NFC').toLowerCase()))
  const url = name => blog + 'posts/' + encodeURIComponent(name) + '/'
  for (const post of state.posts) {
    const name = post.path.slice(postsDirectory.length).replace(/\.md$/, '')
    const base = article.slug
    if (name !== base && !(name.startsWith(base + '-') && /^\d+$/.test(name.slice(base.length + 1)))) continue
    if (post.date && post.raw === article.markdown(post.date)) return { url: url(name), commit: state.head }
  }
  let name = article.slug
  for (let number = 2; names.has(name); number++) name = article.slug + '-' + number
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
  const commit = await commitFiles(token, state, [{
    path: postsDirectory + name + '.md', mode: '100644', type: 'blob', content: article.markdown(today),
  }], 'post: ' + article.title)
  return { url: url(name), commit }
}

async function deleteArticle(data, token) {
  const state = await currentPosts(token)
  const item = state.posts.find(post => !post.draft && post.path === data?.path)
  if (!item) return { commit: state.head }
  if (item.sha !== data.blob) fail('文章内容已有更新，请刷新后重新确认。', 409)
  const commit = await commitFiles(token, state, [{
    path: item.path, mode: item.mode, type: 'blob', sha: null,
  }], 'post: 删除 ' + item.title)
  return { commit }
}

function selectedTerm(data) {
  const { kind, name, count } = data ?? {}
  if (kind !== 'tags' || typeof name !== 'string' || !name.trim()) fail('请选择标签。')
  return { kind, name: name.trim(), count, key: termKey(name) }
}

async function removeTerm(data, token) {
  const { kind, name, count, key } = selectedTerm(data)
  const state = await currentPosts(token)
  const matches = value => termKey(value) === key
  const affected = state.posts.filter(post => !post.draft && termsOf(post).some(matches))
  if (!affected.length) return { commit: null }
  if (affected.length !== count) fail('关联文章数量已变化，请刷新列表后重试。', 409)
  const updates = affected.map(post => {
    const document = parseDocument(post.block[1])
    for (let index = post.tags.length - 1; index >= 0; index--) {
      if (matches(post.tags[index])) document.deleteIn(['tags', index])
    }
    return { path: post.path, mode: post.mode, type: 'blob',
      content: `---\n${document.toString({ lineWidth: 0 }).trimEnd()}\n---\n${post.raw.slice(post.block[0].length)}` }
  })
  return { commit: await commitFiles(token, state, updates, `post: 删除标签 ${name}`) }
}

function takenAtValue(value) {
  const trimmed = typeof value === 'string' ? value.trim() : ''
  if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(trimmed)) fail('请填写有效的拍摄时间。')
  const date = new Date(trimmed.length === 10 ? trimmed + 'T00:00' : trimmed)
  if (Number.isNaN(date.valueOf())) fail('请填写有效的拍摄时间。')
  // 保留原样的本地时间，不做时区换算。
  return trimmed.length === 10 ? trimmed + 'T00:00' : trimmed
}

// 照片：二进制先建 blob，元信息写 Markdown，两者在同一次提交里。
async function photograph(data, token) {
  const { title, description = '', takenAt = '', dataUrl = '' } = data ?? {}
  if (![title, description, takenAt, dataUrl].every(value => typeof value === 'string') || !title.trim())
    fail('请填写照片标题，并选择一张图片。')
  const stamp = takenAtValue(takenAt)
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
  if (!match) fail('请选择一张 JPEG、PNG 或 WebP 图片。')
  const binary = match[2]
  if (!binary) fail('图片内容为空，请重新选择。')
  const extension = match[1] === 'jpeg' ? 'jpg' : match[1]
  const base = [...title.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')]
    .slice(0, 56).join('').replace(/-$/, '') || 'photo'

  const state = await currentPosts(token)
  const paths = await readPaths(token, state.head)
  const taken = new Set(paths.filter(path => path.startsWith(photosDirectory) && /\.mdx?$/.test(path))
    .map(path => path.slice(photosDirectory.length).replace(/\.mdx?$/, '').normalize('NFC').toLowerCase()))
  let slug = base
  for (let number = 2; taken.has(slug); number += 1) slug = base + '-' + number

  const assetPath = photoAssetsDirectory + slug + '.' + extension
  const photoPath = photosDirectory + slug + '.md'
  const blob = await createBlob(token, binary, 'base64')
  const markdown = '---\ntitle: ' + JSON.stringify(title.trim()) +
    '\ndescription: ' + JSON.stringify(description.trim()) +
    '\ntakenAt: ' + stamp +
    '\nphoto: "../../../assets/photos/' + slug + '.' + extension + '"\n---\n\n'
  const commit = await commitFiles(token, state, [
    { path: photoPath, mode: '100644', type: 'blob', content: markdown },
    { path: assetPath, mode: '100644', type: 'blob', sha: blob },
  ], 'photo: ' + title.trim())
  return { commit, path: photoPath }
}

// 删照片：Markdown 和图片一起删，免得留下没人引用的孤图。
async function deletePhoto(data, token) {
  const state = await currentPosts(token)
  const item = state.photos.find(photo => photo.path === data?.path)
  if (!item) return { commit: state.head }
  if (item.sha !== data.blob) fail('照片内容已有更新，请刷新后重试。', 409)
  const changes = [{ path: item.path, mode: item.mode, type: 'blob', sha: null }]
  const assetMatch = /^"\.\.\/\.\.\/\.\.\/(assets\/photos\/.+)"$/.exec(item.photo.trim())
  if (assetMatch) changes.push({ path: 'astro-src/src/' + assetMatch[1], mode: '100644', type: 'blob', sha: null })
  const commit = await commitFiles(token, state, changes, 'photo: 删除 ' + (item.title || item.path.slice(photosDirectory.length)))
  return { commit }
}

const mutations = {
  'publish': publishArticle,
  'delete-photo': deletePhoto,
  'photograph': photograph,
  'delete': deleteArticle,
  'delete-term': removeTerm,
}

export async function runMutation(action, data, token) {
  if (!Object.hasOwn(mutations, action)) fail('未知操作。')
  return mutations[action](data, token)
}

function snapshotData(env) {
  return env.DB.prepare('SELECT data FROM studio_snapshot WHERE id = 1').first()
}

// 旧快照只存了文章数组，读出时两种形状都要认。
function splitSnapshot(data) {
  const parsed = JSON.parse(data)
  return Array.isArray(parsed) ? { posts: parsed, photos: [] } : { posts: parsed.posts ?? [], photos: parsed.photos ?? [] }
}

async function localPosts(env) {
  const row = await snapshotData(env)
  if (!row) fail('文章列表正在初始化，请稍候刷新。', 503)
  return splitSnapshot(row.data).posts
}

async function localPhotos(env) {
  const row = await snapshotData(env)
  if (!row) fail('照片列表正在初始化，请稍候刷新。', 503)
  return splitSnapshot(row.data).photos
}

async function createTerm(data, env, posts) {
  const { kind, name, key } = selectedTerm(data)
  const normalized = requiredName(name)
  const terms = await listTerms(env, posts)
  const existing = terms[kind].find(term => termKey(term.name) === key)
  if (existing) return { name: existing.name, terms }
  await env.DB.prepare('INSERT OR IGNORE INTO studio_terms (kind, term_key, name) VALUES (?, ?, ?)').bind(kind, key, normalized).run()
  return { name: normalized, terms: await listTerms(env, posts) }
}

async function queue(action, data, env, posts) {
  if (action === 'publish') articleInput(data)
  if (action === 'photograph') {
    const { title, takenAt, dataUrl } = data ?? {}
    if (typeof title !== 'string' || !title.trim()) fail('请填写照片标题。')
    takenAtValue(takenAt)
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(typeof dataUrl === 'string' ? dataUrl : '')) fail('请选择一张图片。')
  }
  if (action === 'delete') {
    const post = posts.find(item => item.path === data?.path && item.blob === data.blob)
    if (!post) fail('文章已更新或不存在，请刷新列表。', 409)
  }
  if (action === 'delete-term') {
    const { kind, key, count } = selectedTerm(data)
    const catalog = await listTerms(env, posts)
    const found = catalog[kind].find(term => termKey(term.name) === key)
    if (!found || found.count !== count) fail('标签已更新，请刷新列表。', 409)
    if (!count) {
      await env.DB.prepare('DELETE FROM studio_terms WHERE kind = ? AND term_key = ?').bind(kind, key).run()
      return { commit: null, terms: await listTerms(env, posts) }
    }
  }
  const id = crypto.randomUUID()
  const result = await env.DB.prepare("INSERT OR IGNORE INTO studio_jobs (id, action, payload) VALUES (?, ?, ?)")
    .bind(id, action, JSON.stringify(data)).run()
  if (!result.meta.changes) fail('前一项变更正在等待发布，请稍后再试。', 409)
  return { queued: id }
}

async function jobResult(id, env) {
  const job = await env.DB.prepare('SELECT status, action, result FROM studio_jobs WHERE id = ?').bind(id).first()
  if (!job) fail('任务已不存在，请刷新页面。', 404)
  if (job.status === 'pending') return { pending: true }
  const result = JSON.parse(job.result)
  if (job.status === 'failed') fail(result.error, 409)
  if (job.action === 'delete-term') result.terms = await listTerms(env, await localPosts(env))
  return result
}

async function readJSON(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) fail('请使用 JSON 提交。', 415)
  const text = await request.text()
  if (new TextEncoder().encode(text).byteLength > 2_097_152) fail('文章超过 2 MB。', 413)
  try {
    return JSON.parse(text)
  } catch {
    fail('请求格式错误。')
  }
}

async function relay(request, env) {
  const received = request.headers.get('Authorization') ?? ''
  const expected = 'Bearer ' + env.RUNNER_SECRET
  if (!env.RUNNER_SECRET || received.length !== expected.length) return new Response('Unauthorized', { status: 403 })
  let difference = 0
  for (let index = 0; index < expected.length; index++) difference |= received.charCodeAt(index) ^ expected.charCodeAt(index)
  if (difference) return new Response('Unauthorized', { status: 403 })

  if (request.method === 'GET') {
    const job = await env.DB.prepare("SELECT id, action, payload FROM studio_jobs WHERE status = 'pending'").first()
    const state = await env.DB.prepare('SELECT head FROM studio_snapshot WHERE id = 1').first()
    return Response.json({ job, head: state?.head })
  }
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  const { posts, photos, head, id, status, result } = await readJSON(request)
  if (!Array.isArray(posts) || !/^[a-f0-9]{40}$/.test(head) || !['done', 'failed'].includes(status)) fail('队列结果不完整。')
  const writes = [env.DB.prepare('INSERT OR REPLACE INTO studio_snapshot (id, data, head) VALUES (1, ?, ?)').bind(JSON.stringify({ posts, photos: photos ?? [] }), head)]
  if (id) {
    const job = await env.DB.prepare("SELECT action, payload FROM studio_jobs WHERE id = ? AND status = 'pending'").bind(id).first()
    if (job?.action === 'delete-term' && status === 'done') {
      const { kind, key } = selectedTerm(JSON.parse(job.payload))
      writes.push(env.DB.prepare('DELETE FROM studio_terms WHERE kind = ? AND term_key = ?').bind(kind, key))
    }
    writes.push(env.DB.prepare("UPDATE studio_jobs SET result = ?, status = ? WHERE id = ? AND status = 'pending'")
      .bind(JSON.stringify(result), status, id))
  }
  await env.DB.batch(writes)
  return Response.json({ ok: true })
}

export default {
  async fetch(request, env) {
    const { pathname, origin } = new URL(request.url)
    if (pathname === '/api/runner') {
      try {
        return await relay(request, env)
      } catch (error) {
        return Response.json({ error: '队列请求失败。' }, { status: error.status || 500 })
      }
    }
    if (!env.ACCESS_EMAIL || !await allowed(request, env)) return new Response('需要通过 Cloudflare Access 登录。', { status: 403 })
    const blogOrigin = new URL(blog).origin
    const headers = {
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': `default-src 'none'; script-src 'self'; style-src 'self' ${blogOrigin} 'unsafe-inline'; font-src 'self' ${blogOrigin} data:; img-src 'self' data: https:; connect-src 'self'; frame-src 'self' about:; frame-ancestors 'none'; form-action 'none'; base-uri 'none'`,
    }
    const json = (body, status = 200) => Response.json(body, { status, headers })
    try {
      if (!pathname.startsWith('/api/')) {
        const asset = await env.ASSETS.fetch(request)
        const secured = new Response(asset.body, asset)
        for (const [name, value] of Object.entries(headers)) secured.headers.set(name, value)
        return secured
      }
      if (pathname === '/api/posts' && request.method === 'GET') {
        const posts = await localPosts(env)
        return json({ posts, terms: await listTerms(env, posts) })
      }
      if (pathname === '/api/photos' && request.method === 'GET') {
        return json({ photos: await localPhotos(env) })
      }
      if (request.method === 'GET' && /^\/api\/jobs\/[a-f0-9-]{36}$/.test(pathname))
        return json(await jobResult(pathname.split('/').at(-1), env))
      if (request.method !== 'POST') return json({ error: '请求方式不支持。' }, 405)
      if (request.headers.get('origin') !== origin) return json({ error: '请通过工作台提交。' }, 403)
      const data = await readJSON(request)
      if (pathname === '/api/preview') {
        if (typeof data?.body !== 'string') fail('缺少正文。')
        return json({ html: markdown.parse(data.body), stylesheet: env.BLOG_STYLESHEET })
      }
      if (pathname === '/api/create-term') return json(await createTerm(data, env, await localPosts(env)))
      const action = pathname.slice('/api/'.length)
      if (Object.hasOwn(mutations, action)) return json(await queue(action, data, env, await localPosts(env)))
      return json({ error: '页面不存在。' }, 404)
    } catch (error) {
      if (!error.status) console.error(error.name)
      return json({ error: error.status ? error.message : '操作失败，请稍后重试。' }, error.status || 500)
    }
  },
}
