const apiBase = 'https://api.github.com'
const repository = '/repos/Monicaxiux/potato'
export const postsDirectory = 'astro-src/src/content/blog/zh/'
const branch = 'heads/main'
export function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status })
}

export async function github(path, token, method = 'GET', data) {
  const response = await fetch(apiBase + path, {
    method,
    headers: {
      'Authorization': `Bearer ${token}`,
      'Accept': 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'Potato Writing Studio',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  })
  if (!response.ok) {
    if (response.status === 409 || response.status === 422 && path.endsWith('/' + branch))
      fail('博客刚有新改动，请刷新后重试。', 409)
    console.error('GitHub 操作失败', method, response.status)
    fail('连接 GitHub 失败，请稍后重试。', 502)
  }
  return response.json()
}

export async function readHead(token) {
  const ref = await github(repository + '/git/ref/' + branch, token)
  return ref.object.sha
}

export async function readTree(token, head) {
  const commit = await github(repository + '/git/commits/' + head, token)
  const tree = await github(repository + '/git/trees/' + commit.tree.sha + '?recursive=1', token)
  if (tree.truncated) fail('仓库文件列表不完整，操作已暂停。', 503)
  const entries = tree.tree.filter(item => item.type === 'blob' && /^100(?:644|755)$/.test(item.mode) &&
    item.path.startsWith(postsDirectory) && /\.mdx?$/.test(item.path))
  return { head, baseTree: commit.tree.sha, entries }
}

export async function readSources(token, tree, entries = tree.entries) {
  const sources = []
  for (let start = 0; start < entries.length; start += 40) {
    const batch = entries.slice(start, start + 40)
    const query = batch.map((entry, index) =>
      `p${index}: object(expression: ${JSON.stringify(tree.head + ':' + entry.path)}) { ... on Blob { oid text } }`,
    ).join('\n')
    const result = await github('/graphql', token, 'POST', {
      query: `{ repository(owner: "Monicaxiux", name: "potato") { ${query} } }`,
    })
    for (const [index, entry] of batch.entries()) {
      const blob = result.data?.repository?.['p' + index]
      if (blob?.oid !== entry.sha || typeof blob.text !== 'string') fail('GitHub 未返回完整文章，请稍后重试。', 502)
      sources.push({ ...entry, raw: blob.text })
    }
  }
  return sources
}

export async function commitFiles(token, base, changes, message) {
  const next = await github(repository + '/git/trees', token, 'POST', { base_tree: base.baseTree, tree: changes })
  const commit = await github(repository + '/git/commits', token, 'POST', { message, tree: next.sha, parents: [base.head] })
  await github(repository + '/git/refs/' + branch, token, 'PATCH', { sha: commit.sha, force: false })
  return commit.sha
}
