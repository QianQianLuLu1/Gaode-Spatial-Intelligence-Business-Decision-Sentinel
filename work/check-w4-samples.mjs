#!/usr/bin/env node
/**
 * W4 可开样本实采：用产品自身链路跑 3 个新候选，记录真实结论。
 *
 * 坐标来自 maps_geo（GCJ-02），见下方 CANDIDATES 注释；单点预算 10 次，3 点合计 ≤30。
 * 用法：node work/check-w4-samples.mjs [--base=...]
 * 退出码：0 跑完（无论结论是开还是弃）；2 服务不可达。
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
const TASK_NAME = `可开样本排查 ${STAMP.slice(5, 16)}`

/* maps_geo 解析结果（2026-12-06），level 均为「住宅区」，属近似点位，报告已按代理口径处理 */
const CANDIDATES = [
  { name: '麓谷企业广场', address: '长沙市高新区麓谷企业广场', lng: '112.885551', lat: '28.207718' },
  { name: '北辰三角洲', address: '长沙市开福区北辰三角洲', lng: '112.981272', lat: '28.233254' },
  { name: '月亮岛', address: '长沙市望城区月亮岛', lng: '112.909218', lat: '28.278841' },
]

async function main() {
  const browserPath = findBrowser()
  if (!browserPath) {
    console.error('[w4-samples] 未找到 Edge/Chromium')
    process.exit(2)
  }
  try {
    await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(5_000) })
  } catch (err) {
    console.error(`[w4-samples] 服务不可达：${BASE}（${err.message}）`)
    process.exit(2)
  }

  const browser = await chromium.launch({ executablePath: browserPath, headless: true, args: ['--no-sandbox'] })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'zh-CN' })
  const page = await context.newPage()
  mkdirSync(OUT_DIR, { recursive: true })
  const rows = []

  try {
    await page.goto(`${BASE}/workbench/#/tasks`, { waitUntil: 'domcontentloaded' })
    await page.getByText('新建任务', { exact: true }).click()
    await page.waitForSelector('.el-dialog')
    await page.getByPlaceholder('任务名').fill(TASK_NAME)
    await page.getByText('添加候选', { exact: true }).click()
    await page.getByText('添加候选', { exact: true }).click()
    await page.waitForFunction(() => document.querySelectorAll('.candidate-row').length === 3)

    for (let i = 0; i < 3; i += 1) {
      const row = page.locator('.candidate-row').nth(i)
      const item = CANDIDATES[i]
      await row.getByPlaceholder('候选点名').fill(item.name)
      await row.getByPlaceholder('地址（用于地理编码）').fill(item.address)
      await row.getByPlaceholder('经度 GCJ-02').fill(item.lng)
      await row.getByPlaceholder('纬度 GCJ-02').fill(item.lat)
      await row.getByPlaceholder('租金 元/月').fill('15000')
      await row.getByPlaceholder('面积 ㎡').fill('50')
      await row.getByPlaceholder('租期 年').fill('3')
    }

    await page.getByText('创建任务', { exact: true }).click()
    await page.waitForURL(/#\/workbench\//)
    await page.waitForSelector('.candidate-tab')

    for (let i = 0; i < 3; i += 1) {
      const item = CANDIDATES[i]
      const tab = page.locator('.candidate-tab', { hasText: item.name }).first()
      await tab.click()
      await page.waitForFunction(
        (name) => document.querySelector('.candidate-tab.active')?.innerText.includes(name) ?? false,
        item.name,
      )
      /* 清掉上一条 toast，避免把上一个候选的提示当成这次的 */
      await page.evaluate(() => document.querySelectorAll('.el-message').forEach((el) => el.remove()))
      await page.getByText('采集当前候选', { exact: true }).click()
      /* 采集期间按钮 disabled，等它恢复说明 store 已写入 */
      await page.waitForFunction(() => {
        const btn = [...document.querySelectorAll('button')].find((b) => b.innerText === '采集当前候选')
        return btn ? !btn.disabled : false
      }, undefined, { timeout: 120_000 })
      const toast = await page.locator('.el-message').last().innerText({ timeout: 5_000 }).catch(() => '')
      await page.waitForTimeout(300)

      const tabText = await page.locator('.candidate-tab').nth(i).innerText()
      const workText = await page.locator('.work-grid').innerText()
      const stepStatuses = await page.locator('.step-rail li, .step-rail button').allInnerTexts().catch(() => [])
      const shotPath = resolve(OUT_DIR, `w4-sample-${i + 1}-${STAMP}.png`)
      await page.screenshot({ path: shotPath, fullPage: true })

      const verdict = tabText.includes('可谈') ? 'go' : tabText.includes('放弃') ? 'drop' : 'supplement'
      const calls = Number((toast.match(/采集完成：(\d+)/) || [])[1] || 0)
      rows.push({
        index: i + 1,
        name: item.name,
        address: item.address,
        lngLat: [Number(item.lng), Number(item.lat)],
        verdict,
        calls,
        toast,
        tab: tabText.replace(/\n/g, ' | '),
        steps: stepStatuses,
        summary: workText.slice(0, 1_200),
        screenshot: shotPath,
      })
      console.log(`[w4-samples] ${item.name} → ${verdict}（${calls} 次调用）${toast}`)
    }

    await page.getByText('生成报告', { exact: true }).click()
    await page.waitForURL(/#\/report\//)
    await page.waitForSelector('.sheet')
    const reportShot = resolve(OUT_DIR, `w4-samples-report-${STAMP}.png`)
    await page.screenshot({ path: reportShot, fullPage: true })

    await browser.close()

    const evidence = resolve(OUT_DIR, `w4-samples-${STAMP}.json`)
    writeFileSync(evidence, JSON.stringify({ ranAt: new Date().toISOString(), taskName: TASK_NAME, rows, reportShot }, null, 2))
    const go = rows.filter((row) => row.verdict === 'go').length
    console.log(`\n可谈 ${go} / 补证 ${rows.filter((r) => r.verdict === 'supplement').length} / 放弃 ${rows.filter((r) => r.verdict === 'drop').length}；证据：${evidence}`)
  } catch (err) {
    await browser.close().catch(() => {})
    console.error(`[w4-samples] 中断：${err.message}`)
    process.exit(1)
  }
}

main().catch((err) => {
  console.error(`[w4-samples] 失败：${err.message}`)
  process.exit(1)
})
