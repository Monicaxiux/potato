import { setupTerms } from './terms.js'

const $ = (id) => document.getElementById(id)
const fields = ['title', 'body']
const draftKey = 'potato.studio.draft.v1'
const body = $('body')
const themeButton = $('theme')
let toastTimer
function openToast() {
  const box = $('job-toast')
  if (!box) return
  if (typeof box.showPopover === 'function') {
    if (!box.matches(':popover-open')) box.showPopover()
  } else {
    box.classList.add('is-open')
  }
}
function closeToast() {
  const box = $('job-toast')
  if (!box) return
  clearTimeout(toastTimer)
  if (typeof box.hidePopover === 'function' && box.matches(':popover-open')) box.hidePopover()
  box.classList.remove('is-open')
}
function toast(message, tone = 'progress') {
  const box = $('job-toast')
  const text = $('job-toast-text')
  if (!box || !text) return
  box.dataset.tone = tone
  if (typeof message === 'string') text.replaceChildren(message)
  else text.replaceChildren(...message)
  openToast()
  clearTimeout(toastTimer)
  if (tone === 'ok') toastTimer = setTimeout(closeToast, 8000)
  if (tone === 'error') toastTimer = setTimeout(closeToast, 16000)
}
$('job-toast-close')?.addEventListener('click', closeToast)
const themeMedia = matchMedia('(prefers-color-scheme: dark)')
let chosenTheme
try {
  chosenTheme = localStorage.getItem('potato.studio.theme')
} catch {
  // Use the system theme when storage is unavailable.
}
function applyTheme() {
  const dark = chosenTheme ? chosenTheme === 'dark' : themeMedia.matches
  document.documentElement.classList.toggle('dark', dark)
  const label = dark ? '切换到浅色主题' : '切换到深色主题'
  themeButton.title = label
  themeButton.setAttribute('aria-label', label)
  // 切主题后按当前页签重绘，摄影视图的预览图也会跟着换色。
  if (!$('photo-view').hidden) setView('photo')
}
applyTheme()
themeMedia.addEventListener('change', applyTheme)
themeButton.addEventListener('click', () => {
  chosenTheme = document.documentElement.classList.contains('dark') ? 'light' : 'dark'
  applyTheme()
  try {
    localStorage.setItem('potato.studio.theme', chosenTheme)
  } catch {
    // The chosen theme still applies on this page.
  }
})
let receipt = null
let pushing = false
let lockCount = 0
const terms = setupTerms({ post, changed, loadPosts, toast, lock })

const now = new Date()
$('today').dateTime = now.toLocaleDateString('sv-SE')
$('today').textContent = now.toLocaleDateString('sv-SE')

function values() {
  return { ...Object.fromEntries(fields.map(id => [id, $(id).value])), ...terms.values() }
}

function showSaved(message, problem = false) {
  $('saved').textContent = message
  $('saved').classList.toggle('problem', problem)
}

function saveDraft() {
  const data = values()
  const time = new Date()
  try {
    localStorage.setItem(draftKey, JSON.stringify({ data, time: time.toISOString(), receipt }))
    savedAt(time)
  } catch {
    showSaved('浏览器保存失败，请复制备份正文', true)
  }
}

function savedAt(time) {
  const clock = time.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
  showSaved('草稿已保存 · ' + clock)
}

function wordCount() {
  $('count').textContent = [...body.value.replace(/\s/gu, '')].length.toLocaleString('zh-CN') + ' 字'
}

function feedback(message) {
  $('result').textContent = message
  $('result').hidden = !message
}

function showReceipt() {
  feedback('已推送 ' + receipt.commit.slice(0, 7) + '，GitHub Pages 更新后可')
  const link = document.createElement('a')
  link.href = receipt.url
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.textContent = '查看文章'
  $('result').append(link, '。')
  $('publish').querySelector('span').textContent = '写下一篇'
}

function changed() {
  receipt = null
  feedback('')
  $('publish').querySelector('span').textContent = '发布并推送'
  wordCount()
  saveDraft()
}

for (const id of fields) $(id).addEventListener('input', changed)

