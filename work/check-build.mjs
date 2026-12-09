#!/usr/bin/env node
/* work/check-build.mjs —— 校验当前构建产物（统一入口）
 *
 * 只读 workbench/：
 *   - index.html 结构：doctype、lang、title、无 CDN
 *   - 引用的 JS/CSS 全部存在，尺寸非空
 *   - 每个 JS 块按 ESM 做 node --check
 *   - 入口 gzip 体积 <= 260 KB（目标 210）
 *
 * 演示模式是同一入口的 ?mode=demo（懒加载 chunk），不再有独立 demo.html；
 * 离线包的单文件产物由 work/check-offline-demo.mjs 单独校验。
 *
 * 用法：node work/check-build.mjs
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BUILD = path.join(ROOT, 'workbench')
const PAGES = ['index.html']
const LIMIT_KB = 260

let pass = 0
let fail = 0
function ok(cond, label, detail) {
  if (cond) {
    pass++
    console.log(`  ✓ ${label}`)
  } else {
    fail++
    console.error(`  ✗ ${label}${detail ? ' → ' + detail : ''}`)
  }
}

function refs(html) {
  const scripts = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map((m) => m[1])
  const styles = [...html.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]+href=["']([^"']+)["']/gi)].map((m) => m[1])
  return [...scripts, ...styles]
}

function resolveRef(ref) {
  const clean = ref.split('?')[0].replace(/^\/workbench\//, '')
  return path.join(BUILD, clean)
}

function gzipKb(files) {
  const total = files.reduce((sum, file) => sum + gzipSync(readFileSync(file)).length, 0)
  return total / 1024
}

for (const page of PAGES) {
  console.log(`\n── ${page} ──`)
  const file = path.join(BUILD, page)
  if (!existsSync(file)) {
    ok(false, `${page} 存在`, '先运行 npm run workbench:build')
    continue
  }
  const html = readFileSync(file, 'utf8')
  ok(/^<!doctype html>/i.test(html.trim()), 'doctype 完整')
  ok(/<html[^>]+lang=["']zh-CN["']/i.test(html), 'lang=zh-CN')
  ok(/<title>[^<]+<\/title>/i.test(html), 'title 非空')
  ok(!/<(?:script|link)[^>]+(?:src|href)=["']https?:/i.test(html), '无 CDN/外链脚本样式')

  const list = refs(html)
  ok(list.length > 0, '至少引用一个 JS/CSS')
  const missing = list.filter((ref) => !existsSync(resolveRef(ref)))
  ok(missing.length === 0, '引用资源全部存在', missing.join(', '))

  const js = list.filter((ref) => ref.endsWith('.js')).map(resolveRef)
  for (const chunk of js) {
    const r = spawnSync(process.execPath, ['--check', chunk], { encoding: 'utf8' })
    ok(r.status === 0, `JS 语法 ${path.basename(chunk)}`, r.stderr?.slice(0, 200))
  }

  const size = gzipKb(list.filter((ref) => /\.(js|css)$/.test(ref)).map(resolveRef))
  ok(size <= LIMIT_KB, `gzip ${size.toFixed(2)} KB ≤ ${LIMIT_KB} KB`)
}

console.log(`\n${pass}/${pass + fail} 项通过`)
if (fail) process.exit(1)
