/**
 * ReportModel → PDF：固定模板 + 本机 Chromium/Edge 打印。
 * 只接受 buildReportHtml 产出的字符串，不接受外部 HTML 拼接。
 */
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'

const CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
].filter(Boolean)

export function findBrowser() {
  return CANDIDATES.find((path) => existsSync(path)) || null
}

function codedError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

export async function renderReportPdf(html, { timeoutMs = 20_000 } = {}) {
  if (typeof html !== 'string' || !html.startsWith('<!doctype html>')) {
    throw codedError('pdf_bad_html', '只接受固定模板产出的 HTML')
  }
  const executablePath = findBrowser()
  if (!executablePath) throw codedError('pdf_browser_missing', '找不到 Chromium/Edge 可执行文件')

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  })
  try {
    const page = await browser.newPage()
    await page.setContent(html, { waitUntil: 'load', timeout: timeoutMs })
    const pdf = await Promise.race([
      page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        margin: { top: '0', right: '0', bottom: '0', left: '0' },
      }),
      new Promise((_, reject) => setTimeout(() => reject(codedError('pdf_timeout', `PDF 渲染超过 ${timeoutMs} ms`)), timeoutMs)),
    ])
    return pdf
  } finally {
    await browser.close().catch(() => {})
  }
}
