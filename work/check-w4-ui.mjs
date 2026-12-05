#!/usr/bin/env node
/**
 * W4 UI 验收：不消耗高德配额，用演示模式跑完整交互链路。
 *
 * 覆盖 12 条里的第 4（图例在报告/工作台可见，本脚本只查报告侧文案）、6、7、9、10、12 条。
 * 前置：`node serve.mjs` 在 8787；本机有 Edge。
 * 用法：node work/check-w4-ui.mjs [--base=http://127.0.0.1:8787]
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { findBrowser } from './report-pdf.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const baseArg = process.argv.find((a) => a.startsWith('--base='))
const BASE = (baseArg ? baseArg.slice('--base='.length) : process.env.WORKBENCH_BASE || 'http://127.0.0.1:8787').replace(/\/$/, '')
const STAMP = new Date().toISOString().replace(/[:.]/g, '-')
const OUT_DIR = resolve(ROOT, 'work/acceptance')
const TASK_NAME = `W4 UI 验收 ${STAMP.slice(11, 16)}`

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`)
}

async function shot(page, name) {
  mkdirSync(OUT_DIR, { recursive: true })
  const file = resolve(OUT_DIR, `w4-ui-${name}-${STAMP}.png`)
  await page.screenshot({ path: file, fullPage: true })
  return file
}

async function main() {
  const browserPath = findBrowser()
  if (!browserPath) {
    console.error('[w4-ui] 未找到 Edge/Chromium')
    process.exit(2)
  }
  try {
    const health = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(5_000) })
    if (!health.ok) throw new Error(`health ${health.status}`)
  } catch (err) {
    console.error(`[w4-ui] 服务不可达：${BASE}（${err.message}）`)
    process.exit(2)
  }

  const browser = await chromium.launch({ executablePath: browserPath, headless: true, args: ['--no-sandbox'] })
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN' })
  const page = await context.newPage()
  const shots = []
  try {
    await page.goto(`${BASE}/workbench/#/tasks`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.task-card')
    record('任务列表可加载', (await page.locator('.task-card').count()) >= 1, `${await page.locator('.task-card').count()} 张卡片`)

    /* 演示模式：此处起不再发起采集请求，后续断网用例也不会烧配额 */
    await page.getByText('演示数据', { exact: true }).click()
    await page.waitForSelector('.demo-badge')
    record('演示模式标记可见', true, await page.locator('.demo-badge').innerText())
    record('演示模式横幅提示数据不可付费交付', (await page.locator('.el-alert').innerText()).includes('不能用于付费交付'))
    shots.push(await shot(page, 'tasks-demo'))

    /* 建任务 + 未纳输入 */
    await page.getByText('新建任务', { exact: true }).click()
    await page.waitForSelector('.el-dialog')
    await page.getByText('载入长沙三点', { exact: true }).click()
    /* 载入会覆盖任务名，因此先载入再改名为唯一值，避免列表里出现同名卡片 */
    await page.getByPlaceholder('任务名').fill(TASK_NAME)
    await page.getByPlaceholder(/客户口头承诺/).fill('物业口头承诺免租 2 个月\n隔壁档口共用排烟管道')
    await page.getByText('创建任务', { exact: true }).click()
    await page.waitForURL(/#\/workbench\//)
    await page.waitForSelector('.candidate-tab')
    record('建任务后进入工作台', true, page.url().split('#')[1])
    record('候选点 3 个', (await page.locator('.candidate-tab').count()) === 3, `${await page.locator('.candidate-tab').count()} 个`)
    record('新任务状态为「待采集」', (await page.locator('.page-head h2').innerText()).includes('待采集'))

    await page.getByText('生成报告', { exact: true }).click()
    await page.waitForURL(/#\/report\//)
    await page.waitForSelector('.sheet')
    const reportText = await page.locator('.sheet').innerText()
    record('未纳输入进入报告第五段', reportText.includes('物业口头承诺免租 2 个月') && reportText.includes('隔壁档口共用排烟管道'))
    record('未纳输入标注不参与判定', reportText.includes('未进入自动路由，未参与判定'))
    record('报告固定 6 段', (await page.locator('.report-section').count()) === 6, `${await page.locator('.report-section').count()} 段`)
    shots.push(await shot(page, 'report-unrouted'))

    /* 刷新保活 */
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.sheet')
    record('刷新后报告仍在（任务不丢）', (await page.locator('h1').innerText()).includes(TASK_NAME), TASK_NAME)

    /* 六态：已决策 → 已归档；归档后禁止再采集 */
    await page.goto(`${BASE}/workbench/#/tasks`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.task-card')
    await page.locator('.task-card', { hasText: '已决策' }).first().click()
    await page.waitForSelector('.page-head h2')
    record('示例任务处于「已决策」', (await page.locator('.page-head h2').innerText()).includes('已决策'))
    await page.getByText('归档', { exact: true }).click()
    await page.waitForFunction(() => document.querySelector('.page-head h2')?.textContent?.includes('已归档'))
    record('已决策 → 已归档可流转', (await page.locator('.page-head h2').innerText()).includes('已归档'))
    record('归档后采集按钮禁用', await page.getByText('采集当前候选', { exact: true }).isDisabled())

    /* 断网显式降级：切换实时采集 + 阻断 /api/**，采集应报错而不是静默成功 */
    await page.getByText('实时采集', { exact: true }).click()
    await page.route('**/api/**', (route) => route.abort())
    await page.goto(`${BASE}/workbench/#/tasks`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.task-card')
    record('断网后页面仍可用（未白屏）', (await page.locator('h2').first().innerText()).includes('选址任务'))

    await page.locator('.task-card', { hasText: TASK_NAME }).click()
    await page.waitForSelector('.page-head h2')
    await page.getByText('采集当前候选', { exact: true }).click()
    await page.waitForFunction(
      () => document.body.innerText.includes('网络不可达') || document.body.innerText.includes('请求超时'),
      undefined,
      { timeout: 15_000 },
    ).catch(() => {})
    const bodyText = await page.locator('.workbench').innerText()
    record('断网采集给出显式中文降级原因', bodyText.includes('网络不可达') || bodyText.includes('请求超时'))
    record('断网不写假 0（无「0 家」结论）', !/0\s*家（阈值/.test(bodyText))
    record('断网后不静默进入「已决策」', !(await page.locator('.page-head h2').innerText()).includes('已决策'))
    shots.push(await shot(page, 'offline-collect'))

    /* 页面不含安全密钥 */
    const html = await page.content()
    const cfg = await page.evaluate(() => JSON.stringify(window.__GE_AMAP_JSAPI__ || {}))
    record('页面不含 securityJsCode 明文', !html.includes('securityJsCode'))
    record('运行期配置不含密钥值', !/securityJsCode|securityJsCodeConfigured|security_code/i.test(cfg), '仅结构字段')

    await browser.close()
  } catch (err) {
    await browser.close().catch(() => {})
    console.error(`[w4-ui] 中断：${err.message}`)
    record('脚本执行完成', false, err.message)
  }

  const failed = results.filter((r) => !r.ok)
  mkdirSync(OUT_DIR, { recursive: true })
  const evidence = resolve(OUT_DIR, `w4-ui-${STAMP}.json`)
  writeFileSync(evidence, JSON.stringify({ ranAt: new Date().toISOString(), base: BASE, results, shots }, null, 2))
  console.log(`\n${results.length - failed.length}/${results.length} 项通过；证据：${evidence}`)
  if (failed.length) process.exit(1)
}

main().catch((err) => {
  console.error(`[w4-ui] 失败：${err.message}`)
  process.exit(1)
})