try {
  const draft = JSON.parse(localStorage.getItem(draftKey))
  if (draft?.data) {
    for (const id of fields) if (typeof draft.data[id] === 'string') $(id).value = draft.data[id]
    terms.restore(draft.data)
    savedAt(new Date(draft.time))
    if (typeof draft.receipt?.commit === 'string' && /^https?:\/\//.test(draft.receipt.url)) {
      receipt = draft.receipt
      showReceipt()
    }
  }
} catch {
  showSaved('无法读取浏览器草稿', true)
}
wordCount()

function format(kind) {
  const { value, selectionStart: start, selectionEnd: end } = body
  const selected = value.slice(start, end)
  const prefix = { heading: '## ', list: '- ', quote: '> ' }[kind]
  let from = start
  let to = end
  let insert, offset, length
  if (prefix) {
    from = start ? value.lastIndexOf('\n', start - 1) + 1 : 0
    const newline = value.indexOf('\n', end)
    to = newline < 0 ? value.length : newline
    const line = value.slice(from, to) || { heading: '小标题', list: '列表项', quote: '引用文字' }[kind]
    insert = line.split('\n').map(text => prefix + text).join('\n')
    offset = prefix.length
    length = insert.length - offset
  } else {
    const middle = selected || { bold: '加粗文字', italic: '斜体文字', link: '链接文字', code: '代码' }[kind]
    const fence = '`'.repeat(Math.max(3, ...Array.from(middle.matchAll(/`+/g), match => match[0].length + 1)))
    const [before, after] = {
      bold: ['**', '**'], italic: ['*', '*'], link: ['[', '](https://example.com)'],
      code: [(start && value[start - 1] !== '\n' ? '\n' : '') + fence + '\n', '\n' + fence + (value[end] === '\n' ? '' : '\n')],
    }[kind]
    insert = before + middle + after
    offset = kind === 'link' ? before.length + middle.length + 2 : before.length
    length = kind === 'link' ? 'https://example.com'.length : middle.length
  }
  body.focus()
  body.setRangeText(insert, from, to, 'end')
  body.setSelectionRange(from + offset, from + offset + length)
  changed()
}
document.querySelectorAll('[data-format]').forEach(button => {
  button.addEventListener('click', () => format(button.dataset.format))
})

async function request(path, options) {
  const response = await fetch(path, options)
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || '工作台请求失败。')
  return result
}

async function post(path, data) {
  const result = await request(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  })
  if (!result.queued) return result
  const workflow = document.createElement('a')
  workflow.href = 'https://github.com/Monicaxiux/potato/actions/workflows/blog-pages.yml'
  workflow.target = '_blank'
  workflow.rel = 'noopener noreferrer'
  workflow.textContent = '打开 GitHub Actions'
  toast(['已进入发布队列。定时任务延迟时，可', workflow, '并点击 Run workflow。'])
  for (let attempt = 0; attempt < 120; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 5000))
    const progress = await request('/api/jobs/' + result.queued)
    if (!progress.pending) return progress
  }
  throw new Error('任务仍在队列中，无需重新提交。可在 GitHub Actions 手动运行发布工作流。')
}

function setView(view) {
  $('write').setAttribute('aria-pressed', String(view === 'write'))
  $('photograph').setAttribute('aria-pressed', String(view === 'photo'))
  $('write-view').hidden = view !== 'write'
  $('photo-view').hidden = view !== 'photo'
  // 文章专用的标题、标签、发布区在摄影页签里没有意义，整块收起来。
  const photoMode = view === 'photo'
  for (const block of document.querySelectorAll('[data-article-only]')) block.hidden = photoMode
  for (const block of document.querySelectorAll('[data-photo-only]')) block.hidden = !photoMode
  document.querySelector('.editor')?.classList.toggle('is-photo', photoMode)
}
$('write').addEventListener('click', () => setView('write'))
$('photograph').addEventListener('click', () => setView('photo'))

function lock(locked) {
  lockCount = Math.max(0, lockCount + (locked ? 1 : -1))
  pushing = lockCount > 0
  for (const button of document.querySelectorAll('#publish, #publish-photo, .delete-post')) {
    button.disabled = pushing
  }
  $('publish').setAttribute('aria-busy', String(pushing))
  $('publish-photo').setAttribute('aria-busy', String(pushing))
}

$('publish').addEventListener('click', async () => {
  if (pushing) return
  if (receipt) {
    for (const id of fields) $(id).value = ''
    terms.restore({})
    changed()
    setView('write')
    $('title').focus()
    return
  }
  for (const id of ['title', 'body']) {
    if (!$(id).value.trim()) {
      setView('write')
      $(id).setCustomValidity(id === 'title' ? '请先填写文章标题。' : '请先填写文章正文。')
      $(id).focus()
      $(id).reportValidity()
      $(id).setCustomValidity('')
      return
    }
  }
  lock(true)
  if (!await terms.commitInputs()) {
    lock(false)
    return
  }
  if (!terms.values().tags.length) {
    lock(false)
    setView('write')
    $('tags').setCustomValidity('请至少选择一个标签。')
    $('tags').focus()
    $('tags').reportValidity()
    $('tags').setCustomValidity('')
    return
  }
  const data = values()
  const snapshot = JSON.stringify(data)
  saveDraft()
  toast('正在发布文章…')
  try {
    const result = await post('/api/publish', data)
    if (typeof result.commit !== 'string' || !/^https?:\/\//.test(result.url)) throw new Error('服务没有返回文章地址，请重试确认推送结果。')
    const link = document.createElement('a')
    link.href = result.url
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    link.textContent = '查看文章'
    toast(['已推送 ', result.commit.slice(0, 7), '，', link, '。GitHub Pages 更新后生效。'], 'ok')
    if (JSON.stringify(values()) === snapshot) {
      receipt = result
      saveDraft()
      showReceipt()
    }
    await loadPosts()
  } catch (error) {
    toast('发布失败。' + error.message, 'error')
    feedback('发布失败。' + error.message)
    $('publish').querySelector('span').textContent = '重新发布'
  } finally {
    lock(false)
  }
})


const manager = $('post-manager')
const postList = $('published-posts')
const postListStatus = $('post-list-status')
const searchPosts = $('post-search')
const previousPosts = $('previous-posts')
const nextPosts = $('next-posts')
const pageSize = 10
let publishedPosts = []
let postPage = 1
let deleting = false
let listRequest = 0
let postSnapshot

async function removePost(article) {
  if (pushing) return
  if (!window.confirm(`删除《${article.title}》并更新博客？`)) return
  deleting = true
  lock(true)
  toast(`正在删除《${article.title}》…`)
  try {
    const { commit } = await post('/api/delete', { path: article.path, blob: article.blob })
    publishedPosts = publishedPosts.filter(post => post.path !== article.path)
    renderPosts()
    toast(`已删除《${article.title}》并推送 ${commit.slice(0, 7)}。GitHub Pages 更新后生效。`, 'ok')
  } catch (error) {
    toast('删除失败。' + error.message, 'error')
  } finally {
    deleting = false
    lock(false)
    await loadPosts()
  }
}

// 列表逐项错位淡入：每次渲染都重播一次，避免整块闪。
function animateList(list) {
  if (!(list instanceof HTMLElement)) return
  for (const row of list.children) {
    row.classList.remove('list-enter')
    void row.offsetWidth
    row.classList.add('list-enter')
  }
}

function renderPosts() {
  const terms = searchPosts.value.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const matches = publishedPosts.filter(article => {
    const text = `${article.title} ${article.path.split('/zh/')[1]} ${article.date}`.toLowerCase()
    return terms.every(term => text.includes(term))
  })
  const lastPage = Math.max(1, Math.ceil(matches.length / pageSize))
  postPage = Math.min(postPage, lastPage)
  const start = (postPage - 1) * pageSize
  postList.replaceChildren(...matches.slice(start, start + pageSize).map((article, index) => {
    const row = document.createElement('li')
    row.style.setProperty('--fx-index', String(Math.min(index, 8)))
    const title = document.createElement('div')
    const info = document.createElement('small')
    const button = document.createElement('button')
    title.textContent = article.title
    info.textContent = [article.date, article.path.split('/zh/')[1]].filter(Boolean).join(' · ')
    title.append(info)
    button.type = 'button'
    button.className = 'delete-post'
    button.textContent = '删除'
    button.setAttribute('aria-label', `删除《${article.title}》`)
    button.disabled = pushing
    button.addEventListener('click', () => removePost(article))
    row.append(title, button)
    return row
  }))
  animateList(postList)
  postListStatus.textContent = matches.length ? '' : terms.length ? '没有找到匹配的文章。' : '暂无已发布文章。'
  $('post-count').textContent = terms.length ? `找到 ${matches.length} 篇` : `共 ${matches.length} 篇`
  $('post-pager').hidden = lastPage === 1
  $('post-page').textContent = `${postPage} / ${lastPage}`
  previousPosts.disabled = postPage === 1
  nextPosts.disabled = postPage === lastPage
}

async function loadPosts() {
  if (deleting) return
  const id = ++listRequest
  try {
    const { posts, terms: catalog } = await request('/api/posts')
    if (id !== listRequest || deleting) return
    if (catalog) terms.receive(catalog)
    const snapshot = JSON.stringify(posts)
    if (snapshot === postSnapshot) return
    postSnapshot = snapshot
    publishedPosts = posts
    renderPosts()
  } catch {
    if (id === listRequest && !postSnapshot) postListStatus.textContent = '暂时读不到文章列表，工作台会自动重试。'
  }
}

function showPostsPage(page) {
  postPage = page
  renderPosts()
  postList.closest('.manager-content').scrollTop = 0
}

searchPosts.addEventListener('input', () => {
  if (postSnapshot) showPostsPage(1)
})
previousPosts.addEventListener('click', () => showPostsPage(postPage - 1))
nextPosts.addEventListener('click', () => showPostsPage(postPage + 1))
$('manage').addEventListener('click', () => manager.showModal())
void loadPosts()
setInterval(() => {
  if (!document.hidden) void loadPosts()
}, 30_000)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void loadPosts()
})
$('close-manager').addEventListener('click', () => manager.close())

// 照片发布：先在浏览器里压到长边 1600px 的 JPEG，手机原图也能塞进请求体。
let photoData = ''

async function compressPhoto(file) {
  const bitmap = await createImageBitmap(file)
  const limit = 1600
  const scale = Math.min(1, limit / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.82), width, height }
}

// 切到摄影页签时，拍摄时间默认填当前本地时间。
function defaultsPhotoTaken() {
  if ($('photo-taken').value) return
  const now = new Date()
  const pad = value => String(value).padStart(2, '0')
  $('photo-taken').value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`
}
$('photograph').addEventListener('click', defaultsPhotoTaken)

$('photo-file').addEventListener('change', async (event) => {
  const file = event.target.files?.[0]
  photoData = ''
  const preview = $('photo-preview')
  const image = preview.querySelector('img')
  // 原生控件被藏起来了，文件名要自己写出来，否则选完看不出选了什么。
  $('photo-file-name').textContent = file ? file.name : '未选择文件'
  if (!file) {
    preview.hidden = true
    $('photo-note').textContent = '上传前会在浏览器里压到长边 1600px 的 JPEG。'
    return
  }
  $('photo-note').textContent = '正在处理照片…'
  try {
    const result = await compressPhoto(file)
    photoData = result.dataUrl
    image.src = result.dataUrl
    preview.hidden = false
    const kb = Math.round((result.dataUrl.length * 0.75) / 1024)
    $('photo-note').textContent = `已压到 ${result.width}×${result.height}，约 ${kb} KB。`
  } catch {
    $('photo-note').textContent = '这张图片读不出来，换一张 JPEG、PNG 或 WebP 试试。'
    preview.hidden = true
  }
})

$('publish-photo').addEventListener('click', async () => {
  const status = $('photo-status')
  if (pushing) return
  if (!photoData) {
    status.textContent = '请先选择一张照片。'
    $('photo-file').focus()
    return
  }
  if (!$('photo-name').value.trim()) {
    status.textContent = '请给照片起个标题。'
    $('photo-name').focus()
    return
  }
  const submitted = photoData
  lock(true)
  toast('正在发布照片…')
  try {
    const result = await post('/api/photograph', {
      title: $('photo-name').value,
      description: $('photo-caption').value,
      takenAt: $('photo-taken').value,
      dataUrl: photoData,
    })
    toast(result?.commit ? '已发布照片并推送。GitHub Pages 稍后更新。' : '已发布照片。GitHub Pages 稍后更新。', 'ok')
    if (photoData === submitted) {
      photoData = ''
      $('photo-file').value = ''
      $('photo-file-name').textContent = '未选择文件'
      $('photo-name').value = ''
      $('photo-caption').value = ''
      $('photo-preview').hidden = true
      status.textContent = ''
    }
  } catch (error) {
    toast('发布失败。' + error.message, 'error')
    status.textContent = '发布失败。' + error.message
  } finally {
    lock(false)
  }
})

// ---- 管理照片 ----
const photoManager = $('photo-manager')
const photoList = $('published-photos')
const photoListStatus = $('photo-list-status')
const photoManagerStatus = $('photo-manager-status')
let photos = []
let deletingPhoto = false

// 照片在 Markdown 里是 "../../../assets/photos/x.jpg"。
// 本机走自带的缩略图路由（现场缩到 112px）；云端没有 sharp，直接取仓库里的原图，靠懒加载省流量。
const rawPhotoBase =
  'https://raw.githubusercontent.com/Monicaxiux/potato/main/astro-src/src/assets/photos/'

function photoThumbUrl(item) {
  const path = String(item.photo || '').replace(/^"|"$/g, '')
  const name = /([^/]+)$/.exec(path)?.[1]
  if (!name) return ''
  const local = location.hostname === '127.0.0.1' || location.hostname === 'localhost'
  return local ? '/photo-thumb/' + encodeURIComponent(name) : rawPhotoBase + encodeURIComponent(name)
}

function renderPhotos() {
  photoList.replaceChildren(...photos.map((item, index) => {
    const row = document.createElement('li')
    row.style.setProperty('--fx-index', String(Math.min(index, 8)))
    const url = photoThumbUrl(item)
    const title = document.createElement('div')
    const info = document.createElement('small')
    const button = document.createElement('button')
    title.className = 'photo-meta'
    title.textContent = item.title
    info.textContent = [item.takenAt, item.description].filter(Boolean).join(' · ')
    title.append(info)
    button.type = 'button'
    button.className = 'delete-post'
    button.textContent = '删除'
    button.setAttribute('aria-label', `删除照片「${item.title}」`)
    button.disabled = pushing || deletingPhoto
    button.addEventListener('click', () => removePhoto(item))

    let thumb
    if (url) {
      thumb = document.createElement('img')
      thumb.className = 'photo-thumb'
      thumb.src = url
      thumb.alt = ''
      thumb.loading = 'lazy'
      thumb.decoding = 'async'
      thumb.width = 56
      thumb.height = 56
      // 图片挂了就退回占位，不留破图标。
      thumb.addEventListener('error', () => {
        const empty = document.createElement('span')
        empty.className = 'photo-thumb'
        empty.dataset.empty = 'true'
        empty.textContent = '—'
        thumb.replaceWith(empty)
      }, { once: true })
    } else {
      thumb = document.createElement('span')
      thumb.className = 'photo-thumb'
      thumb.dataset.empty = 'true'
      thumb.textContent = '—'
    }

    row.append(thumb, title, button)
    return row
  }))
  photoListStatus.textContent = photos.length ? '' : '还没有照片。'
}

async function loadPhotos() {
  if (deletingPhoto) return
  try {
    const { photos: list } = await request('/api/photos')
    if (deletingPhoto) return
    photos = list
    renderPhotos()
    animateList(photoList)
  } catch (error) {
    photoListStatus.textContent = '读不到照片列表，稍后重试。'
  }
}

async function removePhoto(item) {
  if (pushing) return
  if (!window.confirm(`删除照片「${item.title}」并更新博客？图片文件也会一起删掉。`)) return
  deletingPhoto = true
  lock(true)
  renderPhotos()
  toast(`正在删除照片「${item.title}」…`)
  try {
    const { commit } = await post('/api/delete-photo', { path: item.path, blob: item.blob })
    photos = photos.filter(photo => photo.path !== item.path)
    renderPhotos()
    toast(`已删除「${item.title}」并推送 ${commit.slice(0, 7)}。GitHub Pages 更新后生效。`, 'ok')
  } catch (error) {
    toast('删除失败。' + error.message, 'error')
  } finally {
    deletingPhoto = false
    lock(false)
    renderPhotos()
  }
}

$('manage-photos').addEventListener('click', () => {
  photoManagerStatus.textContent = ''
  photoListStatus.textContent = '正在准备照片列表…'
  photoList.replaceChildren()
  photos = []
  photoManager.showModal()
  void loadPhotos()
})
$('close-photo-manager').addEventListener('click', () => photoManager.close())
