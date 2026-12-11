#!/usr/bin/env node
/* work/check-build.mjs —— 校验当前构建产物（统一入口）+ 归档能力禁用静态断言
 *
 * 只读 workbench/：
 *   - index.html 结构：doctype、lang、title、无 CDN
 *   - 引用的 JS/CSS 全部存在，尺寸非空
 *   - 每个 JS 块按 ESM 做 node --check
 *   - 入口 gzip 体积 <= 260 KB（目标 210）
 *
 * 另读 app/src + serve.mjs（S0 护栏）：
 *   - 源码不出现 earth.* 设置键（旧页已删除，出现即回归）
 *   - 源码不出现 GLCustomLayer 标识（自管 GL 上下文那套心智的载体）
 *   判据来自 work/lib/guard-patterns.mjs，与 check-controls.mjs 共用同一份。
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
import { scanForbidden, walkSource } from './lib/guard-patterns.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BUILD = path.join(ROOT, 'workbench')
const PAGES = ['index.html']
const LIMIT_KB = 260

/* 归档能力禁用的扫描范围：主链路源码 + 本地服务入口。 */
const SOURCE_DIRS = [path.join(ROOT, 'app', 'src')]
const SOURCE_FILES = [path.join(ROOT, 'serve.mjs')]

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

/* ── 归档能力禁用断言（S0 护栏）───────────────────────────────────
 * 旧页已于 2026-12-09 删除，它携带的 earth.* 设置键与 GLCustomLayer 共享上下文
 * 不属于当前产品承诺。这两条断言把「不得回归」锁死：新增代码一旦重新引入，
 * 这里立刻报红并给出行号，而不是等到有人读旧文档后把多引擎视图互斥搬回来。
 *
 * 与 check-controls.mjs 的分工：那边管设置面板的控件形态与 earth.*，这边是
 * 产物关的统一入口；判据共用 work/lib/guard-patterns.mjs，不会各写一份后分叉。 */
console.log('\n── 归档能力禁用（源码）──')
const sources = []
for (const dir of SOURCE_DIRS) {
  if (existsSync(dir)) sources.push(...walkSource(dir))
}
for (const file of SOURCE_FILES) {
  if (existsSync(file)) sources.push(file)
}

if (sources.length === 0) {
  ok(false, '主链路源码可扫描', 'app/src 与 serve.mjs 都不存在，护栏无法生效')
} else {
  const rel = (file) => path.relative(ROOT, file).split('\\').join('/')
  /* 判据定义文件自身必然含有 earth. 与 GLCustomLayer 字面量，按内容豁免；
     它在 work/lib/ 下，本就不在扫描范围内，这里只是防御路径调整后的误报。 */
  const hits = scanForbidden(sources, rel, {
    skip: (_line, file) => rel(file).startsWith('work/lib/'),
  })
  const earthHits = hits.filter((hit) => hit.rule === 'earth.*')
  const glHits = hits.filter((hit) => hit.rule === 'GLCustomLayer')

  ok(
    earthHits.length === 0,
    `源码无 earth.* 键（扫描 ${sources.length} 文件）`,
    earthHits.map((hit) => `${hit.file}:${hit.line} → ${hit.text}`).join(' | '),
  )
  ok(
    glHits.length === 0,
    '源码无 GLCustomLayer 标识',
    glHits.map((hit) => `${hit.file}:${hit.line} → ${hit.text}`).join(' | '),
  )
}

console.log(`\n${pass}/${pass + fail} 项通过`)
if (fail) process.exit(1)
