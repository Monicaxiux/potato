// bun astro-src/tools/studio/publish.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const temp = await mkdtemp(join(tmpdir(), 'potato-publish-test-'))
const root = fileURLToPath(new URL('../../../', import.meta.url))
const origin = join(temp, 'origin.git')
const repo = join(temp, 'editor')
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
try {
  git(temp, 'clone', '--bare', '--single-branch', '--branch', 'main', root, origin)
  git(temp, 'clone', origin, repo)
  process.env.STUDIO_REPO = repo
  const { publish, listPosts, deletePost } = await import('./publish.mjs')
  await writeFile(join(repo, 'README.md'), 'private, staged user changes')
  git(repo, 'add', 'README.md')
  const before = git(repo, 'status', '--porcelain')
  const article = { title: '发布自测 "A"', slug: 'studio-发布自测', category: '折腾', tags: ['AI', 'Node.js'], body: '正文\n\n## 写作与测试', date: '2031-12-10' }
  await assert.rejects(publish({ ...article, slug: '../bad' }), { status: 400 })
  const result = await publish(article)
  assert.equal(result.commit, git(origin, 'rev-parse', 'main'))
  assert.equal(result.url, 'https://monicaxiux.github.io/potato/posts/studio-%E5%8F%91%E5%B8%83%E8%87%AA%E6%B5%8B/')
  assert.match(git(origin, 'show', 'main:posts/studio-发布自测/index.html'), /写作与测试/)
  assert.match(git(origin, 'show', 'main:zh-tw/posts/studio-发布自测/index.html'), /寫作與測試/)
  assert.equal(git(origin, 'diff', 'main^', 'main', '--', 'README.md'), '')
  assert.equal(git(repo, 'status', '--porcelain'), before)
  assert.equal(await readFile(join(repo, 'README.md'), 'utf8'), 'private, staged user changes')
  assert.deepEqual(await publish(article), result)
  await assert.rejects(publish({ ...article, body: '另一篇文章' }), { status: 409 })
  const selected = (await listPosts()).find(post => post.path.endsWith('/studio-发布自测.md'))
  assert.equal(selected.title, article.title)
  assert.equal(selected.date, article.date)
  await assert.rejects(deletePost({ ...selected, blob: '0'.repeat(40) }), { status: 409 })
  await assert.rejects(deletePost({ ...selected, path: 'README.md' }), { status: 400 })
  assert.equal(git(origin, 'rev-parse', 'main'), result.commit)
  const deletion = await deletePost(selected)
  assert.equal(deletion.commit, git(origin, 'rev-parse', 'main'))
  assert.equal(git(origin, 'ls-tree', '-r', '--name-only', 'main', selected.path,
    'posts/studio-发布自测', 'zh-tw/posts/studio-发布自测', '2031'), '')
  for (const feed of ['index.html', 'rss.xml', 'atom.xml', 'sitemap.xml']) {
    assert.doesNotMatch(git(origin, 'show', `main:${feed}`), /studio-(发布自测|%E5%8F%91%E5%B8%83%E8%87%AA%E6%B5%8B)/i)
  }
  assert.equal(git(repo, 'status', '--porcelain'), before)
  git(repo, 'remote', 'set-url', 'origin', join(temp, 'offline.git'))
  const offlinePosts = await listPosts()
  assert.ok(offlinePosts.length > 0)
  assert.equal(offlinePosts.some(post => post.path === selected.path), false)
  console.log('通过：发布、离线文章列表、删除及重建、过期版本拦截和工作区隔离')
} finally {
  await rm(temp, { recursive: true, force: true })
}
