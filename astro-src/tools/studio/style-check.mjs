// Run with the workbench active: node astro-src/tools/studio/style-check.mjs
import assert from 'node:assert/strict'

const origin = 'http://127.0.0.1:4783'
const page = await fetch(origin)
assert.equal(page.status, 200)
const html = await page.text()
assert.match(html, /href="\/blog\.css"/)
const manager = html.match(/<dialog id="post-manager"[\s\S]*?<\/dialog>/)?.[0]
assert.ok(manager)
assert.match(manager, /<header[\s\S]*id="close-manager"[\s\S]*id="post-search"[\s\S]*<\/header>/)
assert.match(manager, /<footer[\s\S]*id="post-pager"[\s\S]*<\/footer>/)

const styles = await fetch(origin + '/blog.css')
assert.equal(styles.status, 200)
const css = await styles.text()
assert.match(css, /font-family:\s*Xiaolai/)
assert.match(css, /\.site-noise/)

const font = css.match(/\/potato\/_astro\/[\w.-]+\.woff2/)?.[0]
assert.ok(font)
const asset = await fetch(origin + font, { headers: { Origin: 'null' } })
assert.equal(asset.status, 200)
assert.equal(asset.headers.get('content-type'), 'font/woff2')
assert.equal(asset.headers.get('access-control-allow-origin'), 'null')
assert.equal((await fetch(origin + '/potato/_astro/missing.test.woff2')).status, 404)
console.log('通过：工作台复用博客样式，沙盒预览可加载字体。')
