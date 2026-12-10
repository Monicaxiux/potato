import { readFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { markdownToHtml } from 'satteri'
import { createTerm, deletePhoto, deletePost, deleteTerm, fetchMain, listPhotos, listPosts, listTerms, publish, publishPhoto } from './publish.mjs'

const port = Number(process.env.STUDIO_PORT || 4783)
const host = `127.0.0.1:${port}`
const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/studio.js', ['studio.js', 'text/javascript']],
  ['/terms.js', ['terms.js', 'text/javascript']],
  ['/studio.css', ['studio.css', 'text/css']],
  ['/favicon.svg', ['../../public/favicon.svg', 'image/svg+xml']],
])
// Use the same stylesheet as the blog's generated pages, including its local fonts.
const blogAssets = /^\/potato\/(_astro\/(?:[\w-]+\.[\w-]+\.woff2|noise\.[\w-]+\.png))$/
const blogLayout = /href="\/potato\/(_astro\/Layout\.[\w-]+\.css)"/

// 只读：管理照片列表要用缩略图，前端拿不到仓库里的相对路径。
// 这里按需缩到 112px，别把整张原图丢给列表。
const photoFilePattern = /^\/photo-thumb\/([\w.-]+\.(?:jpg|jpeg|png|webp))$/
const thumbCache = new Map()

async function photoThumb(requested, response) {
  const cached = thumbCache.get(requested)
  if (cached) {
    response.setHeader('Content-Type', 'image/webp')
    response.setHeader('Cache-Control', 'private, max-age=300')
    response.end(cached)
    return true
  }
  const source = fileURLToPath(new URL('../../src/assets/photos/' + requested, import.meta.url))
  const info = await stat(source).catch(() => null)
  if (!info?.isFile()) return false
  const { default: sharp } = await import('sharp')
  const bytes = await sharp(source).resize(112, 112, { fit: 'cover' }).webp({ quality: 72 }).toBuffer()
  thumbCache.set(requested, bytes)
  response.setHeader('Content-Type', 'image/webp')
  response.setHeader('Cache-Control', 'private, max-age=300')
  response.end(bytes)
  return true
}

async function blogFile(path) {
  if (path === '/blog.css') {
    const home = await readFile(new URL('../../../index.html', import.meta.url), 'utf8')
    const sheet = home.match(blogLayout)?.[1]
    if (!sheet) fail(404, '找不到博客样式表。')
    return ['../../../' + sheet, 'text/css', true]
  }
  const asset = path.match(blogAssets)?.[1]
  if (asset) return ['../../../' + asset, asset.endsWith('.woff2') ? 'font/woff2' : 'image/png', true]
}

let publishing = false

async function syncPosts() {
  if (publishing) return
  try {
    await fetchMain()
    await listPosts()
  } catch (error) {
    console.warn('后台同步文章列表失败。', error.message)
  }
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}

async function readJson(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
    fail(415, '请使用 JSON 提交文章。')
  }
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 6 * 1024 * 1024) fail(413, '内容超过 6 MB，请压缩图片或缩短正文。')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    fail(400, '文章数据格式有误，请刷新后重试。')
  }
}

createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  // srcdoc inherits this policy. Article previews run in a scriptless sandbox.
  res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'self'; style-src http://${host} 'unsafe-inline'; font-src http://${host} data:; img-src http://${host} data: https:; connect-src 'self'; frame-src 'self' about:; frame-ancestors 'none'; form-action 'none'; base-uri 'none'`)
  try {
    if (req.headers.host !== host) fail(403, '请通过工作台的本机地址访问。')
    const path = req.url.split('?')[0]
    if (req.method === 'GET') {
      const requested = path.match(photoFilePattern)?.[1]
      if (requested && await photoThumb(requested, res)) return
    }
    const file = req.method === 'GET' && (files.get(path) || await blogFile(path))
    if (file) {
      const [relative, mediaType, shareWithPreview] = file
      const content = await readFile(new URL(relative, import.meta.url)).catch(error => {
        if (error.code === 'ENOENT') fail(404, '文件不存在。')
        throw error
      })
      res.setHeader('Content-Type', mediaType.startsWith('text/') ? mediaType + '; charset=utf-8' : mediaType)
      if (shareWithPreview) res.setHeader('Access-Control-Allow-Origin', 'null')
      return res.end(content)
    }
    if (path === '/api/posts' && req.method === 'GET') {
      const posts = await listPosts()
      return res.end(JSON.stringify({ posts, terms: await listTerms(posts) }))
    }
    if (path === '/api/photos' && req.method === 'GET') {
      return res.end(JSON.stringify({ photos: await listPhotos() }))
    }
    const actions = { '/api/publish': publish, '/api/photograph': publishPhoto, '/api/delete': deletePost, '/api/delete-photo': deletePhoto, '/api/create-term': createTerm, '/api/delete-term': deleteTerm }
    if (path !== '/api/preview' && !Object.hasOwn(actions, path)) fail(404, '页面不存在。')
    if (req.method !== 'POST') fail(405, '此操作需要 POST 请求。')
    if (req.headers.origin !== `http://${host}`) fail(403, '请从本机工作台操作。')
    const data = await readJson(req)
    if (path === '/api/preview') {
      if (typeof data?.body !== 'string') fail(400, '缺少文章正文。')
      const { html } = markdownToHtml(data.body, { features: { gfm: true, smartPunctuation: true } })
      return res.end(JSON.stringify({ html }))
    }
    if (publishing) fail(409, '正在更新博客，请稍后重试。')
    publishing = true
    try {
      const result = await actions[path](data)
      res.end(JSON.stringify(result))
    } finally {
      publishing = false
    }
  } catch (error) {
    res.statusCode = error.status || 500
    if (res.statusCode >= 500) console.error(error.message)
    res.end(JSON.stringify({ error: error.message }))
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`发文工作台 http://${host}`)
  void syncPosts()
  setInterval(syncPosts, 60_000).unref()
})
