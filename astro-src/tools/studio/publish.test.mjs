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
  const { publish, publishPhoto, listPosts, deletePost, createTerm, deleteTerm, listTerms } = await import('./publish.mjs')
  await writeFile(join(repo, 'README.md'), 'private, staged user changes')
  git(repo, 'add', 'README.md')
  const before = git(repo, 'status', '--porcelain')
  const tag = { kind: 'tags', name: 'Studio Test' }
  const other = { kind: 'tags', name: '工作台自测标签' }
  assert.equal((await createTerm(tag)).name, tag.name)
  assert.equal((await createTerm(other)).name, other.name)
  assert.equal((await createTerm({ ...tag, name: 'studio-test' })).name, tag.name)
  assert.deepEqual((await listTerms()).tags.find(term => term.name === other.name), { name: other.name, count: 0 })
  const article = { title: '发布自测 "A"', slug: 'studio-发布自测', tags: [tag.name, other.name, 'Node.js'], body: '正文\n\n## 写作与测试', date: '2031-12-10' }
  await assert.rejects(publish({ ...article, slug: '../bad' }), { status: 400 })
  // 标签是必填项：没有标签的文章不能在博客里归并。
  await assert.rejects(publish({ ...article, title: '无标签', tags: [] }), { status: 400 })
  await assert.rejects(publish({ ...article, title: '空白标签', tags: ['  '] }), { status: 400 })
  const result = await publish(article)
  assert.equal(result.commit, git(origin, 'rev-parse', 'main'))
  // 本地检出必须跟到刚发布的提交，否则本机镜像和样式会停在旧版本。
  assert.equal(git(repo, 'rev-parse', 'HEAD'), result.commit)
  assert.equal(result.url, 'https://monicaxiux.github.io/potato/posts/studio-%E5%8F%91%E5%B8%83%E8%87%AA%E6%B5%8B/')
  assert.match(git(origin, 'show', 'main:posts/studio-发布自测/index.html'), /写作与测试/)
  assert.match(git(origin, 'show', 'main:zh-tw/posts/studio-发布自测/index.html'), /寫作與測試/)
  assert.equal(git(origin, 'diff', 'main^', 'main', '--', 'README.md'), '')
  assert.equal(git(repo, 'status', '--porcelain'), before)
  assert.equal(await readFile(join(repo, 'README.md'), 'utf8'), 'private, staged user changes')
  assert.deepEqual(await publish(article), result)
  await assert.rejects(publish({ ...article, body: '另一篇文章' }), { status: 409 })
  const first = (await listPosts()).find(post => post.path.endsWith('/studio-发布自测.md'))
  assert.deepEqual(first.tags, [tag.name, other.name, 'Node.js'])
  assert.equal('category' in first, false)
  assert.equal((await listTerms()).tags.find(term => term.name === tag.name).count, 1)
  await assert.rejects(deleteTerm({ ...tag, count: 0 }), { status: 409 })
  const withoutTag = await deleteTerm({ ...tag, count: 1 })
  assert.ok(withoutTag.commit)
  assert.ok(!withoutTag.terms.tags.some(term => term.name === tag.name))
  const withoutOther = await deleteTerm({ ...other, count: 1 })
  assert.ok(withoutOther.commit)
  const selected = (await listPosts()).find(post => post.path === first.path)
  assert.deepEqual(selected.tags, ['Node.js'])
  assert.ok(!withoutOther.terms.tags.some(term => term.name === other.name))
  assert.match(git(origin, 'show', `main:${first.path}`), /正文\n\n## 写作与测试/)
  assert.match(git(origin, 'show', 'main:zh-tw/posts/studio-发布自测/index.html'), /寫作與測試/)
  assert.equal((await deleteTerm({ ...other, count: 0 })).commit, null)
  const automatic = { title: 'Studio 发布自测', body: '同名的新文章', date: '2032-02-01', tags: [tag.name] }
  const second = await publish(automatic)
  assert.match(second.url, /-2\/$/)
  assert.deepEqual(await publish(automatic), second)
  assert.equal(selected.title, article.title)
  assert.equal(selected.date, article.date)
  await assert.rejects(deletePost({ ...selected, blob: '0'.repeat(40) }), { status: 409 })
  await assert.rejects(deletePost({ ...selected, path: 'README.md' }), { status: 400 })
  assert.equal(git(origin, 'rev-parse', 'main'), second.commit)
  const deletion = await deletePost(selected)
  assert.equal(deletion.commit, git(origin, 'rev-parse', 'main'))
  assert.equal(git(origin, 'ls-tree', '-r', '--name-only', 'main', selected.path,
    'posts/studio-发布自测', 'zh-tw/posts/studio-发布自测', '2031'), '')
  for (const feed of ['index.html', 'rss.xml', 'atom.xml', 'sitemap.xml']) {
    assert.doesNotMatch(git(origin, 'show', `main:${feed}`), /studio-(发布自测|%E5%8F%91%E5%B8%83%E8%87%AA%E6%B5%8B)\//i)
  }
  assert.equal(git(repo, 'status', '--porcelain'), before)
  git(repo, 'remote', 'set-url', 'origin', join(temp, 'offline.git'))
  const offlinePosts = await listPosts()
  assert.ok(offlinePosts.length > 0)
  assert.equal(offlinePosts.some(post => post.path === selected.path), false)

  // 本地落后一个提交时，发布后应自动快进，不留陈旧检出。
  git(repo, 'remote', 'set-url', 'origin', origin)
  git(repo, 'reset', '--quiet', '--hard', 'HEAD~1')
  // reset --hard 会清掉上面暂存的改动，重新造一份，确保快进不会碾过用户的未提交修改。
  await writeFile(join(repo, 'README.md'), 'private, staged user changes')
  git(repo, 'add', 'README.md')
  const behind = await publish({ ...article, title: '发布自测 落后', slug: 'studio-落后同步', body: '落后同步正文' })
  assert.equal(git(origin, 'rev-parse', 'main'), behind.commit)
  assert.equal(git(repo, 'rev-parse', 'HEAD'), behind.commit)
  assert.equal(git(repo, 'status', '--porcelain'), before)

  // 照片：图片进 assets，元信息进 content/photos，本地时间不被换算。
  // 必须是能被 Astro 图片管线解析的真实 JPEG，否则构建会在取元数据时失败。
  const tinyJpeg = '/9j/4AAQSkZJRgABAQAASABIAAD/4QBMRXhpZgAATU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAAIKADAAQAAAABAAAAIAAAAAD/7QA4UGhvdG9zaG9wIDMuMAA4QklNBAQAAAAAAAA4QklNBCUAAAAAABDUHYzZjwCyBOmACZjs+EJ+/8AAEQgAIAAgAwEiAAIRAQMRAf/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/EAB8BAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKC//EALURAAIBAgQEAwQHBQQEAAECdwABAgMRBAUhMQYSQVEHYXETIjKBCBRCkaGxwQkjM1LwFWJy0QoWJDThJfEXGBkaJicoKSo1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoKDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uLj5OXm5+jp6vLz9PX29/j5+v/bAEMAAgICAgICAwICAwUDAwMFBgUFBQUGCAYGBgYGCAoICAgICAgKCgoKCgoKCgwMDAwMDA4ODg4ODw8PDw8PDw8PD//bAEMBAgICBAQEBwQEBxALCQsQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEP/dAAQAAv/aAAwDAQACEQMRAD8A+AfsvtSi2x2r6y0P9lT4nanB9o1WC30RARn7XMGfbz/yzh8xs57HFea/ET4U+Jfhnrr6L4gg+VvmguEB8qePsyE/qDyO9AHjP2XjOKje0GOldZ9j9qp3zWdjD517MkCdNzsFGeuMn6UAf//Q/Qi+fQEeS1Xzb24Y/wCr8yKJicnjy4jcT9/+edfPEXxU+FnxwvtQ+Ffjywj0m7+0SwadI0haG58klc280ioyTrj5oZFVx3XtX6W3njT4b+C9XsvC9zqunaRqF8RHb2KNHHNK7EBVWFPmJOeBjntX5/8AxS+DPwu/aEstQ8U+CdSto9Y8+SGS8tgWilngOPKvYRtfehHD/JNH1VscEA/Lb9qDwN44/Z/ugsemNf6LfZS21UH92kh6JIoB2yAdM8E9M1+e2r63rniC6bUNVu2k25wufkX0Cr0H4Cv3Fs/iPrfgVLr4JftR6UdU0C7haNb+4AuCtspx5kjgD7RAuR++UCWLjzUH3j8D/tRfsb6n8MR/wn/w5lPiDwJfESJLFiWWzWT7u8rnfEc/LIPo3qQD/9k='
  const pixel = 'data:image/jpeg;base64,' + tinyJpeg
  await assert.rejects(publishPhoto({ title: '无图', takenAt: '2024-05-10T14:42' }), { status: 400 })
  await assert.rejects(publishPhoto({ title: '时间坏了', takenAt: '2024-99-99', dataUrl: pixel }), { status: 400 })
  const shot = await publishPhoto({ title: '海边日落', description: '看海', takenAt: '2024-05-10T23:30', dataUrl: pixel })
  const shotPath = shot.path
  assert.match(shotPath, /^astro-src\/src\/content\/photos\/zh\//)
  assert.equal(git(origin, 'show', 'main:' + shotPath).includes('takenAt: 2024-05-10T23:30'), true)
  assert.match(git(origin, 'show', 'main:' + shotPath), /photo: "\.\.\/\.\.\/\.\.\/assets\/photos\/[^"]+\.jpg"/)
  // git 默认会把中文路径转义加引号，关掉才能按后缀判断。
  const assetList = git(origin, '-c', 'core.quotepath=false', 'ls-tree', '-r', '--name-only', 'main', 'astro-src/src/assets/photos/')
  assert.ok(assetList.split('\n').some(name => name.endsWith('.jpg')), '照片文件应已提交')

  // 在别的分支上发文时不动用户的分支，避免把发布提交合进他正在写的东西。
  git(repo, 'checkout', '--quiet', '-b', 'scratch')
  const savedHead = git(repo, 'rev-parse', 'HEAD')
  const side = await publish({ ...article, title: '发布自测 分支', slug: 'studio-分支隔离', body: '分支隔离正文' })
  assert.equal(git(origin, 'rev-parse', 'main'), side.commit)
  assert.equal(git(repo, 'rev-parse', 'HEAD'), savedHead)
  assert.equal(git(repo, 'rev-parse', '--abbrev-ref', 'HEAD'), 'scratch')
  git(repo, 'checkout', '--quiet', 'main')
  console.log('通过：标签新建与删除、照片发布、同名自动网址、文章发布删除、工作区隔离、本地同步和分支隔离')
} finally {
  await rm(temp, { recursive: true, force: true })
}
