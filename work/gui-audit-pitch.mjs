#!/usr/bin/env node
/* work/gui-audit-pitch.mjs —— 俯仰（pitch）三条输入路径的自动化探针
 *
 * 覆盖：
 *   a) 按钮：地图工具「3D 斜视」→ map.getPitch() ≈ 45，并写入 sentinel.camera.enter；
 *   b) 键盘：聚焦同一按钮按 Enter 激活 → 同上（键盘用户与鼠标用户同一条测试断言）；
 *   c) 触屏手势：双指在画布上纵向拖拽（CDP Input.dispatchTouchEvent）→ pitch 变化 ≥ 5°，
 *      并写入 sentinel.camera.enter。这条是本次补上的空白：之前只测了按钮与键盘。
 *
 * 用法（先 node serve.mjs）：
 *   node work/gui-audit-pitch.mjs [--viewports=1440,390] [--out=work/gui-evidence/pitch.json]
 * 退出码：0 全路径通过；1 任一视口/路径失败。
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
  console.error(`[pitch] GE_BASE 不是合法 URL：${BASE}`)
  process.exit(2)
}

const DEFAULT_VIEWPORTS = [1440, 390]
const rawViewports = String(arg('viewports', DEFAULT_VIEWPORTS.join(',')))
  .split(',')
  .map((item) => Number(item.trim()))
const viewports = rawViewports.length && rawViewports.every((w) => Number.isInteger(w) && w >= 320 && w <= 2560)
  ? rawViewports.slice(0, 6)
  : DEFAULT_VIEWPORTS

const OUT = path.resolve(ROOT, arg('out', 'work/gui-evidence/pitch.json'))
mkdirSync(path.dirname(OUT), { recursive: true })

const TASK_URL = `${BASE}/workbench/?ge_debug=1#/workbench/demo-changsha-001`
const READY_SELECTOR = '.map-panel .status-chip[data-status="ready"]'
const PITCH_3D = 45
const PITCH_TOLERANCE = 3
const TOUCH_MIN_DELTA = 5

const browser = await require('playwright-core').chromium.launch({ executablePath: EDGE, headless: true })
const report = { at: new Date().toISOString(), base: BASE, viewports: [] }
let failed = false

const readPitch = (page) => page.evaluate(() => Number(window.__GE?.map?.getPitch?.() ?? Number.NaN))

async function resetPitch(page) {
  await page.evaluate(() => window.__GE?.map?.setPitch?.(0))
  await page.waitForFunction(() => Math.abs(Number(window.__GE?.map?.getPitch?.() ?? 0)) <= 1, null, { timeout: 8000 })
}

/* 视角证据：recordView() 每次落库都会向 __GE 写一条 `camera`（含 pitch），
 * 不依赖 sentinel.camera.enter —— 后者只在 2d/3d 大类切换时发，连续两次俯仰
 * （按钮 → 键盘）不会重复发，用来断言会漏。 */
async function cameraEvents(page) {
  return page.evaluate(() =>
    (window.__GE?.events?.() ?? [])
      .filter((item) => item.name === 'camera')
      .map((item) => ({ pitch: Number(item.detail?.pitch ?? Number.NaN), reason: item.detail?.reason })),
  )
}

async function waitForPitch(page, target, tolerance) {
  await page.waitForFunction(
    ({ target, tolerance }) => Math.abs(Number(window.__GE?.map?.getPitch?.() ?? 0) - target) <= tolerance,
    { target, tolerance },
    { timeout: 8000 },
  )
  return readPitch(page)
}

/* 双指纵向拖拽：两指同向移动，模拟 AMap 的触屏俯仰手势。
 * 实测方向：双指下拖拉高俯仰（上拖不动），故 dy 传正值。 */
async function twoFingerDrag(page, cdp, dy) {
  const canvas = page.locator('.map-canvas')
  await canvas.scrollIntoViewIfNeeded()
  const box = await canvas.boundingBox()
  if (!box || box.width < 40 || box.height < 40) throw new Error(`画布尺寸异常：${JSON.stringify(box)}`)
  const viewport = page.viewportSize()
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  if (cy < 0 || cy > viewport.height - 20) throw new Error(`画布不在视口内：cy=${Math.round(cy)} 视口高=${viewport.height}`)

  const points = (y) => [
    { x: Math.round(cx - 36), y: Math.round(y), radiusX: 10, radiusY: 10, force: 1, id: 0 },
    { x: Math.round(cx + 36), y: Math.round(y), radiusX: 10, radiusY: 10, force: 1, id: 1 },
  ]
  const steps = 12
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(cy) })
  for (let i = 1; i <= steps; i += 1) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(cy + (dy * i) / steps) })
    await page.waitForTimeout(24)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

