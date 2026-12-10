import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import app, { runMutation, snapshot } from './worker.mjs'

const issuer = 'https://studio-test.cloudflareaccess.com'
const origin = 'https://studio-test.workers.dev'
const blog = 'https://monicaxiux.github.io/potato/'
const owner = 'editor@example.com'
const asset = 'workbench'
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const kid = 'test'
const jwk = { ...publicKey.export({ format: 'jwk' }), kid }
const env = {
  ACCESS_ISSUER: issuer,
  ACCESS_AUDIENCE: 'test-audience',
  ACCESS_EMAIL: owner,
  BLOG_STYLESHEET: blog + 'test.css',
  RUNNER_AUDIENCE: 'runner',
  RUNNER_SECRET: 'test-only-private-runner',
  ASSETS: { fetch: async () => new Response(asset) },
  DB: { prepare: query => ({
    all: async () => ({ results: [] }),
    first: async () => query.includes('studio_snapshot') ? { data: JSON.stringify(seed), head } : null,
    bind: (...values) => ({
      run: async () => {
        assert.match(query, /INSERT OR IGNORE INTO studio_jobs/)
        assert.equal(values[1], 'publish')
        return { meta: { changes: 1 } }
      },
    }),
  }) },
}
const head = 'a'.repeat(40)
const post = 'astro-src/src/content/blog/zh/已有文章.md'
const photo = 'astro-src/src/content/photos/zh/已有照片.md'
const photoSha = 'e'.repeat(40)
const sha = 'b'.repeat(40)
const seed = [{title:'已有文章',date:'2026-12-10',path:post,blob:sha,tags:['Astro']}]
let commitParents
let pendingBlob
let pendingTree
let switched
globalThis.fetch = async (url, options) => {
  const target = new URL(url)
  if (target.origin === issuer) return Response.json({ keys: [jwk] })
  const body = options?.body ? JSON.parse(options.body) : null
  assert.equal(target.origin, 'https://api.github.com')
  assert.equal(options.headers.Authorization, 'Bearer test-only')
  if (target.pathname.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: head } })
  if (target.pathname.endsWith('/git/commits/' + head)) return Response.json({ tree: { sha } })
  if (target.pathname.endsWith('/git/trees/' + sha)) return Response.json({ tree: [
    { path: post, sha, type: 'blob', mode: '100644' },
    { path: photo, sha: photoSha, type: 'blob', mode: '100644' },
  ] })
  if (target.pathname === '/graphql') {
    const asksPhoto = body.query.includes(head + ':' + photo)
    assert.ok(body.query.includes(head + ':' + (asksPhoto ? photo : post)))
    return Response.json({ data: { repository: asksPhoto
      ? { p0: { oid: photoSha, text: '---\ntitle: 已有照片\ndescription: 说明\ntakenAt: 2024-05-10T14:42\nphoto: "../../../assets/photos/x.jpg"\n---\n' } }
      : { p0: { oid: sha, text: '---\ntitle: 已有文章\ntags: [Astro]\npubDate: 2026-12-10\n---\n正文' } } } })
  }
  if (target.pathname.endsWith('/git/blobs')) {
    pendingBlob = body
    return Response.json({ sha: 'd'.repeat(40) })
  }
  if (target.pathname.endsWith('/git/trees')) {
    pendingTree = body.tree
    return Response.json({ sha })
  }
  if (target.pathname.endsWith('/git/commits')) {
    commitParents = body.parents
    return Response.json({ sha: 'c'.repeat(40) })
  }
  if (target.pathname.endsWith('/git/refs/heads/main')) {
    switched = body
    return Response.json({ object: { sha: body.sha } })
  }
  throw new Error('Unexpected GitHub API request')
}

function accessToken(email = owner, audience = env.ACCESS_AUDIENCE) {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid })).toString('base64url')
  const claims = { aud: [audience], iss: issuer, email, exp: Date.now() / 1000 + 120 }
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url')
  const body = header + '.' + payload
  return body + '.' + sign('RSA-SHA256', Buffer.from(body), privateKey).toString('base64url')
}

async function request(path, data, token = accessToken(), from = origin) {
  return app.fetch(new Request(origin + path, {
    method: data ? 'POST' : 'GET',
    headers: { 'Cf-Access-Jwt-Assertion': token, 'Content-Type': 'application/json', Origin: from },
    body: data ? JSON.stringify(data) : undefined,
  }), env)
}

