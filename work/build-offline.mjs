#!/usr/bin/env node
/* work/build-offline.mjs —— 新产品的单文件离线包构建器
 *
 * 只装演示模式：三维地球 + 长沙三选一 + 展签。工作台依赖 /api/*，不在离线包内。
 * 做法：用 GE_OFFLINE=1 走 Vite 单入口（inlineDynamicImports）构建，然后把唯一的
 * JS / CSS 与 world.geojson、cities.json 内联进一个 HTML，file:// 双击即可打开。
 *
 * 用法：node work/build-offline.mjs
 * 产物：offline-preview/高德空间智能商业决策哨兵-演示离线版.html（纯构建产物，禁止手改）
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BUILD = path.join(ROOT, 'offline-build')
const OUT_DIR = path.join(ROOT, 'offline-preview')
const OUT = path.join(OUT_DIR, '高德空间智能商业决策哨兵-演示离线版.html')
const DATA_DIR = path.join(ROOT, 'app', 'public', 'demo')

function fail(message) {
  console.error('[offline] ' + message)
  process.exit(1)
}

function build() {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const result = spawnSync(npm, ['--prefix', 'app', 'run', 'build'], {
    cwd: ROOT,
    env: { ...process.env, GE_OFFLINE: '1' },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
  if (result.error) fail(`无法启动 Vite 构建：${result.error.message}`)
  if (result.status !== 0) fail(`Vite 离线构建失败（exit ${result.status}）`)
}

function readRequired(file, label) {
  if (!existsSync(file)) fail(`${label} 缺失：${path.relative(ROOT, file)}`)
  return readFileSync(file, 'utf8')
}

function localAsset(ref) {
  const clean = ref.replace(/^\.\//, '')
  return path.join(BUILD, clean)
}

function inlineOne(html, pattern, kind) {
  return html.replace(pattern, (tag) => {
    const ref = tag.match(/(?:src|href)=["']([^"']+)["']/)?.[1]
    if (!ref) fail(`无法从标签解析资源路径：${tag.slice(0, 120)}`)
    const body = readRequired(localAsset(ref), `${kind} 资源 ${ref}`)
    if (kind === 'css') return `<style>\n${body.replace(/<\/style/gi, '<\\/style')}\n</style>`
    return `<script type="module">\n${body.replace(/<\/script/gi, '<\\/script')}\n</script>`
  })
}

function main() {
  build()

  const world = JSON.parse(readRequired(path.join(DATA_DIR, 'world.geojson'), 'world.geojson'))
  const cityDoc = JSON.parse(readRequired(path.join(DATA_DIR, 'cities.json'), 'cities.json'))
  if (!Array.isArray(world.features) || world.features.length < 100) fail('world.geojson 要素不足')
  if (!Array.isArray(cityDoc.cities) || !cityDoc.cities.length) fail('cities.json 没有城市')

  let html = readRequired(path.join(BUILD, 'demo.html'), 'offline-build/demo.html')
  html = html.replace(/<link[^>]+rel=["']modulepreload["'][^>]*>\s*/gi, '')
  html = inlineOne(html, /<link[^>]+rel=["']stylesheet["'][^>]*>/gi, 'css')
  html = inlineOne(html, /<script[^>]+type=["']module["'][^>]*><\/script>/gi, 'js')

  const embedded = JSON.stringify({
    world,
    cities: cityDoc.cities,
    exhibition: cityDoc.exhibition ?? {},
  }).replace(/</g, '\\u003c')
  const dataScript = `<script>window.__DEMO_DATA__ = ${embedded};</script>`
  html = html.replace('<script type="module">', `${dataScript}\n<script type="module">`)

  const leftover = html.match(/<(?:script|link)[^>]+(?:src|href)=["'][^"']*assets\//i)
  if (leftover) {
    fail(`内联后仍有指向 assets/ 的脚本或样式引用：${leftover[0].slice(0, 160)}`)
  }

  mkdirSync(OUT_DIR, { recursive: true })
  writeFileSync(OUT, html, 'utf8')

  const size = statSync(OUT).size
  console.log(`[offline] 产物：${path.relative(ROOT, OUT)}`)
  console.log(`[offline] 体积：${(size / 1024).toFixed(1)} KB；${world.features.length} 要素 / ${cityDoc.cities.length} 城`)
}

main()
