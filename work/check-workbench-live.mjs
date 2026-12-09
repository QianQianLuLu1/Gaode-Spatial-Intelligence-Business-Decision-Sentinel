/* 真实数据验收：Edge + Playwright 驱动 /workbench/，逐候选触发 live 采集并核对证据模式。
   前置：node serve.mjs 已在 BASE 启动，且 .env 配好高德三密钥。
   用法：node work/check-workbench-live.mjs [--base=http://127.0.0.1:8787]
   输出：work/acceptance/live-<timestamp>.json + 截图；控制台不打印任何密钥。 */
import { mkdir, writeFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const baseArg = args.find((item) => item.startsWith('--base='))
const BASE = (baseArg ? baseArg.slice('--base='.length) : (process.env.WORKBENCH_BASE || 'http://127.0.0.1:8787')).replace(/\/$/, '')
const OUT = join(ROOT, 'work', 'acceptance')
const STAMP = new Date().toISOString().replace(/[:.]/g, '-')

const EDGE_CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean)
const edgePath = EDGE_CANDIDATES.find((item) => existsSync(item))
if (!edgePath) {
  console.error('未找到 Edge，可用 BROWSER_PATH 指定 Chromium 内核浏览器路径')
  process.exit(1)
}

await mkdir(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: edgePath, headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'zh-CN' })
/* REST 直调是无后端方案，Key 由页面 localStorage 提供；验收只在浏览器里种入环境变量里
   已有的 Web 服务 Key（不打印、不落盘），地图仍走服务端代理通道。 */
const restKey = (process.env.AMAP_MCP_WEB_SERVICE_KEY || process.env.AMAP_WEBSERVICE_KEY || process.env.AMAP_KEY || '').trim()
if (restKey) {
  await page.addInitScript((key) => {
    localStorage.setItem('sentinel.amap-keys.v1', JSON.stringify({ jsapiKey: '', securityJsCode: '', webServiceKey: key }))
  }, restKey)
}

const evidence = { base: BASE, checkedAt: new Date().toISOString(), candidates: [], map: {}, reportSections: 0, screenshots: [] }
const failures = []

async function shot(name, fullPage = false) {
  const file = join(OUT, `${name}-${STAMP}.png`)
  await page.screenshot({ path: file, fullPage })
  evidence.screenshots.push(file)
  return file
}

function note(ok, message) {
  if (!ok) failures.push(message)
  console.log(`${ok ? '✓' : '✗'} ${message}`)
}