for (const width of viewports) {
  const entry = { width, paths: {}, ok: false }
  const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: true })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (err) => errors.push(String(err)))
  const cdp = await context.newCDPSession(page)

  await page.goto(TASK_URL, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector(READY_SELECTOR, { timeout: 30_000 })
  await page.waitForFunction(() => Boolean(window.__GE && window.__GE.map), null, { timeout: 30_000 })
  await page.waitForTimeout(800)

  /* 打开「3D 研判」工具面板：三条路径共用同一组按钮。 */
  await page.locator('.map-tools .tool-action').first().click()
  await page.waitForSelector('#map-tools-view', { timeout: 8000 })
  const btn3d = page.locator('#map-tools-view .tool-btn').nth(1)
  const btn2d = page.locator('#map-tools-view .tool-btn').nth(0)

  /* a) 按钮路径 */
  await resetPitch(page)
  const beforeButton = (await cameraEvents(page)).length
  await btn3d.click()
  const buttonPitch = await waitForPitch(page, PITCH_3D, PITCH_TOLERANCE)
  /* 视角证据在镜头沉降 600ms 后才落库（captureView），等一拍再读事件。 */
  await page.waitForTimeout(1000)
  const buttonEvents = (await cameraEvents(page)).slice(beforeButton)
  entry.paths.button = {
    pitch: buttonPitch,
    recorded: buttonEvents.some((item) => item.pitch > 0),
    events: buttonEvents.length,
    ok: Math.abs(buttonPitch - PITCH_3D) <= PITCH_TOLERANCE && buttonEvents.some((item) => item.pitch > 0),
  }

  /* b) 键盘路径：先回 2D，再聚焦 3D 按钮按 Enter */
  await btn2d.click()
  await waitForPitch(page, 0, PITCH_TOLERANCE)
  const beforeKeyboard = (await cameraEvents(page)).length
  await btn3d.focus()
  await page.keyboard.press('Enter')
  const keyboardPitch = await waitForPitch(page, PITCH_3D, PITCH_TOLERANCE)
  await page.waitForTimeout(1000)
  const keyboardEvents = (await cameraEvents(page)).slice(beforeKeyboard)
  entry.paths.keyboard = {
    pitch: keyboardPitch,
    recorded: keyboardEvents.some((item) => item.pitch > 0),
    events: keyboardEvents.length,
    ok: Math.abs(keyboardPitch - PITCH_3D) <= PITCH_TOLERANCE && keyboardEvents.some((item) => item.pitch > 0),
  }

  /* c) 触屏手势路径：收起面板（点地图空白处）后双指纵向拖拽 */
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  await resetPitch(page)
  const beforeTouch = (await cameraEvents(page)).length
  let touchError = ''
  try {
    await twoFingerDrag(page, cdp, 150)
    await page.waitForFunction(() => Math.abs(Number(window.__GE?.map?.getPitch?.() ?? 0)) >= 1, null, { timeout: 8000 })
  } catch (err) {
    touchError = String(err?.message ?? err)
  }
  const touchPitch = await readPitch(page)
  await page.waitForTimeout(1000)
  const touchEvents = (await cameraEvents(page)).slice(beforeTouch)
  entry.paths.touch = {
    pitch: touchPitch,
    delta: Number.isFinite(touchPitch) ? Math.abs(touchPitch) : null,
    recorded: touchEvents.some((item) => item.pitch > 0),
    events: touchEvents.length,
    error: touchError || undefined,
    ok: Number.isFinite(touchPitch) && Math.abs(touchPitch) >= TOUCH_MIN_DELTA && touchEvents.some((item) => item.pitch > 0),
  }

  entry.errors = errors
  entry.ok = Object.values(entry.paths).every((item) => item.ok) && errors.length === 0
  if (!entry.ok) failed = true
  report.viewports.push(entry)

  console.log(
    `${entry.ok ? '✓' : '✗'} ${width}px  button=${entry.paths.button.pitch}° ` +
      `keyboard=${entry.paths.keyboard.pitch}° touch=${entry.paths.touch.pitch}° ` +
      `(touch error: ${entry.paths.touch.error ?? 'none'})`,
  )
  if (errors.length) for (const item of errors) console.log(`    ! ${item}`)
  await context.close()
}

report.passed = report.viewports.filter((item) => item.ok).length
writeFileSync(OUT, JSON.stringify(report, null, 2), 'utf8')
await browser.close()

console.log(`\n[pitch] ${report.passed}/${report.viewports.length} 视口三条路径全部通过`)
console.log(`[pitch] 明细：${path.relative(ROOT, OUT)}`)
if (failed) process.exit(1)
