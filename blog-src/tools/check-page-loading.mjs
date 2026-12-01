import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const document = new EventTarget()
const window = new EventTarget()
const classes = new Set()
const pending = new Map()
let timer = 0

runInNewContext(readFileSync(new URL('../source/js/page-loading.js', import.meta.url), 'utf8'), {
  document: Object.assign(document, { documentElement: { classList: {
    add: name => classes.add(name),
    remove: (...names) => names.forEach(name => classes.delete(name)),
    replace: (from, to) => classes.delete(from) && !!classes.add(to),
  } } }),
  window,
  setTimeout(fn, delay) { pending.set(++timer, { fn, delay }); return timer },
  clearTimeout(id) { pending.delete(id) },
})

const fire = name => document.dispatchEvent(new Event(name))
function tick(delay) {
  assert.equal(pending.size, 1)
  const [id, task] = pending.entries().next().value
  assert.equal(task.delay, delay)
  pending.delete(id)
  task.fn()
}

fire('pjax:send')
fire('pjax:complete')
assert.equal(pending.size, 0)
assert.equal(classes.size, 0)

fire('pjax:send')
tick(120)
assert.deepEqual([...classes], ['site-nav-loading'])
fire('pjax:complete')
assert.deepEqual([...classes], ['site-nav-finishing'])
tick(180)
assert.equal(classes.size, 0)

fire('pjax:send')
tick(120)
window.dispatchEvent(new Event('pagehide'))
assert.equal(pending.size, 0)
assert.equal(classes.size, 0)
console.log('Page-loading state checks passed')