try {
  await page.goto(BASE + '/workbench/', { waitUntil: 'domcontentloaded', timeout: 60_000 })
  /* hash 路由默认落在任务列表：先进入示例任务，再进工作台 */
  await page.waitForSelector('.task-card', { timeout: 20_000 })
  await page.getByRole('button', { name: '新建任务' }).click()
  await page.waitForSelector('.el-dialog', { timeout: 10_000 })
  await page.getByPlaceholder('任务名').fill(`W2 真实三点 ${STAMP}`)
  await page.getByRole('button', { name: '载入长沙三点' }).click()
  await page.getByRole('button', { name: '创建任务' }).click()
  await page.waitForSelector('.candidate-tab', { timeout: 30_000 })
  await page.waitForSelector('.candidate-tab', { timeout: 30_000 })
  await page.waitForTimeout(1200)

  const tabs = page.locator('.candidate-tab')
  const tabCount = await tabs.count()
  note(tabCount >= 1 && tabCount <= 3, `候选标签 ${tabCount} 个（1–3）`)

  const mapTag = await page.locator('.map-panel .status-chip').innerText().catch(() => 'unknown')
  evidence.map = { status: mapTag.trim() }
  note(['3D 已加载'].includes(mapTag.trim()), `地图状态：${mapTag.trim()}`)
  await shot('workbench-initial', true)

  for (let index = 0; index < tabCount; index += 1) {
    await tabs.nth(index).click()
    await page.waitForTimeout(1200)
    const name = (await page.locator('.candidate-tab.active').innerText()).split('\n')[0].trim()
    const before = await page.locator('.verdict').innerText()
    /* 清掉上一条消息，避免把上一候选的成功提示误读成本候选结果 */
    await page.locator('.el-message').first().waitFor({ state: 'detached', timeout: 6000 }).catch(() => {})
    /* 采集按钮有 idle/loading/success/error 四态，文案会变（采集中/已完成/重试）。 */
    await page.getByRole('button', { name: /采集当前候选|采集中|已完成|重试/ }).first().click()

    /* 采集按钮进入 loading，结束后出现 success/warning/error 消息 */
    await page.locator('.el-message').first().waitFor({ state: 'visible', timeout: 45_000 }).catch(() => {})
    const messages = await page.locator('.el-message').allInnerTexts()
    const message = messages.at(-1) ?? '（无消息）'
    await page.waitForTimeout(800)

    const after = await page.locator('.verdict').innerText()
    await page.locator('.rail-step').filter({ hasText: '气候' }).click()
    await page.waitForTimeout(300)
    const pageText = await page.locator('.page').innerText()
    const floodLine = pageText.split('\n').find((line) => line.includes('洪涝')) ?? ''
    const evidenceButton = page.getByRole('button', { name: /查看证据/ }).first()
    let drawerModes = []
    if (await evidenceButton.isEnabled().catch(() => false)) {
      await evidenceButton.click()
      await page.waitForSelector('.evidence-drawer', { timeout: 10_000 })
      drawerModes = await page.locator('.evidence-drawer .tag').allInnerTexts()
      await page.keyboard.press('Escape')
      /* ≥1280px 证据栏是常驻分栏，ESC 不会隐藏；这里只做尽力关闭，不作为失败条件。 */
      await page.waitForSelector('.evidence-drawer', { state: 'hidden', timeout: 3000 }).catch(() => {})
    }

    evidence.candidates.push({
      name,
      verdictBefore: before.replace(/\s+/g, ' ').slice(0, 120),
      verdictAfter: after.replace(/\s+/g, ' ').slice(0, 120),
      message: message.replace(/\s+/g, ' ').slice(0, 160),
      drawerModes,
      flood: floodLine.replace(/\s+/g, ' ').slice(0, 160),
    })
    note(!/429|失败|不可用/.test(message), `${name} 采集消息：${message.replace(/\s+/g, ' ').slice(0, 80)}`)
    note(floodLine.length > 0, `${name} 洪涝口径：${floodLine.replace(/\s+/g, ' ').slice(0, 80) || '未出现'}`)
    await shot(`workbench-${index + 1}`, true)
  }

  const realEvidence = evidence.candidates.filter((item) => item.drawerModes.some((mode) => mode === '实时' || mode === '缓存')).length
  const fresh = evidence.candidates.filter((item) => item.drawerModes.includes('实时')).length
  note(realEvidence === evidence.candidates.length, `${realEvidence}/${evidence.candidates.length} 个候选出现真实证据（其中 ${fresh} 个为实时，其余为服务端缓存）`)

  await page.getByRole('button', { name: '生成报告' }).click()
  await page.waitForSelector('.report-section', { timeout: 15_000 })
  evidence.reportSections = await page.locator('.report-section').count()
  note(evidence.reportSections === 6, `报告固定段数 ${evidence.reportSections}/6`)
  await shot('report', true)
} catch (err) {
  failures.push(err instanceof Error ? err.message : String(err))
  console.error('验收执行失败：', err)
  await shot('failure', true).catch(() => {})
}

evidence.failures = failures
const jsonPath = join(OUT, `live-${STAMP}.json`)
await writeFile(jsonPath, JSON.stringify(evidence, null, 2), 'utf8')
await browser.close()

console.log(`\n证据：${jsonPath}`)
if (failures.length) {
  console.error(`失败 ${failures.length} 项`)
  process.exit(1)
}
console.log('真实数据验收通过')
