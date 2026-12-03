import { defineMiddleware } from 'astro:middleware'
import { defaultLang, isLocale } from './i18n'

// The default locale from src/config.ts is served at `/`. Pages are still
// rendered from the /<locale> route, so unprefixed requests are rewritten
// there without changing the address. The site is mounted under BASE_URL,
// which Astro includes in the request pathname, so strip it first.
export const onRequest = defineMiddleware((context, next) => {
  const base = import.meta.env.BASE_URL.replace(/\/+$/, '')
  let { pathname } = context.url
  if (base && (pathname === base || pathname.startsWith(`${base}/`))) {
    pathname = pathname.slice(base.length) || '/'
  }
  if (/\.[^/]+$/.test(pathname)) return next()
  const segment = pathname.split('/').filter(Boolean)[0]
  if (segment && isLocale(segment)) return next()
  const target =
    pathname === '/' ? `/${defaultLang}/` : `/${defaultLang}${pathname}`
  return context.rewrite(target)
})
