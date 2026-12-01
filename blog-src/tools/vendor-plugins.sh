#!/bin/bash
# 一次性把主题用到的第三方库抓到 source/pluginsSrc/，之后构建与访客都不再依赖外部 CDN。
# 重新执行只会补齐缺失的文件。
set -euo pipefail

cd "$(dirname "$0")/.."
THEME="node_modules/hexo-theme-anzhiyu"
DEST="source/pluginsSrc"

node --input-type=module -e '
import { readFileSync, mkdirSync, existsSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

const theme = "node_modules/hexo-theme-anzhiyu"
const yaml = (await import("js-yaml")).default
const plugins = yaml.load(readFileSync(join(theme, "plugins.yml"), "utf8"))

// 只抓构建产物里真正引用的那些
const html = (await import("node:fs")).readdirSync("public", { recursive: true }).filter(f => f.endsWith(".html")).map(f => readFileSync("public/" + f, "utf8")).join("\n")
const wanted = new Set([...html.matchAll(/pluginsSrc\/([^"\x27]+)/g)].map(m => m[1]))

let ok = 0, skip = 0, fail = 0
for (const [key, cfg] of Object.entries(plugins)) {
  const rel = `${cfg.name}/${cfg.file}`
  if (!wanted.has(rel)) continue
  const out = join("source", "pluginsSrc", rel)
  if (existsSync(out)) { skip++; continue }
  const url = `https://cdn.cbd.int/${cfg.name}@${cfg.version}/${cfg.file}`
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const buf = Buffer.from(await res.arrayBuffer())
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, buf)
    ok++
    console.log("ok  ", key, "->", rel, (buf.length / 1024).toFixed(0) + "KB")
  } catch (e) {
    fail++
    console.error("FAIL", key, url, e.message)
  }
}
console.log(`\ndownloaded=${ok} cached=${skip} failed=${fail} wanted=${wanted.size}`)
'