#!/usr/bin/env node
/* work/check-offline-demo.mjs —— 校验演示单文件离线包
 *
 *   A. 静态：文件存在、体积受控、内联数据 176/8、无外链、无 assets/ 残留
 *   B. 浏览器：file:// 打开（本机 Edge / 其他平台 playwright-core Chromium），地球 ready、C 铺放弃、地图如实降级、0 pageerror、0 外联
 *
 * 用法：node work/check-offline-demo.mjs
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const HTML = path.join(ROOT, 'offline-preview', '高德空间智能商业决策哨兵-演示离线版.html')
// 本机日常用 Edge 验「用户真实浏览器」；CI/非 Windows 用 playwright-core 自带 Chromium，
// 免得把 Windows 安装路径写死导致 Linux 上必然启动失败。
const LOCAL_EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BROWSER = process.env.CHECK_BROWSER || (process.platform === 'win32' && existsSync(LOCAL_EDGE) ? LOCAL_EDGE : '')
const require = createRequire(path.join(ROOT, 'package.json'))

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

if (!existsSync(HTML)) {
  console.error('  ✗ 离线包不存在：先运行 npm run offline:build')
  process.exit(1)
}
const html = readFileSync(HTML, 'utf8')
const bytes = statSync(HTML).size
ok(bytes > 300 * 1024 && bytes < 1400 * 1024, `体积 ${(bytes / 1024).toFixed(1)} KB 在 300–1400 KB`)
ok(!/<(?:script|link)[^>]+(?:src|href)=["']https?:/i.test(html), '无外部脚本/样式引用')
ok(!/<(?:script|link)[^>]+(?:src|href)=["'][^"']*assets\//i.test(html), '无 assets/ 相对引用')

const match = html.match(/window\.__DEMO_DATA__ = ([\s\S]*?);<\/script>/)
ok(!!match, '内联数据块存在')
let data = null
try { data = match ? JSON.parse(match[1]) : null } catch { data = null }
ok(!!data && data.world?.features?.length === 176, `世界要素 ${data?.world?.features?.length ?? 0} = 176`)
ok(!!data && data.cities?.length === 8, `城市 ${data?.cities?.length ?? 0} = 8`)

const browser = await require('playwright-core').chromium.launch(
  BROWSER ? { executablePath: BROWSER, headless: true } : { headless: true },
)
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
const errors = []
const external = []
page.on('pageerror', (err) => errors.push(String(err)))
page.on('request', (req) => { if (/^https?:/.test(req.url())) external.push(req.url()) })

try {
  await page.goto(pathToFileURL(HTML).href, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#globe-status[data-status="ready"]', { timeout: 30000 })
  ok(true, '地球 ready（file://）')
  const mapStatus = await page.$eval('#globe-status', (el) => el.textContent.trim())
  ok(/176/.test(mapStatus), `地球状态含 176 个国家`, mapStatus)

  await page.click('.candidate-card[data-site="site-c"]')
  await page.waitForTimeout(500)
  const detail = await page.$eval('.verdict-detail[data-site="site-c"]', (el) => el.textContent).catch(() => '')
  ok(/放弃/.test(detail) && /竞争/.test(detail), 'C 铺判定为放弃/竞争')
  const chip = await page.$eval('.map-panel .status-chip', (el) => el.textContent.trim()).catch(() => '')
  ok(chip === '未启用', '离线包地图如实降级', chip)

  /* 顶栏形态与线上一致：模式切换恒定渲染，离线包只是禁用（切过去只会白屏）。 */
  const pills = await page.$$eval('.mode-pill', (els) => els.map((el) => el.disabled)).catch(() => [])
  ok(pills.length === 2 && pills.every((disabled) => disabled === true),
    '离线包保留模式切换控件但全部禁用（顶栏形态不变）', JSON.stringify(pills))
} finally {
  await browser.close()
}

ok(errors.length === 0, '0 pageerror', errors.join(' | '))
ok(external.length === 0, '0 HTTP/HTTPS 外联', external.join(' | '))

console.log(`\n${pass}/${pass + fail} 项通过`)
if (fail) process.exit(1)
