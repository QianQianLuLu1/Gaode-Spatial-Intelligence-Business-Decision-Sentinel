#!/usr/bin/env node
/* work/gui-audit-app.mjs —— 新入口 GUI 基线（中英各 8 会话）
 *
 * 1440 / 390 两档视口，覆盖：
 *   - 工作台任务详情、报告各 2 张
 *   - 演示模式深色、浅色各 2 张
 * 中英各跑一轮，共 16 会话；每个会话记录 pageerror、横向溢出、关键内容可见性，并落截图。
 *
 * 用法：先 node serve.mjs，再 node work/gui-audit-app.mjs
 * 输出：work/ui-audit-app-2026-12-06/{png,summary.json}
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'work', 'ui-audit-app-2026-12-06')
const BASE = process.env.GE_BASE || 'http://127.0.0.1:8787'
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const require = createRequire(path.join(ROOT, 'package.json'))

const VIEWS = [
  { id: 'task-list-390', kind: 'list', url: '/workbench/#/', width: 390, wait: '.task-list', text: { zh: '选址任务', en: 'Site selection tasks' } },
  { id: 'task-form-390', kind: 'form', url: '/workbench/#/', width: 390, wait: '.task-list', click: { zh: '新建任务', en: 'New task' }, text: { zh: '新建选址任务', en: 'New site selection task' }, dialog: '.el-dialog' },
  { id: 'workbench-task-1440', kind: 'workbench', url: '/workbench/#/workbench/demo-changsha-001', width: 1440, wait: '.page', text: { zh: '冻结样例', en: 'Frozen sample' } },
  { id: 'workbench-task-390', kind: 'workbench', url: '/workbench/#/workbench/demo-changsha-001', width: 390, wait: '.page', text: { zh: '冻结样例', en: 'Frozen sample' } },
  { id: 'workbench-report-1440', kind: 'workbench', url: '/workbench/#/report/demo-changsha-001', width: 1440, wait: '.report-page', text: { zh: '选址尽调报告', en: 'Site Due-Diligence Report' } },
  { id: 'workbench-report-390', kind: 'workbench', url: '/workbench/#/report/demo-changsha-001', width: 390, wait: '.report-page', text: { zh: '选址尽调报告', en: 'Site Due-Diligence Report' } },
  { id: 'demo-dark-1440', kind: 'demo', url: '/workbench/?mode=demo', width: 1440, theme: 'dark', text: { zh: '长沙', en: 'Changsha' } },
  { id: 'demo-dark-390', kind: 'demo', url: '/workbench/?mode=demo', width: 390, theme: 'dark', text: { zh: '长沙', en: 'Changsha' } },
  { id: 'demo-light-1440', kind: 'demo', url: '/workbench/?mode=demo', width: 1440, theme: 'light', text: { zh: '长沙', en: 'Changsha' } },
  { id: 'demo-light-390', kind: 'demo', url: '/workbench/?mode=demo', width: 390, theme: 'light', text: { zh: '长沙', en: 'Changsha' } },
]

const LOCALES = ['zh', 'en']
const SESSIONS = LOCALES.flatMap((locale) =>
  VIEWS.map((view) => ({ ...view, locale, id: `${locale}-${view.id}` })),
)

mkdirSync(OUT, { recursive: true })
const browser = await require('playwright-core').chromium.launch({ executablePath: EDGE, headless: true })
const results = []

for (const session of SESSIONS) {
  const context = await browser.newContext({ viewport: { width: session.width, height: 900 } })
  await context.addInitScript((locale) => localStorage.setItem('sentinel.locale', locale), session.locale)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (err) => errors.push(String(err)))
  try {
    await page.goto(BASE + session.url, { waitUntil: 'domcontentloaded' })
    if (session.kind === 'demo') {
      await page.waitForSelector('#globe-status[data-status="ready"]', { timeout: 30000 })
      if (session.theme === 'light') {
        await page.click('.theme-toggle')
        await page.waitForSelector('#globe-status[data-status="ready"]', { timeout: 30000 })
      }
      await page.waitForSelector('.candidate-card[data-site="site-c"]', { timeout: 10000 })
    } else {
      await page.waitForSelector(session.wait, { timeout: 30000 })
      if (session.click) {
        await page.locator('button', { hasText: session.click[session.locale] }).first().click()
        await page.waitForSelector(session.dialog, { timeout: 10000 })
      }
    }
    await page.waitForFunction((text) => document.body.innerText.includes(text), session.text[session.locale], { timeout: 15000 })
    if (session.locale === 'en') {
      const body = await page.evaluate(() => document.body.innerText)
      const cjkLines = body.split('\n').filter((line) => /[\u4e00-\u9fff]/.test(line))
      if (cjkLines.length) throw new Error(`英文界面仍有中文：${cjkLines.slice(0, 3).join(' | ')}`)
    }
    await page.waitForTimeout(800)
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      title: document.title,
    }))
    const overflow = metrics.scrollWidth > metrics.innerWidth + 1
    const shot = path.join(OUT, `${session.id}.png`)
    await page.screenshot({ path: shot, fullPage: true })
    results.push({
      id: session.id,
      locale: session.locale,
      ok: errors.length === 0 && !overflow,
      overflow,
      errors,
      metrics,
      screenshot: path.relative(ROOT, shot),
    })
    console.log(`${errors.length === 0 && !overflow ? '✓' : '✗'} ${session.id}  ${metrics.scrollWidth}/${metrics.innerWidth}`)
  } catch (err) {
    results.push({ id: session.id, locale: session.locale, ok: false, errors: [...errors, String(err)] })
    console.log(`✗ ${session.id}  ${String(err).slice(0, 160)}`)
  } finally {
    await context.close()
  }
}

await browser.close()
const passed = results.filter((item) => item.ok).length
writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(results, null, 2), 'utf8')
console.log(`\n${passed}/${results.length} 会话通过；截图与 summary.json 在 ${path.relative(ROOT, OUT)}`)
if (passed !== results.length) process.exit(1)
