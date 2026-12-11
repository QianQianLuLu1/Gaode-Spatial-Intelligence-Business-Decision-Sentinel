#!/usr/bin/env node
/* work/gui-audit-map-hidden.mjs —— 地图面板 0×0 仍渲染时的未捕获异常探针
 *
 * 背景：报告面板与窄屏布局用「隐藏不卸载」保地图实例（GC-6），容器会被压成 0×0。
 * 若此期间 AMap/Loca 仍按 0 尺寸投影，会抛 `Invalid Object: Pixel(NaN, NaN)` /
 * `LngLat(NaN, NaN)`，每个视口各 1 条，属于用户可见的控制台错误。
 *
 * 断言：
 *   (1) 场景 A：把 .map-panel 内联 display:none（容器 0×0）并等 2s，新增 pageerror = 0；
 *   (2) 场景 B：点「报告」让 .work-grid 变 0×0 并等 2s，新增 pageerror = 0；
 *   (3) 场景 A 恢复可见后地图仍可用（getSize 宽高 > 0、pitch 有限），新增 pageerror = 0；
 *   (4) 加载完成到 ready 之间不得有 pageerror。
 *
 * 用法：先 node serve.mjs，再
 *   node work/gui-audit-map-hidden.mjs [--viewports=1440,1000,768,390] [--out=work/gui-evidence/loca-hidden.json]
 * 退出码：0 全部通过；1 任一断言失败或页面未就绪。
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const require = createRequire(path.join(ROOT, 'package.json'))

function arg(name, fallback) {
  const hit = process.argv.find((item) => item.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : fallback
}

const BASE = process.env.GE_BASE || 'http://127.0.0.1:8787'
if (!/^https?:\/\//i.test(BASE)) {
  console.error(`[map-hidden] GE_BASE 不是合法 URL：${BASE}`)
  process.exit(2)
}

/* 视口参数校验：正整数、320–2560、最多 6 个；非法直接回落默认值。 */
const DEFAULT_VIEWPORTS = [1440, 1000, 768, 390]
const rawViewports = String(arg('viewports', DEFAULT_VIEWPORTS.join(',')))
  .split(',')
  .map((item) => Number(item.trim()))
const viewports = rawViewports.length && rawViewports.every((w) => Number.isInteger(w) && w >= 320 && w <= 2560)
  ? rawViewports.slice(0, 6)
  : DEFAULT_VIEWPORTS

const OUT = path.resolve(ROOT, arg('out', 'work/gui-evidence/loca-hidden.json'))
mkdirSync(path.dirname(OUT), { recursive: true })

const TASK_URL = `${BASE}/workbench/?ge_debug=1#/workbench/demo-changsha-001`
const READY_SELECTOR = '.map-panel .status-chip[data-status="ready"]'

const browser = await require('playwright-core').chromium.launch({ executablePath: EDGE, headless: true })
const report = { at: new Date().toISOString(), base: BASE, viewports: [] }

function note(err) {
  const stack = typeof err?.stack === 'string' ? err.stack.split('\n').slice(0, 3).join(' | ') : ''
  return { message: String(err), stack }
}

async function openReady(width) {
  const context = await browser.newContext({ viewport: { width, height: 900 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (err) => errors.push(note(err)))
  await page.goto(TASK_URL, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector(READY_SELECTOR, { timeout: 30_000 })
  await page.waitForFunction(() => Boolean(window.__GE && window.__GE.map), null, { timeout: 30_000 })
  await page.waitForTimeout(1200)
  return { context, page, errors }
}

async function mapAlive(page) {
  return page.evaluate(() => {
    const map = window.__GE?.map
    const size = map?.getSize?.()
    const pitch = map?.getPitch?.()
    return {
      width: Number(size?.width ?? 0),
      height: Number(size?.height ?? 0),
      pitch,
      finitePitch: typeof pitch === 'number' && Number.isFinite(pitch),
    }
  })
}

let failed = false

for (const width of viewports) {
  const entry = { width, baseline: null, hiddenPanel: null, reportPanel: null, restore: null, alive: null, errors: [] }

  /* 场景 A + 恢复：同一页面，按增量计错误，能同时验证 pause/resume 不互相污染。 */
  {
    const { context, page, errors } = await openReady(width)
    entry.baseline = errors.length

    const box = await page.evaluate(() => {
      const host = document.querySelector('.map-canvas')
      host.style.outline = ''
      const panel = document.querySelector('.map-panel')
      panel.style.display = 'none'
      const rect = host.getBoundingClientRect()
      return { width: Math.round(rect.width), height: Math.round(rect.height) }
    })
    await page.waitForTimeout(2000)
    entry.hiddenPanel = errors.length - entry.baseline
    entry.hiddenBox = box

    await page.evaluate(() => {
      document.querySelector('.map-panel').style.display = ''
    })
    await page.waitForTimeout(1600)
    entry.restore = errors.length - entry.baseline - entry.hiddenPanel
    entry.alive = await mapAlive(page)
    entry.errors = errors
    await context.close()
  }

  /* 场景 B：真实入口（报告面板）隐藏工作网格，单独页面以隔离开关错误。 */
  {
    const { context, page, errors } = await openReady(width)
    const before = errors.length
    await page.locator('.head-actions button', { hasText: /报告|Report/ }).first().click()
    await page.waitForSelector('.report-page', { timeout: 15_000 })
    const hidden = await page.evaluate(() => {
      const rect = document.querySelector('.map-canvas').getBoundingClientRect()
      return { width: Math.round(rect.width), height: Math.round(rect.height) }
    })
    await page.waitForTimeout(2000)
    entry.reportPanel = errors.length - before
    entry.reportBox = hidden
    entry.errors.push(...errors.slice(before))
    await context.close()
  }

  const ok =
    entry.baseline === 0 &&
    entry.hiddenPanel === 0 &&
    entry.reportPanel === 0 &&
    entry.restore === 0 &&
    entry.hiddenBox.width === 0 &&
    entry.hiddenBox.height === 0 &&
    entry.alive?.width > 0 &&
    entry.alive?.height > 0 &&
    entry.alive?.finitePitch
  entry.ok = ok
  if (!ok) failed = true
  report.viewports.push(entry)
  console.log(
    `${ok ? '✓' : '✗'} ${width}px  baseline=${entry.baseline} hidden=${entry.hiddenPanel} ` +
      `report=${entry.reportPanel} restore=${entry.restore} ` +
      `box=${entry.hiddenBox.width}×${entry.hiddenBox.height} alive=${entry.alive?.width}×${entry.alive?.height}`,
  )
  for (const item of entry.errors) console.log(`    ! ${item.message}\n      ${item.stack}`)
}

report.total = report.viewports.reduce(
  (sum, item) => sum + item.baseline + item.hiddenPanel + item.reportPanel + item.restore,
  0,
)
report.passed = report.viewports.filter((item) => item.ok).length
writeFileSync(OUT, JSON.stringify(report, null, 2), 'utf8')
await browser.close()

console.log(`\n[map-hidden] ${report.passed}/${report.viewports.length} 视口通过；未捕获异常合计 ${report.total} 条`)
console.log(`[map-hidden] 明细：${path.relative(ROOT, OUT)}`)
if (failed) process.exit(1)
