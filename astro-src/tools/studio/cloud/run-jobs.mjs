import { runMutation, snapshot } from './worker.mjs'
import { readHead } from './github.mjs'

const origin = 'https://potato-writing-studio.potato-writing-studio.workers.dev'
const token = process.env.GH_TOKEN
const headers = {
  'CF-Access-Client-Id': process.env.STUDIO_ACCESS_ID,
  'CF-Access-Client-Secret': process.env.STUDIO_ACCESS_SECRET,
  Authorization: 'Bearer ' + process.env.STUDIO_RUNNER_SECRET,
  'Content-Type': 'application/json',
}

async function relay(data) {
  const response = await fetch(origin + '/api/runner', {
    method: data === undefined ? 'GET' : 'POST',
    headers,
    body: data === undefined ? undefined : JSON.stringify(data),
    redirect: 'manual',
  })
  if (!response.ok) throw new Error('工作台队列 HTTP ' + response.status)
  return response.json()
}

const { job, head: previous } = await relay()
if (!job && previous === await readHead(token)) {
  console.log('changed=false')
  process.exit(0)
}
let result = null
let status = 'done'
if (job) {
  try {
    result = await runMutation(job.action, JSON.parse(job.payload), token)
  } catch (error) {
    status = 'failed'
    result = { error: error.status ? error.message : 'GitHub 操作失败，请重试。' }
  }
}
const { posts, photos, head } = await snapshot(token)
await relay({ id: job?.id, status, result, posts, photos, head })
console.log('head=' + head)
console.log('changed=' + Boolean(result?.commit))
