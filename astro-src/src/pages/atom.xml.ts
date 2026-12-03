import type { APIContext } from 'astro'
import { basePath, config } from '../config'
import { defaultLang } from '../i18n'
import { entrySlug, getBlogPosts } from '../lib/content'
import { localizedText, siteDescription } from '../lib/site'

function escapeXml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

export async function GET(_context: APIContext) {
  const posts = (await getBlogPosts(defaultLang)).sort(
    (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf(),
  )
  const origin = config.url
  const home = `${origin}${basePath}`
  const updated = posts[0]
    ? (posts[0].data.updatedDate ?? posts[0].data.pubDate).toISOString()
    : new Date().toISOString()
  const author = localizedText(config.author, defaultLang)
  const title = localizedText(config.title, defaultLang)

  const entries = posts
    .map((post) => {
      const url = `${origin}${basePath}posts/${entrySlug(post.id)}/`
      const stamp = (post.data.updatedDate ?? post.data.pubDate).toISOString()
      return `  <entry>
    <title>${escapeXml(post.data.title)}</title>
    <link href="${url}"/>
    <id>${url}</id>
    <updated>${stamp}</updated>
    <summary>${escapeXml(post.data.description)}</summary>
  </entry>`
    })
    .join('\n')

  const xml = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="zh-CN">
  <title>${escapeXml(title)}</title>
  <subtitle>${escapeXml(siteDescription(defaultLang))}</subtitle>
  <link href="${home}"/>
  <link rel="self" href="${home}atom.xml"/>
  <id>${home}</id>
  <updated>${updated}</updated>
  <author><name>${escapeXml(author)}</name></author>
${entries}
</feed>
`

  return new Response(xml, {
    headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' },
  })
}
