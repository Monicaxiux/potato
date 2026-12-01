// Keep site-specific fixes out of the installed theme and generated files.
hexo.extend.injector.register('head_end', () => `<link rel="stylesheet" href="${hexo.config.root}css/reading.css">`)
hexo.extend.injector.register('body_end', () => `<script src="${hexo.config.root}js/page-loading.js" defer></script>`)
// 首页副标题打字机。不加 defer：要在首帧前清空静态文本，避免先闪一下全文再重打。
hexo.extend.injector.register('body_end', () => `<script src="${hexo.config.root}js/hero-typing.js"></script>`)

hexo.extend.filter.register('after_render:html', html => {
  const root = hexo.config.root
  const tags = Object.fromEntries(hexo.locals.get('tags').map(({ name, path }) => [name, root + path]))
  return html
    .replace(/(<div class="catalog-list-item"(?: id="[^"]*")?>\s*<a href=")\//g, `$1${root}`)
    .replace(/(<a class="catalog-more" href=")\/categories\//g, `$1${root}${hexo.config.category_dir}/`)
    .replace('<div id="local-search">', () => '<div id="local-search">' +
      `<script type="application/json" id="site-search-tags">${JSON.stringify(tags).replace(/</g, '\\u003c')}</script>`)
})
