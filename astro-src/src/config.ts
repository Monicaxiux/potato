import site from '../site.json'

const base = `${site.base.replace(/\/+$/, '')}/`

export const basePath = base
export const siteBase = site.base

export const config = {
  defaultLocale: 'zh',
  locales: ['zh', 'zh-tw'],
  title: {
    zh: '破忒头的小站',
    'zh-tw': '破忒頭的小站',
  },
  description: {
    default: '记下踩过的坑，也记下想明白的事',
    zh: '记下踩过的坑，也记下想明白的事',
    'zh-tw': '記下踩過的坑，也記下想明白的事',
  },
  favicon: [
    { href: `${base}favicon.svg`, type: 'image/svg+xml' },
    { href: `${base}favicon.ico` },
  ],

  url: site.url,
  author: {
    zh: '破忒头',
    'zh-tw': '破忒頭',
  },
  blog: {
    // A positive integer, or 'all' to show every post.
    perPage: 7,
  } satisfies { perPage: number | 'all' },
  // Excalifont for Latin. Xiaolai, slightly larger, for other scripts.
  handwriting: true,
  nav: ['home', 'archive', 'tags', 'photography', 'about'],
}
