/* W1 商场链路 UI 验收：新建商场任务、真实采集、未纳输入进报告、六态流转。
   前置：node serve.mjs 已在 8787 启动，.env 配好高德三密钥。
   用法：node work/check-workbench-w1.mjs [--base=http://127.0.0.1:8787]
   输出：work/acceptance/w1-<timestamp>.json + 截图；不打印密钥。 */
import { mkdir, writeFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const baseArg = args.find((item) => item.startsWith('--base='))
const proxyMode = args.includes('--no-mall-name')
const prefix = proxyMode ? 'w2-proxy' : 'w1'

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
const browser = await chromium.launch({
  executablePath: edgePath,
  headless: true,
  args: ['--disable-gpu', '--disable-software-rasterizer'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'zh-CN' })
const evidence = { base: BASE, checkedAt: new Date().toISOString(), statuses: [], mall: {}, unrouted: [], reportSections: 0, screenshots: [] }
const failures = []

async function shot(name, fullPage = true) {
  const file = join(OUT, `${prefix}-${name}-${STAMP}.png`)
  await page.screenshot({ path: file, fullPage })
  evidence.screenshots.push(file)
}

function note(ok, message) {
  if (!ok) failures.push(message)
  console.log(`${ok ? '✓' : '✗'} ${message}`)
}

async function statusText() {
  return (await page.locator('.page-head h2 .tag').first().innerText()).trim()
}

try {
  await page.goto(BASE + '/workbench/', { waitUntil: 'domcontentloaded', timeout: 60_000 })
  await page.waitForSelector('.task-card', { timeout: 20_000 })
  await page.getByRole('button', { name: '新建任务' }).click()
  await page.locator('.el-dialog').waitFor({ state: 'visible', timeout: 10_000 })

  await page.getByPlaceholder('任务名').fill(proxyMode ? 'W2 商场代理验收' : 'W1 商场链路验收')
  await page.locator('.form-grid label').filter({ hasText: '任务类型' }).locator('.el-select').click()
  await page.locator('.el-select-dropdown:visible .el-select-dropdown__item').filter({ hasText: '商场店' }).click()
  await page.waitForSelector('.mall-grid', { timeout: 5_000 })

  await page.getByPlaceholder('候选点名').fill('长沙IFS L3 铺')
  await page.getByPlaceholder('地址（用于地理编码）').fill('长沙市芙蓉区长沙IFS国金中心')
  await page.getByPlaceholder('经度 GCJ-02').fill('112.976763')
  await page.getByPlaceholder('纬度 GCJ-02').fill('28.192806')
  await page.getByPlaceholder('租金 元/月').fill('38000')
  await page.getByPlaceholder('面积 ㎡').fill('45')
  await page.getByPlaceholder('租期 年').fill('3')
  if (!proxyMode) await page.getByPlaceholder('父级商场（如 长沙IFS）').fill('长沙IFS')
  await page.getByPlaceholder('楼层（如 L3）').fill('L3')
  await page.getByPlaceholder('入口（如 商场东门）').fill('商场东门')
  await page.locator('textarea').first().fill('房东口头承诺可外摆\n物业要求 23:00 后断电')
  await shot('form')

  await page.getByRole('button', { name: '创建任务' }).click()
  await page.waitForSelector('.candidate-tab', { timeout: 20_000 })
  await page.waitForTimeout(1000)
  evidence.statuses.push({ at: 'created', value: await statusText() })
  note((await statusText()) === '待采集', `创建后状态：${await statusText()}`)

  await page.getByRole('button', { name: '采集当前候选' }).click()
  await page.locator('.el-message').first().waitFor({ state: 'visible', timeout: 60_000 }).catch(() => {})
  await page.waitForTimeout(1200)
  const message = (await page.locator('.el-message').allInnerTexts()).at(-1) ?? '（无消息）'
  note(!/失败|不可用|429/.test(message), `采集消息：${message.replace(/\s+/g, ' ').slice(0, 120)}`)

  const steps = page.locator('.rail-step')
  const stepCount = await steps.count()
  const unknown = await page.locator('.rail-step.unknown').count()
  evidence.mall = {
    stepCount,
    unknown,
    message: message.replace(/\s+/g, ' ').slice(0, 200),
    proxyMode,
    mallStatus: (await steps.filter({ hasText: '商场' }).innerText()).replace(/\s+/g, ' '),
  }
  note(stepCount === 8, `商场任务步骤 ${stepCount}/8`)
  note(unknown === 0, `采集后待补证步骤 ${unknown} 个`)
  if (proxyMode) {
    note(evidence.mall.mallStatus.includes('有条件'), `未填商场名走代理：${evidence.mall.mallStatus}`)
    note(/9 次调用/.test(message), `代理路径调用次数：${message.replace(/\s+/g, ' ').slice(0, 60)}`)
  }

  const statusAfterCollect = await statusText()
  evidence.statuses.push({ at: 'collected', value: statusAfterCollect })
  note(statusAfterCollect === '待判定', `采集后状态：${statusAfterCollect}`)
  await shot('workbench-collected')

  await page.getByRole('button', { name: '确认结论' }).click()
  await page.waitForTimeout(600)
  evidence.statuses.push({ at: 'decided', value: await statusText() })
  note((await statusText()) === '已决策', `确认后状态：${await statusText()}`)

  await page.getByRole('button', { name: '归档' }).click()
  await page.waitForTimeout(600)
  evidence.statuses.push({ at: 'archived', value: await statusText() })
  note((await statusText()) === '已归档', `归档后状态：${await statusText()}`)

  await page.getByRole('button', { name: '生成报告' }).click()
  await page.waitForSelector('.report-section', { timeout: 20_000 })
  evidence.reportSections = await page.locator('.report-section').count()
  note(evidence.reportSections === 6, `报告段数 ${evidence.reportSections}/6`)

  const sectionFive = (await page.locator('.report-section').nth(4).innerText()).replace(/\s+/g, ' ')
  evidence.unrouted = sectionFive.includes('房东口头承诺可外摆') && sectionFive.includes('物业要求 23:00 后断电') ? ['房东口头承诺可外摆', '物业要求 23:00 后断电'] : []
  note(evidence.unrouted.length === 2, '报告第五段含 2 条未纳输入')
  note(sectionFive.includes('未进入自动路由，未参与判定'), '未纳输入带固定口径前缀')
  await shot('report')
} catch (err) {
  failures.push(err instanceof Error ? err.message : String(err))
  console.error('W1 验收执行失败：', err)
  await shot('failure').catch(() => {})
}

evidence.failures = failures
const jsonPath = join(OUT, `${prefix}-${STAMP}.json`)
await writeFile(jsonPath, JSON.stringify(evidence, null, 2), 'utf8')
await browser.close()
console.log(`\n证据：${jsonPath}`)
if (failures.length) process.exit(1)
console.log(proxyMode ? 'W2 商场代理路径验收通过' : 'W1 商场链路验收通过')
