const labels = { category: '分类', tags: '标签' }
const kinds = Object.keys(labels)
const keyFor = name => name.trim().toLocaleLowerCase().replace(/[\\/]+/g, '-').replace(/\s+/g, '-')

export function setupTerms({ post, changed, loadPosts }) {
  const get = id => document.getElementById(id)
  const manager = get('term-manager')
  const controls = get('term-controls')
  const closeManager = get('close-terms')
  const message = get('term-manager-status')
  const feedback = get('term-feedback')
  const manage = get('manage-terms')
  const pickers = Object.fromEntries(kinds.map(kind => [kind, {
    input: get(kind),
    menu: get(kind + '-options'),
    chips: get(kind + '-selected'),
    selected: [],
    active: -1,
  }]))
  let catalog = { category: [], tags: [] }
  let busy = false
  let locked = false

  function updateLocks() {
    manage.disabled = busy || locked
    controls.disabled = busy
    closeManager.disabled = busy
    for (const { input, chips } of Object.values(pickers)) {
      input.readOnly = busy || locked
      for (const button of chips.querySelectorAll('button')) button.disabled = busy || locked
    }
  }

  function closePicker(picker) {
    picker.menu.hidden = true
    picker.active = -1
    picker.input.setAttribute('aria-expanded', 'false')
    picker.input.removeAttribute('aria-activedescendant')
  }

  function renderChips(kind) {
    const picker = pickers[kind]
    picker.chips.replaceChildren(...picker.selected.map(name => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = name + ' ×'
      button.setAttribute('aria-label', `移除${labels[kind]}「${name}」`)
      button.disabled = busy || locked
      button.addEventListener('click', () => {
        picker.selected = picker.selected.filter(item => item !== name)
        renderChips(kind)
        changed()
        picker.input.focus()
      })
      return button
    }))
  }

  function renderOptions(kind) {
    const picker = pickers[kind]
    const value = picker.input.value.trim()
    const termKey = keyFor(value)
    const options = catalog[kind].filter(term => !value || keyFor(term.name).includes(termKey))
      .map(term => ({ name: term.name, label: term.name }))
    if (value && !options.some(term => keyFor(term.name) === termKey)) {
      options.push({ name: value, label: `新建并选用「${value}」` })
    }
    picker.active = -1
    picker.input.removeAttribute('aria-activedescendant')
    picker.menu.replaceChildren(...options.map(({ name, label }, index) => {
      const item = document.createElement('li')
      item.id = `${kind}-option-${index}`
      item.setAttribute('role', 'option')
      item.setAttribute('aria-selected', String(picker.selected.some(term => keyFor(term) === keyFor(name))))
      item.textContent = label
      item.dataset.name = name
      return item
    }))
    if (!options.length) {
      const hint = document.createElement('li')
      hint.textContent = '输入名称以新建' + labels[kind]
      hint.className = 'term-empty'
      picker.menu.append(hint)
    }
  }

  function openPicker(kind) {
    const picker = pickers[kind]
    if (busy || locked) return
    picker.menu.hidden = false
    picker.input.setAttribute('aria-expanded', 'true')
    renderOptions(kind)
  }

  function receive(terms) {
    if (JSON.stringify(catalog) === JSON.stringify(terms)) return
    catalog = terms
    if (manager.open) renderCatalog()
    for (const kind of kinds) if (!pickers[kind].menu.hidden) renderOptions(kind)
  }

  async function editTerm(endpoint, data, status) {
    busy = true
    updateLocks()
    status.textContent = endpoint === 'delete' ? '正在删除，请稍候…' : '正在新建…'
    status.hidden = false
    try {
      const result = await post(`/api/${endpoint}-term`, data)
      receive(result.terms)
      status.textContent = ''
      status.hidden = status === feedback
      return result
    } catch (error) {
      status.textContent = error.message
    } finally {
      busy = false
      updateLocks()
      void loadPosts()
    }
  }

  let selectionTask
  async function choose(kind, value) {
    const picker = pickers[kind]
    const existing = catalog[kind].find(term => keyFor(term.name) === keyFor(value))
    let name = existing?.name
    closePicker(picker)
    if (!name) {
      const result = await editTerm('create', { kind, name: value }, feedback)
      if (!result) return false
      name = result.name
    }
    picker.input.value = ''
    if (kind === 'category') picker.selected = [name]
    else if (!picker.selected.some(tag => keyFor(tag) === keyFor(name))) picker.selected.push(name)
    renderChips(kind)
    changed()
    return true
  }

  function select(kind, value) {
    if (!selectionTask && value.trim()) {
      selectionTask = choose(kind, value.trim()).finally(() => { selectionTask = undefined })
    }
  }

  for (const kind of kinds) {
    const picker = pickers[kind]
    const { input, menu } = picker
    input.addEventListener('focus', () => openPicker(kind))
    input.addEventListener('click', () => openPicker(kind))
    input.addEventListener('input', () => openPicker(kind))
    menu.addEventListener('mousedown', event => event.preventDefault())
    menu.addEventListener('click', event => {
      const option = event.target.closest('[data-name]')
      if (option && !busy && !locked) select(kind, option.dataset.name)
    })
    document.addEventListener('click', event => {
      if (!input.closest('.term-field').contains(event.target)) closePicker(picker)
    })
    input.addEventListener('keydown', event => {
      if (event.isComposing || busy || locked) return
      if (event.key === 'Escape' || event.key === 'Tab') {
        closePicker(picker)
      } else if (event.key === 'Enter') {
        event.preventDefault()
        select(kind, menu.children[picker.active]?.dataset.name ?? input.value)
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        if (menu.hidden) openPicker(kind)
        const options = menu.querySelectorAll('[role=option]')
        if (!options.length) return
        options[picker.active]?.classList.remove('active')
        const offset = event.key === 'ArrowDown' ? 1 : -1
        picker.active = Math.max(0, Math.min(options.length - 1, picker.active + offset))
        const active = options[picker.active]
        input.setAttribute('aria-activedescendant', active.id)
        active.classList.add('active')
        active.scrollIntoView({ block: 'nearest' })
      }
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
            renderChips(kind)
            changed()
          }
          message.textContent = result.commit ? `已删除并推送 · ${result.commit.slice(0, 7)}` : '已删除'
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
  manager.addEventListener('cancel', event => {
    if (busy) event.preventDefault()
  })

  return {
    receive,
    values: () => ({ category: pickers.category.selected[0] ?? '', tags: pickers.tags.selected }),
    restore(data) {
      const tags = typeof data.tags === 'string' ? data.tags.split(/[,，、]/u) : data.tags
      pickers.category.selected = typeof data.category === 'string' && data.category.trim() ? [data.category.trim()] : []
      pickers.tags.selected = Array.isArray(tags) ? [...new Set(tags.filter(tag => typeof tag === 'string').map(tag => tag.trim()).filter(Boolean))] : []
      for (const kind of kinds) {
        pickers[kind].input.value = ''
        closePicker(pickers[kind])
        renderChips(kind)
      }
    },
    setLocked(value) {
      locked = value
      for (const picker of Object.values(pickers)) closePicker(picker)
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
