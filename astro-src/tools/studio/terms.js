const labels = { tags: '标签' }
const kinds = Object.keys(labels)
const keyFor = name => name.trim().toLocaleLowerCase().replace(/[\\/]+/g, '-').replace(/\s+/g, '-')

export function setupTerms({ post, changed, loadPosts, toast, lock }) {
  const get = id => document.getElementById(id)
  const manager = get('term-manager')
  const controls = get('term-controls')
  const closeManager = get('close-terms')
  const message = get('term-manager-status')
  const feedback = get('term-feedback')
  const manage = get('manage-terms')
  const pickers = Object.fromEntries(kinds.map(kind => [kind, {
    input: get(kind),
    panel: get(kind + '-picker'),
    selected: [],
  }]))
  let catalog = { tags: [] }
  let busy = false
  let locked = false

  function updateLocks() {
    manage.disabled = locked
    controls.disabled = busy
    for (const kind of kinds) {
      const picker = pickers[kind]
      picker.input.readOnly = busy || locked
      for (const chip of picker.panel.querySelectorAll('button')) chip.disabled = busy || locked
    }
  }

  // 已选和候选放在同一条横向列表里：选中的高亮，没选的普通。
  function renderPicker(kind) {
    const picker = pickers[kind]
    const names = new Map()
    for (const term of catalog[kind]) names.set(keyFor(term.name), term.name)
    for (const name of picker.selected) if (!names.has(keyFor(name))) names.set(keyFor(name), name)
    picker.panel.replaceChildren(...[...names.entries()].map(([key, name]) => {
      const chip = document.createElement('button')
      chip.type = 'button'
      chip.className = 'tag-chip'
      chip.textContent = name
      chip.setAttribute('aria-pressed', String(picker.selected.some(item => keyFor(item) === key)))
      chip.disabled = busy || locked
      chip.addEventListener('click', () => toggle(kind, name))
      return chip
    }))
    if (!names.size) {
      const hint = document.createElement('p')
      hint.className = 'tag-empty'
      hint.textContent = '还没有标签，在左边输入后回车新建'
      picker.panel.append(hint)
    }
  }

  function toggle(kind, name) {
    if (busy || locked) return
    const picker = pickers[kind]
    const key = keyFor(name)
    if (picker.selected.some(item => keyFor(item) === key)) {
      picker.selected = picker.selected.filter(item => keyFor(item) !== key)
    } else {
      picker.selected.push(name)
    }
    renderPicker(kind)
    changed()
  }

  function receive(terms) {
    if (JSON.stringify(catalog) === JSON.stringify(terms)) return
    catalog = terms
    if (manager.open) renderCatalog()
    for (const kind of kinds) renderPicker(kind)
  }

  async function editTerm(endpoint, data, status) {
    busy = true
    updateLocks()
    lock?.(true)
    const pending = endpoint === 'delete' ? '正在删除标签…' : '正在新建标签…'
    toast?.(pending)
    status.textContent = pending
    status.hidden = false
    try {
      const result = await post(`/api/${endpoint}-term`, data)
      receive(result.terms)
      status.textContent = ''
      status.hidden = status === feedback
      toast?.(endpoint === 'delete' ? '标签已删除。' : '标签已就绪。', 'ok')
      return result
    } catch (error) {
      toast?.(error.message, 'error')
      status.textContent = error.message
    } finally {
      busy = false
      updateLocks()
      lock?.(false)
      void loadPosts()
    }
  }

  let selectionTask
  // 输入框里的名字：已存在就直接选中，不存在就先建出来。
  async function choose(kind, value) {
    const picker = pickers[kind]
    const existing = catalog[kind].find(term => keyFor(term.name) === keyFor(value))
    let name = existing?.name
    if (!name) {
      const result = await editTerm('create', { kind, name: value }, feedback)
      if (!result) return false
      name = result.name
    }
    picker.input.value = ''
    if (!picker.selected.some(item => keyFor(item) === keyFor(name))) picker.selected.push(name)
    renderPicker(kind)
    changed()
    return true
  }

  for (const kind of kinds) {
    const picker = pickers[kind]
    picker.input.addEventListener('keydown', event => {
      if (event.isComposing || busy || locked) return
      if (event.key !== 'Enter') return
      event.preventDefault()
      const value = picker.input.value.trim()
      if (!value || selectionTask) return
      selectionTask = choose(kind, value).finally(() => { selectionTask = undefined })
    })
  }

  function renderCatalog() {
    for (const kind of kinds) {
      const list = get(kind + '-catalog')
      list.replaceChildren(...catalog[kind].map(term => {
        const row = document.createElement('li')
        const title = document.createElement('span')
        const count = document.createElement('small')
        const remove = document.createElement('button')
        title.textContent = term.name
        count.textContent = `${term.count} 篇文章`
        title.append(count)
        remove.type = 'button'
        remove.className = 'delete-post'
        remove.textContent = '删除'
        remove.disabled = busy || locked
        remove.setAttribute('aria-label', `删除${labels[kind]}「${term.name}」`)
        remove.addEventListener('click', async () => {
          const impact = term.count ? `这会从 ${term.count} 篇站内文章中移除${labels[kind]}，并重新发布博客。文章正文会保留。` : ''
          if (!window.confirm(`删除${labels[kind]}「${term.name}」？${impact}`)) return
          const result = await editTerm('delete', { kind, name: term.name, count: term.count }, message)
          if (!result) {
            closeManager.focus()
            return
          }
          const picker = pickers[kind]
          const keep = picker.selected.filter(name => keyFor(name) !== keyFor(term.name))
          if (keep.length !== picker.selected.length) {
            picker.selected = keep
            renderPicker(kind)
            changed()
          }
          const done = result.commit ? `已删除并推送 · ${result.commit.slice(0, 7)}` : '已删除'
          message.textContent = done
          toast?.(done, 'ok')
          closeManager.focus()
        })
        row.append(title, remove)
        return row
      }))
      if (!list.childElementCount) {
        const empty = document.createElement('li')
        empty.textContent = '暂无' + labels[kind]
        empty.className = 'term-empty'
        list.append(empty)
      }
    }
  }

  manager.querySelectorAll('[data-create-term]').forEach(form => {
    form.addEventListener('submit', async event => {
      event.preventDefault()
      const input = form.elements.name
      const result = await editTerm('create', { kind: form.dataset.createTerm, name: input.value }, message)
      if (result) {
        input.value = ''
        message.textContent = `「${result.name}」已可选用`
        toast?.(`「${result.name}」已可选用`, 'ok')
      }
      input.focus()
    })
  })
  manage.addEventListener('click', () => {
    message.textContent = ''
    renderCatalog()
    manager.showModal()
  })
  closeManager.addEventListener('click', () => manager.close())

  return {
    receive,
    values: () => ({ tags: pickers.tags.selected }),
    restore(data) {
      const tags = typeof data.tags === 'string' ? data.tags.split(/[,，、]/u) : data.tags
      pickers.tags.selected = Array.isArray(tags) ? [...new Set(tags.filter(tag => typeof tag === 'string').map(tag => tag.trim()).filter(Boolean))] : []
      for (const kind of kinds) {
        pickers[kind].input.value = ''
        renderPicker(kind)
      }
    },
    setLocked(value) {
      locked = value
      updateLocks()
    },
    async commitInputs() {
      if (selectionTask && !await selectionTask) return false
      for (const kind of kinds) {
        const value = pickers[kind].input.value.trim()
        if (value && !await choose(kind, value)) return false
      }
      return true
    },
  }
}
