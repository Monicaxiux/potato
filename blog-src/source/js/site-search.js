(() => {
  const container = document.getElementById('local-search')
  if (!container || container.querySelector('dialog')) return
  const tagPaths = new Map(Object.entries(JSON.parse(document.getElementById('site-search-tags')?.textContent || '{}')))
  container.innerHTML = `<dialog id="site-search-dialog" aria-labelledby="site-search-title">
    <header><h2 id="site-search-title">站内搜索</h2><form method="dialog"><button>关闭</button></form></header>
    <input type="search" autofocus aria-label="搜索文章" placeholder="试试 RAG、MCP 或提示词">
    <p id="site-search-status" role="status"></p><ol id="site-search-results"></ol>
  </dialog>`
  const dialog = container.querySelector('dialog')
  const input = dialog.querySelector('input')
  const status = dialog.querySelector('[role="status"]')
  const results = dialog.querySelector('ol')
  const { path } = GLOBAL_CONFIG.localSearch
  let index
  let revision = 0
  let trigger

  const load = () => index ??= fetch(path).then(async response => {
    if (!response.ok) throw new Error(`Search index: ${response.status}`)
    const xml = new DOMParser().parseFromString(await response.text(), 'text/xml')
    if (xml.querySelector('parsererror')) throw new Error('Invalid search index')
    // Read generated article text without inserting article HTML in the live DOM.
    const template = document.createElement('template')
    return Array.from(xml.querySelectorAll('entry'), entry => {
      const read = name => entry.querySelector(name)?.textContent || ''
      template.innerHTML = read('content').replace(/<\/(p|li|h[1-6]|td|th)>/gi, '</$1> ')
      const text = template.content.textContent.replace(/\s+/gu, ' ').trim()
      return { title: read('title'), url: read('url'), text, tags: Array.from(entry.querySelectorAll('tag'), el => el.textContent) }
    })
  }).catch(error => {
    index = undefined // Opening or typing again can retry after a network failure.
    throw error
  })

  function renderText(element, text, pattern) {
    let cursor = 0
    for (const match of text.matchAll(pattern)) {
      const highlighted = document.createElement('mark')
      highlighted.textContent = match[0]
      element.append(text.slice(cursor, match.index), highlighted)
      cursor = match.index + match[0].length
    }
    element.append(text.slice(cursor))
  }

  async function search() {
    const current = ++revision
    const query = input.value.trim()
    const terms = query.toLowerCase().split(/\s+/u).filter(Boolean)
    results.replaceChildren()
    status.textContent = terms.length ? '正在搜索…' : '输入标题、正文或标签中的关键词。'
    try {
      const articles = await load()
      if (current !== revision || !terms.length) return
      const pattern = new RegExp(terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'giu')
      const matches = articles.map(article => {
        const heading = [article.title, ...article.tags].join(' ').toLowerCase()
        const contents = article.text.toLowerCase()
        const rank = terms.filter(term => heading.includes(term)).length
        return terms.every(term => heading.includes(term) || contents.includes(term)) ? { article, rank } : null
      }).filter(Boolean).sort((a, b) => b.rank - a.rank)
      status.textContent = matches.length ? `找到 ${matches.length} 篇文章` : `没有找到「${query}」；试试更短的关键词。`
      for (const { article } of matches) {
        const item = document.createElement('li')
        const link = document.createElement('a')
        link.className = 'result-title'
        link.href = article.url
        renderText(link, article.title, pattern)
        const excerpt = document.createElement('p')
        const hit = article.text.search(pattern)
        const start = Math.max(0, hit - 28)
        const end = Math.min(article.text.length, Math.max(start + 110, hit + 30))
        renderText(excerpt, `${start ? '…' : ''}${article.text.slice(start, end)}${end < article.text.length ? '…' : ''}`, pattern)
        item.append(link, excerpt)
        for (const tag of article.tags) {
          if (!tagPaths.has(tag)) continue
          const tagLink = document.createElement('a')
          tagLink.className = 'result-tag'
          tagLink.href = tagPaths.get(tag)
          tagLink.textContent = `#${tag}`
          item.append(tagLink)
        }
        results.append(item)
      }
      window.pjax?.refresh(results)
    } catch {
      if (current === revision) status.textContent = '搜索索引加载失败，请重新输入或关闭后重试。'
    }
  }

  function open(button) {
    if (dialog.open) return
    trigger = button
    dialog.showModal()
    input.focus()
    search()
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('#search-button > .search, #menu-search')
    if (button) {
      event.preventDefault()
      open(button)
    }
  })
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !event.altKey && !event.shiftKey) {
      event.preventDefault()
      open(document.querySelector('#search-button > .search'))
    }
  })
  input.addEventListener('input', search)
  input.addEventListener('keydown', event => {
    const first = results.querySelector('.result-title')
    if (!first || event.isComposing || !['ArrowDown', 'Enter'].includes(event.key)) return
    event.preventDefault()
    if (event.key === 'Enter') first.click()
    else first.focus()
  })
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault()
      dialog.close()
    }
  })
  dialog.addEventListener('click', event => {
    if (event.target === dialog) {
      const { left, right, top, bottom } = dialog.getBoundingClientRect()
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close()
    }
  })
  dialog.addEventListener('close', () => {
    ++revision
    trigger?.focus({ preventScroll: true })
  })
  document.addEventListener('pjax:send', () => { if (dialog.open) dialog.close() })
})()