assert.equal((await app.fetch(new Request(origin), env)).status, 403)
assert.equal((await request('/studio.js', null, accessToken('guest@example.com'))).status, 403)
assert.equal((await request('/', null, accessToken() + 'spoofed')).status, 403)
assert.equal(await (await request('/')).text(), asset)
assert.equal((await request('/api/publish', { title: 'test', body: 'text' }, accessToken(), 'https://another.example')).status, 403)
assert.match((await (await request('/api/preview', { body: '**正文**' })).json()).html, /<strong>正文<\/strong>/)
const items = await (await request('/api/posts')).json()
assert.deepEqual(items.terms.tags, [{ name: 'Astro', count: 1 }])
assert.equal(items.posts[0].blob, sha)
assert.equal((await request('/api/publish', { title: '新文章', body: '文章正文' })).status, 400)
const queued = await (await request('/api/publish', { title: '新文章', body: '文章正文', tags: ['Astro'] })).json()
assert.match(queued.queued, /^[a-f0-9-]{36}$/)
assert.equal((await app.fetch(new Request(origin + '/api/runner', { headers: {
  'Cf-Access-Jwt-Assertion': accessToken(owner, env.RUNNER_AUDIENCE), Authorization: 'Bearer ' + env.RUNNER_SECRET,
} }), env)).status, 200)
assert.equal((await request('/api/runner')).status, 403)
assert.deepEqual((await snapshot('test-only')).posts, seed)
const shotSnapshot = await snapshot('test-only')
assert.deepEqual(shotSnapshot.photos.map(p => ({ title: p.title, takenAt: p.takenAt })), [{ title: '已有照片', takenAt: '2024-05-10 14:42' }])
// 删照片会把 Markdown 和图片一起删
const photoDeletion = await runMutation('delete-photo', { path: photo, blob: photoSha }, 'test-only')
assert.ok(photoDeletion.commit)
assert.ok(pendingTree.some(entry => entry.path === photo && entry.sha === null))
await assert.rejects(runMutation('delete-photo', { path: photo, blob: '0'.repeat(40) }, 'test-only'), { status: 409 })
await assert.rejects(runMutation('publish', { title: '无标签', body: '正文', tags: [] }, 'test-only'), { status: 400 })
const receipt = await runMutation('publish', { title: '新文章', body: '文章正文', tags: ['Astro'] }, 'test-only')
assert.equal(receipt.url, blog + 'posts/' + encodeURIComponent('新文章') + '/')
assert.deepEqual(commitParents, [head])
assert.equal(pendingTree[0].path, 'astro-src/src/content/blog/zh/新文章.md')
assert.equal(switched.force, false)
assert.equal((await request('/api/delete', { path: post, blob: 'c'.repeat(40) })).status, 409)
// 照片：二进制走 blob，元信息走 Markdown，同一次提交。
const pixel = 'data:image/jpeg;base64,' + Buffer.from('fake-jpeg-bytes').toString('base64')
await assert.rejects(runMutation('photograph', { title: '无图', takenAt: '2024-05-10T14:42' }, 'test-only'), { status: 400 })
await assert.rejects(runMutation('photograph', { title: '时间坏了', takenAt: '2024-99-99', dataUrl: pixel }, 'test-only'), { status: 400 })
const shot = await runMutation('photograph', {
  title: '海边', description: '看海', takenAt: '2024-05-10T14:42', dataUrl: pixel,
}, 'test-only')
assert.equal(pendingBlob.encoding, 'base64')
assert.equal(pendingBlob.content, Buffer.from('fake-jpeg-bytes').toString('base64'))
const photoEntry = pendingTree.find(entry => entry.path.startsWith('astro-src/src/content/photos/zh/'))
const assetEntry = pendingTree.find(entry => entry.path.startsWith('astro-src/src/assets/photos/'))
assert.ok(photoEntry && assetEntry, '照片与图片都要进同一次提交')
assert.equal(assetEntry.sha, 'd'.repeat(40))
assert.match(photoEntry.content, /takenAt: 2024-05-10T14:42/)
assert.match(photoEntry.content, /photo: "\.\.\/\.\.\/\.\.\/assets\/photos\/海边\.jpg"/)
assert.equal(shot.commit, 'c'.repeat(40))
console.log('通过：签名登录校验、预览、文章列表、限定仓库的发布、照片发布删除和防止覆盖新提交')
