#!/usr/bin/env node
/**
 * 竞争阈值回测：读样本 → 校验 → 输出 6–20 敏感性表与建议区间。
 *
 * 样本格式见 work/calibration/samples-template.json：
 *   { samples: [{ shop, category: coffee|tea, count: 0-20, capped?: true }] }
 *
 * 阈值与上限不在这里重复写死，直接从 app/src/domain/site/constants.ts 读取，
 * 避免脚本与前端口径漂移。
 *
 * 退出码：2 文件不可读 / JSON 非法；3 存在非法样本；0 正常。
 */
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CONSTANTS = resolve(ROOT, 'app/src/domain/site/constants.ts')
const DEFAULT_SAMPLES = resolve(ROOT, 'work/calibration/samples-template.json')
const CATEGORIES = ['coffee', 'tea']

function readThresholds() {
  const src = readFileSync(CONSTANTS, 'utf8')
  const cap = src.match(/pageCap:\s*(\d+)/)
  const coffee = src.match(/coffee:\s*(\d+)/)
  const tea = src.match(/tea:\s*(\d+)/)
  if (!cap || !coffee || !tea) throw new Error('constants.ts 里找不到 pageCap / thresholds')
  return { pageCap: Number(cap[1]), coffee: Number(coffee[1]), tea: Number(tea[1]) }
}

function load(file) {
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    console.error(`[calibrate] 读不到样本文件：${file}`)
    process.exit(2)
  }
  let json
  try {
    json = JSON.parse(text)
  } catch (err) {
    console.error(`[calibrate] JSON 解析失败：${err.message}`)
    process.exit(2)
  }
  const list = Array.isArray(json) ? json : json && Array.isArray(json.samples) ? json.samples : null
  if (!list) {
    console.error('[calibrate] 样本必须是数组，或含 samples 数组')
    process.exit(2)
  }
  return list
}

function validate(list, limits) {
  const samples = []
  const errors = []
  list.forEach((raw, index) => {
    const at = `#${index + 1}`
    if (!raw || typeof raw !== 'object') { errors.push(`${at} 不是对象`); return }
    const shop = typeof raw.shop === 'string' ? raw.shop.trim() : ''
    if (!shop || shop.length > 60) { errors.push(`${at} 店名缺失或超过 60 字`); return }
    if (!CATEGORIES.includes(raw.category)) { errors.push(`${at} 品类「${raw.category}」不在 coffee/tea 内`); return }
    const count = raw.count
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0 || count > limits.pageCap) {
      errors.push(`${at} 门店数必须是 0–${limits.pageCap} 的整数，收到 ${count}`)
      return
    }
    samples.push({ shop, category: raw.category, count, capped: raw.capped === true || count >= limits.pageCap })
  })
  return { samples, errors }
}

function calibrate(samples, pageCap) {
  const n = samples.length
  if (n === 0) return { rows: [], flips: [], recommended: null, verdict: 'no-samples' }
  const flips = [...new Set(samples.map((s) => s.count))].sort((a, b) => a - b)
  const rows = []
  for (let threshold = 6; threshold <= pageCap; threshold += 1) {
    const pass = samples.filter((s) => s.count <= threshold).length
    rows.push({ threshold, pass, fail: n - pass, failRatio: (n - pass) / n })
  }
  const balanced = rows.filter((row) => row.failRatio >= 0.3 && row.failRatio <= 0.6)
  const recommended = balanced.length ? [balanced[0].threshold, balanced[balanced.length - 1].threshold] : null
  const verdict = recommended
    ? `建议 ${recommended[0]}–${recommended[1]}（fail 比例 30%–60%，n=${n}，实验值）`
    : `样本无区分度（fail 比例不在 30%–60%），需补样本后重算（n=${n}，触顶 ${samples.filter((s) => s.capped).length}）`
  return { rows, flips, recommended, verdict }
}

function main() {
  const limits = readThresholds()
  const fileArg = process.argv.find((a) => a.startsWith('--samples='))
  const file = fileArg ? resolve(process.cwd(), fileArg.slice('--samples='.length)) : DEFAULT_SAMPLES
  const list = load(file)
  const { samples, errors } = validate(list, limits)
  if (errors.length) {
    console.error('[calibrate] 样本非法，逐行列出（不静默跳过）：')
    for (const item of errors) console.error(`  ${item}`)
    console.error(`[calibrate] 合法 ${samples.length} 条 / 非法 ${errors.length} 条`)
    process.exit(3)
  }

  const result = calibrate(samples, limits.pageCap)
  console.log(`[calibrate] 样本 ${file}`)
  console.log(`[calibrate] 当前生产阈值：咖啡 ${limits.coffee} / 茶饮 ${limits.tea}；上限 ${limits.pageCap}；n=${samples.length}`)
  console.log('阈值  pass  fail  fail比例')
  for (const row of result.rows) {
    const mark = [limits.coffee, limits.tea].includes(row.threshold) ? ' ← 生产值' : ''
    console.log(`${String(row.threshold).padStart(4)}  ${String(row.pass).padStart(4)}  ${String(row.fail).padStart(4)}   ${(row.failRatio * 100).toFixed(0).padStart(3)}%${mark}`)
  }
  console.log(`[calibrate] 翻转点：${result.flips.join(', ') || '无'}`)
  console.log(`[calibrate] 结论：${result.verdict}`)
  console.log('[calibrate] 提醒：阈值为实验值，取得 10 店以上真实样本后必须重算。')
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ file, limits, ...result }, null, 2))
  }
}

main()
