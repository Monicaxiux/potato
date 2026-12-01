// Keep the existing cover URLs; draw a small, self-hosted code editor for each post.
const { createHash } = require('node:crypto')
const { mkdirSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { escapeHTML } = require('hexo-util')

const COVER_DIR = 'img/covers'
const COVER_RE = /^\/img\/covers\/([a-f0-9]{12})\.svg$/
const snippets = {
  'ai-privacy-before-upload': ['const draft = redact(report);', 'if (isApproved(draft)) {', '  send(minimize(draft));', '}'],
  'ai-evals-with-failure-cases': ['const cases = loadFixtures();', 'for (const item of cases) {', '  assert.equal(run(item),', '    item.expected); }'],
  'ai-local-models-with-a-budget': ['const weightsGB = 8 * 4 / 8;', 'const peakGB = weightsGB', '  + cacheGB + runtimeGB;', 'const fits = peakGB < freeGB;'],
  'ai-rag-citations-first': ['const hits = retrieve(query);', 'const verified = hits.filter(', '  supportsClaim);', 'replyWithSources(verified);'],
  'ai-mcp-tool-permissions': ['const allowed = canRead(', '  user, projectId);', 'if (!allowed) deny();', 'else readStatus(projectId);'],
  'ai-agent-or-workflow': ['const notes = readSources();', 'const draft = summarize(notes);', 'if (approved(draft)) {', '  publish(draft); }'],
  'ai-coding-small-verifiable-changes': ['const req = submit(form);', 'submit(form); // duplicate', 'assert.equal(requests, 1);', 'await req;'],
  'ai-reasoning-models-when-to-use': ['const valid = slots.filter(', '  meetsAllConstraints);', 'const result = valid[0]', '  ?? "no solution";'],
  'ai-prompts-as-task-briefs': ['const brief = {', '  task: "extract actions",', '  source: meetingNotes,', '  missing: "unknown" };'],
  'ai-model-selection-with-real-tasks': ['const cases = realTasks();', 'for (const model of models) {', '  compare(model, cases);', '}'],
  'canvas-splash-and-selftest': ['assert.ok(findByClass(', '  tree, "splash-root"));', '// Remove the overlay at end.', 'assert.equal(render(), null);'],
  'hexo-8-anzhiyu-notes': ['const pkg = readPackage();', 'const isHexoSite = Boolean(', '  pkg.hexo && pkg.hexo.version', ');'],
  'mcp-server-design-notes': ['const list = playlists();', 'const { id } = pick(list);', '// Use IDs, not names.', 'addSongs(id, songIds);'],
  'rescue-a-blog-without-source': ['const config = {', '  root: "/potato/",', '  theme: "anzhiyu",', '  source_dir: "source" };'],
}

function colorize(line) {
  const tokens = /\/\/.*|"[^"\n]*"|\b(?:const|for|of|if|else|await|export|default)\b|\b\d+(?:\.\d+)?\b/g
  let cursor = 0
  let text = ''
  for (const match of line.matchAll(tokens)) {
    const token = match[0]
    const fill = token.startsWith('//') ? '#a0afc5' : token.startsWith('"') ? '#a8dfb7' : /^\d/.test(token) ? '#ffd08b' : '#c9b7ff'
    text += escapeHTML(line.slice(cursor, match.index)) + `<tspan fill="${fill}">${escapeHTML(token)}</tspan>`
    cursor = match.index + token.length
  }
  return text + escapeHTML(line.slice(cursor))
}

function coverSvg(post) {
  const topic = JSON.stringify([...post.slug].slice(0, 25).join(''))
  const lines = Object.hasOwn(snippets, post.slug) ? snippets[post.slug] : ['const topic =', `  ${topic};`, '', 'export default topic;']
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="336" viewBox="0 0 640 336">
  <title>${escapeHTML(post.title)}</title>
  <rect width="640" height="336" fill="#141a25"/>
  <rect x="19" y="24" width="602" height="288" rx="18" fill="#1a2332" stroke="#39465d" stroke-width="2"/>
  <path d="M20 84H620" stroke="#39465d" stroke-width="2"/>
  <circle cx="48" cy="54" r="6" fill="#f4a7a1"/>
  <circle cx="69" cy="54" r="6" fill="#f4cf91"/>
  <circle cx="90" cy="54" r="6" fill="#a8dfb7"/>
  <g font-family="ui-monospace, Menlo, Consolas, monospace">
    <text x="112" y="62" font-size="22" fill="#a0afc5">snippet.js</text>
    ${lines.map((line, i) => `<text x="47" y="${133 + i * 46}" font-size="22" fill="#a0afc5">${i + 1}</text><text x="88" y="${133 + i * 46}" font-size="26" fill="#e5edf8" xml:space="preserve">${colorize(line)}</text>`).join('\n    ')}
  </g>
</svg>
`
}

hexo.extend.filter.register('before_post_render', data => {
  if (data.cover || data.cover === false) return data
  const date = data.date && data.date.format ? data.date.format('YYYY-MM-DD') : String(data.date || '')
  const id = createHash('sha1').update(`${data.title}|${date}`).digest('hex').slice(0, 12)
  data.cover = `/${COVER_DIR}/${id}.svg`
  return data
}, 9)

hexo.extend.filter.register('after_generate', () => {
  const dir = join(hexo.public_dir, COVER_DIR)
  mkdirSync(dir, { recursive: true })
  for (const post of hexo.locals.get('posts').toArray()) {
    const match = COVER_RE.exec(post.cover || '')
    if (match) writeFileSync(join(dir, `${match[1]}.svg`), coverSvg(post))
  }
})
