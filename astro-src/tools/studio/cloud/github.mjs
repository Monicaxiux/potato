const apiBase = 'https://api.github.com'
const repository = '/repos/Monicaxiux/potato'
export const postsDirectory = 'astro-src/src/content/blog/zh/'
export const photosDirectory = 'astro-src/src/content/photos/zh/'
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

export async function readTree(token, head, directory = postsDirectory) {
  const commit = await github(repository + '/git/commits/' + head, token)
  const tree = await github(repository + '/git/trees/' + commit.tree.sha + '?recursive=1', token)
  if (tree.truncated) fail('仓库文件列表不完整，操作已暂停。', 503)
  const entries = tree.tree.filter(item => item.type === 'blob' && /^100(?:644|755)$/.test(item.mode) &&
    item.path.startsWith(directory) && /\.mdx?$/.test(item.path))
  return { head, baseTree: commit.tree.sha, entries }
}

// 照片这类内容不在 posts 目录，需要仓库里全部文件路径来判断重名。
export async function readPaths(token, head) {
  const tree = await readTree(token, head)
  const result = await github(repository + '/git/trees/' + tree.baseTree + '?recursive=1', token)
  if (result.truncated) fail('仓库文件列表不完整，操作已暂停。', 503)
  return result.tree.filter(item => item.type === 'blob').map(item => item.path)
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

// 图片这类二进制内容不能内联在 tree 里，要先建 blob 再引用它的 sha。
export async function createBlob(token, content, encoding) {
  const blob = await github(repository + '/git/blobs', token, 'POST', { content, encoding })
  return blob.sha
}

export async function commitFiles(token, base, changes, message) {
  const next = await github(repository + '/git/trees', token, 'POST', { base_tree: base.baseTree, tree: changes })
  const commit = await github(repository + '/git/commits', token, 'POST', { message, tree: next.sha, parents: [base.head] })
  await github(repository + '/git/refs/' + branch, token, 'PATCH', { sha: commit.sha, force: false })
  return commit.sha
}
