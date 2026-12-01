// The first paint is CSS-only. Show a thin bar only for PJAX requests that take a moment.
(() => {
  const root = document.documentElement
  let timer

  function reset() {
    clearTimeout(timer)
    return root.classList.remove('site-nav-loading', 'site-nav-finishing')
  }

  document.addEventListener('pjax:send', () => {
    reset()
    timer = setTimeout(() => root.classList.add('site-nav-loading'), 120)
  })
  document.addEventListener('pjax:complete', () => {
    clearTimeout(timer)
    if (root.classList.replace('site-nav-loading', 'site-nav-finishing')) {
      timer = setTimeout(reset, 180)
    }
  })
  window.addEventListener('pagehide', reset)
})()
