#!/usr/bin/env node
/**
 * PDF 导出端到端验收：真浏览器渲染 + 许可门禁 + 体量校验。
 *
 * 前置：`node serve.mjs` 在 8787；本机有 Edge/Chrome；playwright-core 已装。
 * 用法：node work/check-report-pdf.mjs [--base=http://127.0.0.1:8787]
 * 退出码：0 全通过；1 有失败项；2 服务不可达。
 */
import { writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { buildReportHtml } from './report-template.mjs'
import { findBrowser } from './report-pdf.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const baseArg = process.argv.find((a) => a.startsWith('--base='))
const BASE = (baseArg ? baseArg.slice('--base='.length) : process.env.WORKBENCH_BASE || 'http://127.0.0.1:8787').replace(/\/$/, '')

const sections = [
  { title: '结论', paragraphs: ['建议放弃：1 km 内同类门店 ≥20 家，超过咖啡阈值 12；候选项坐标为高德 GCJ-02，未做二次偏移。'] },
  { title: '锚点核查', paragraphs: ['地址已解析到「长沙市芙蓉区五一大道」，置信度 high。', '周边 1 km 内有 3 个商场，最近 420 m。'] },
  { title: '商圈与商场', paragraphs: ['商圈边界当前为 1,000 m 代理圆，不是行政或商业边界，报告不做商圈排名。'] },
  { title: '竞争与可达', paragraphs: ['竞品点无坐标几何，仅提供计数；步行 800 m 内无地铁站。'] },
  { title: '成本与未纳输入', paragraphs: ['租金 12,000 元/月、面积 45 ㎡、租期 3 年，未填转让费。', '客户补充：隔壁有外卖档口，未进入自动路由。'] },
  { title: '方法与限制', paragraphs: ['数据模式以采集时间为准；冻结样例不用于商用结论；本报告不构成营收保证。'] },
]

const report = {
  reportVersion: 'v1.0',
  generatedAt: new Date().toISOString(),
  taskName: '长沙五一广场 A 铺 · 咖啡街边店',
  cityLabel: '长沙',
  categoryLabel: '咖啡',
  taskTypeLabel: '街边新店',
  dataModeSummary: { realtime: 8, cached: 0, 'frozen-sample': 0, unreachable: 0 },
  sections,
  demoWatermark: false,
}

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`)
}

async function post(body, raw = false) {
  const res = await fetch(`${BASE}/api/report/pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: raw ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  })
  const type = res.headers.get('content-type') || ''
  const payload = type.includes('application/pdf') ? Buffer.from(await res.arrayBuffer()) : await res.text()
  return { status: res.status, type, payload }
}

async function main() {
  try {
    const health = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(5_000) })
    if (!health.ok) throw new Error(`health ${health.status}`)
  } catch (err) {
    console.error(`[check-pdf] 服务不可达：${BASE}（${err.message}）`)
    process.exit(2)
  }

  const licensed = (await (await fetch(`${BASE}/api/license`)).json()).status
  console.log(`[check-pdf] 许可状态：${licensed}`)

  const normal = await post({ report, commercial: licensed === 'verified' })
  record('正常导出返回 PDF 且体积合理', normal.status === 200 && normal.payload.length > 50_000,
    `HTTP ${normal.status} / ${Math.round(normal.payload.length / 1024)} KB`)
  record('响应为 application/pdf', normal.type.includes('application/pdf'), normal.type)
  if (normal.status === 200) {
    record('PDF 文件头正确', normal.payload.subarray(0, 5).toString() === '%PDF-', normal.payload.subarray(0, 8).toString())
    writeFileSync(resolve(ROOT, 'work/sample-report.pdf'), normal.payload)
  }

  if (licensed !== 'verified') {
    const blocked = await post({ report, commercial: true })
    record('未验许可的商用导出被 403 拦住', blocked.status === 403 && String(blocked.payload).includes('license_unverified'),
      `HTTP ${blocked.status}`)
  }

  const invalid = await post({ report: { ...report, taskName: '' } })
  record('非法模型返回 400 且给出行级原因', invalid.status === 400 && String(invalid.payload).includes('invalid_report'),
    `HTTP ${invalid.status}`)

  const tooHeavy = await post('x'.repeat(600 * 1024), true)
  record('超大请求体被 413 拒绝', tooHeavy.status === 413, `HTTP ${tooHeavy.status}`)

  const bigParagraph = await post({ report: { ...report, sections: [{ title: 't', paragraphs: ['字'.repeat(4_001)] }] } })
  record('超长段落被 400 拒绝', bigParagraph.status === 400, `HTTP ${bigParagraph.status}`)

  /* 同页 HTML 转 PNG：肉眼确认中文不缺字、表格/段落不断行 */
  const browserPath = findBrowser()
  if (!browserPath) {
    record('浏览器可用', false, '未找到 Edge/Chromium')
    process.exit(1)
  }
  const browser = await chromium.launch({ executablePath: browserPath, headless: true, args: ['--no-sandbox'] })
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 1400 }, deviceScaleFactor: 1 })
    await page.setContent(buildReportHtml(report, { forceWatermark: licensed !== 'verified' }), { waitUntil: 'load' })
    const contentHeight = await page.evaluate(() => document.documentElement.scrollHeight)
    record('报告内容高度达到一页以上', contentHeight >= 1_000, `${contentHeight}px（A4 约 1,123px/页）`)
    const png = await page.screenshot({ fullPage: true })
    writeFileSync(resolve(ROOT, 'work/sample-report.png'), png)
    record('同页截图已生成（用于中文字形复核）', png.length > 50_000, `${Math.round(png.length / 1024)} KB`)
  } finally {
    await browser.close()
  }

  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} 项通过`)
  if (failed.length) process.exit(1)
}

main().catch((err) => {
  console.error(`[check-pdf] 失败：${err.message}`)
  process.exit(1)
})
