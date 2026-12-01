// 每篇文章一张唯一封面：按标题+日期哈希出一张渐变 SVG。
// 不依赖任何图床，同一篇文章每次生成的颜色都一样，不同文章不会撞图。
// 主题会在 before_post_render 里给没封面的文章塞默认封面，所以这里必须用更高优先级抢在前面。
const { createHash } = require('node:crypto')
const { mkdirSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const COVER_DIR = 'img/covers'
const SIDES = 1200
const COVER_RE = /^\/img\/covers\/([a-f0-9]{12})\.svg$/

function hashOf(seed) {
  return createHash('sha1').update(seed).digest()
}

function pick(bytes, salt, mod) {
  const d = hashOf(salt)
  return (d[0] * 256 + d[1]) % mod
}

function coverSvg(seed, title) {
  const h1 = pick(seed, seed, 360)
  const h2 = (h1 + 40 + pick(seed, seed + 'b', 120)) % 360
  const h3 = (h1 + 200 + pick(seed, seed + 'c', 80)) % 360
  const angle = pick(seed, seed + 'angle', 360)
  const safeTitle = title.replace(/[<>&"']/g, '')

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIDES}" height="${SIDES}" viewBox="0 0 ${SIDES} ${SIDES}">
  <defs>
    <linearGradient id="g" gradientTransform="rotate(${angle} 0.5 0.5)">
      <stop offset="0%" stop-color="hsl(${h1} 62% 46%)"/>
      <stop offset="55%" stop-color="hsl(${h2} 58% 38%)"/>
      <stop offset="100%" stop-color="hsl(${h3} 52% 26%)"/>
    </linearGradient>
    <radialGradient id="glow" cx="${20 + pick(seed, 'x', 60)}%" cy="${20 + pick(seed, 'y', 60)}%" r="${45 + pick(seed, 'r', 25)}%">
      <stop offset="0%" stop-color="hsl(${h2} 90% 72%)" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="hsl(${h3} 70% 40%)" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${SIDES}" height="${SIDES}" fill="url(#g)"/>
  <rect width="${SIDES}" height="${SIDES}" fill="url(#glow)"/>
  <circle cx="${pick(seed, 'cx', 900) + 150}" cy="${pick(seed, 'cy', 900) + 150}" r="${pick(seed, 'cr', 260) + 140}" fill="hsl(${h2} 80% 70%)" opacity="0.12"/>
  <circle cx="${pick(seed, 'dx', 900) + 150}" cy="${pick(seed, 'dy', 900) + 150}" r="${pick(seed, 'dr', 180) + 90}" fill="hsl(${h3} 85% 82%)" opacity="0.10"/>
  <text x="60" y="${SIDES - 70}" font-family="-apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif" font-size="52" fill="rgba(255,255,255,0.82)">${safeTitle}</text>
</svg>
`
}

function seedOf(data) {
  const date = data.date && data.date.format ? data.date.format('YYYY-MM-DD') : String(data.date || '')
  return `${data.title}|${date}`
}

hexo.extend.filter.register('before_post_render', data => {
  if (data.cover) return data
  const seed = seedOf(data)
  data.cover = `/${COVER_DIR}/${hashOf(seed).toString('hex').slice(0, 12)}.svg`
  return data
}, 9)

hexo.extend.filter.register('after_generate', () => {
  const dir = join(hexo.public_dir, COVER_DIR)
  mkdirSync(dir, { recursive: true })
  for (const post of hexo.locals.get('posts').toArray()) {
    const m = COVER_RE.exec(post.cover || '')
    if (!m) continue
    writeFileSync(join(dir, `${m[1]}.svg`), coverSvg(seedOf(post), post.title))
  }
})
