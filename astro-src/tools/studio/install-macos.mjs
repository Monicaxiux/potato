#!/usr/bin/env bun
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, renameSync } from 'node:fs'
import { homedir, userInfo } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'darwin') throw new Error('此安装程序需要 macOS。')
const studio = dirname(fileURLToPath(import.meta.url))
const engine = (await Bun.file(join(studio, '../../node_modules/astro/package.json')).json()).engines.node
const nodes = execFileSync('/usr/bin/which', ['-a', 'node'], { encoding: 'utf8' }).trim().split('\n')
const node = nodes.find(bin => Bun.semver.satisfies(execFileSync(bin, ['--version'], { encoding: 'utf8' }).trim(), engine))
if (!node) throw new Error(`请先安装符合 Astro 要求的 Node.js ${engine}。`)

const label = 'local.potetou.blog-studio'
const domain = `gui/${userInfo().uid}`
const plist = join(homedir(), 'Library/LaunchAgents', `${label}.plist`)
const log = join(homedir(), 'Library/Logs', `${label}.log`)
const url = 'http://127.0.0.1:4783/'
const run = (...args) => execFileSync('/bin/launchctl', args, { stdio: 'inherit' })
const loaded = spawnSync('/bin/launchctl', ['print', `${domain}/${label}`], { encoding: 'utf8' })
const listener = spawnSync('/usr/sbin/lsof', ['-nP', '-t', '-iTCP:4783', '-sTCP:LISTEN'], { encoding: 'utf8' }).stdout.trim()
if (listener && listener !== loaded.stdout.match(/^\s*pid = (\d+)$/m)?.[1]) {
  throw new Error(`端口 4783 已被其他进程占用，PID ${listener}。`)
}

mkdirSync(dirname(plist), { recursive: true })
mkdirSync(dirname(log), { recursive: true })
const config = {
  Label: label,
  ProgramArguments: [node, join(studio, 'server.mjs')],
  RunAtLoad: true,
  KeepAlive: true,
  EnvironmentVariables: { PATH: [dirname(node), dirname(process.execPath), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':') },
  StandardOutPath: log,
  StandardErrorPath: log,
}
execFileSync('/usr/bin/plutil', ['-convert', 'xml1', '-o', plist + '.tmp', '-'], { input: JSON.stringify(config) })
renameSync(plist + '.tmp', plist)
if (loaded.status === 0) run('bootout', `${domain}/${label}`)
run('enable', `${domain}/${label}`)
run('bootstrap', domain, plist)
for (let i = 0; i < 20; i++) {
  if (spawnSync('/usr/bin/curl', ['--noproxy', '*', '-fsS', '--max-time', '2', url], { stdio: 'ignore' }).status === 0) {
    console.log(`登录自启已启用：${url}\n服务日志：${log}`)
    process.exit(0)
  }
  await Bun.sleep(500)
}
throw new Error(`工作台未就绪，请查看 ${log}。`)
