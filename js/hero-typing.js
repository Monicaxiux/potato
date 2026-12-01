// 首页副标题打字机：逐字打出，打完平滑滚动到文章列表。
// 只在首页跑一次；用户滚动、点击、按键就取消，不再抢滚动位置。
// 主题的 subtitle 已是静态文本（effect: true），这里只是把它重新「打」出来，
// 所以脚本出错或禁用 JS 时，副标题依然完整可读。
;(() => {
  if (window.__heroTypingDone) return
  window.__heroTypingDone = true

  const target = document.querySelector('#site-subtitle #subtitle, #subtitle')
  const text = target && target.textContent.trim()
  if (!text) return

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced) return

  const panel = target.closest('#site-subtitle')
  if (panel) panel.style.minHeight = '2.75em'

  const chars = Array.from(text)
  let i = 0
  let timer = 0
  let cancelled = false

  const caret = document.createElement('span')
  caret.className = 'type-caret'
  caret.setAttribute('aria-hidden', 'true')
  target.textContent = ''
  target.append(caret)

  const stop = () => {
    cancelled = true
    clearTimeout(timer)
    caret.remove()
    target.textContent = text
  }

  const scrollToList = () => {
    if (cancelled || window.scrollY > 8) return
    const list = document.querySelector('#recent-posts')
    if (list) list.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const step = () => {
    if (cancelled) return
    if (i >= chars.length) {
      clearTimeout(timer)
      caret.remove()
      target.textContent = text
      scrollToList()
      return
    }
    caret.before(chars[i++])
    timer = setTimeout(step, 62)
  }

  // 用户一动就放弃打字和自动滚动
  for (const evt of ['wheel', 'touchstart', 'keydown', 'pointerdown']) {
    window.addEventListener(evt, stop, { passive: true, once: true })
  }

  timer = setTimeout(step, 260)
})()
