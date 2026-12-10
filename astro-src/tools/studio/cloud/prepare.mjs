import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'

const here = import.meta.url
const destination = new URL('./.assets/', here)
const site = new URL('../../../dist/', here)
const { url, base } = JSON.parse(await readFile(new URL('../../../site.json', here), 'utf8'))
const html = await readFile(new URL('index.html', site), 'utf8')
const sheet = html.match(new RegExp(`href="${base}/(_astro/Layout\\.[\\w-]+\\.css)"`))?.[1]
if (!sheet) throw new Error('找不到博客样式。')
const css = await readFile(new URL(sheet, site), 'utf8')
await rm(destination, { recursive: true, force: true })
await mkdir(new URL('potato/_astro/', destination), { recursive: true })
for (const name of ['index.html', 'studio.css', 'studio.js', 'terms.js']) {
  await copyFile(new URL('../' + name, here), new URL(name, destination))
}
await copyFile(new URL('favicon.svg', site), new URL('favicon.svg', destination))
await copyFile(new URL(sheet, site), new URL('blog.css', destination))
const assets = new Set([...css.matchAll(new RegExp(`${base}/(_astro/[\\w.-]+\\.(?:woff2|png))`, 'g'))].map(match => match[1]))
for (const asset of assets) {
  await copyFile(new URL(asset, site), new URL('potato/' + asset, destination))
}

// Vite 给 Layout CSS 的文件名带内容哈希，主题样式一改就变。写回这里，免得预览样式悄悄 404。
const stylesheet = url + base + '/' + sheet
const wranglerFile = new URL('./wrangler.json', here)
const wrangler = await readFile(wranglerFile, 'utf8')
const updated = wrangler.replace(/"BLOG_STYLESHEET":\s*"[^"]*"/, `"BLOG_STYLESHEET": ${JSON.stringify(stylesheet)}`)
if (updated !== wrangler) await writeFile(wranglerFile, updated)
console.log(stylesheet)
