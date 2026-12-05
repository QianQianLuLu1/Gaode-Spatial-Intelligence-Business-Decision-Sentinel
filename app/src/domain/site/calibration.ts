import { CATEGORY_SCOPE, COMPETITION } from './constants'
import type { Category } from './types'

/** 回测样本：某店 1 km 内同类门店数；单页上限触顶记 20 并标 capped。 */
export interface CalibrationSample {
  shop: string
  category: Category
  count: number
  capped?: boolean
}

export interface CalibrationRow {
  threshold: number
  pass: number
  fail: number
  failRatio: number
}

export interface CalibrationResult {
  sampleSize: number
  cappedCount: number
  rows: CalibrationRow[]
  /** 翻转点：阈值跨过某个样本计数时 pass/fail 分布改变。 */
  flips: number[]
  recommended: { min: number; max: number } | null
  verdict: string
}

const DOMAIN_MIN = 6
const DOMAIN_MAX = COMPETITION.pageCap
const BALANCED_MIN = 0.3
const BALANCED_MAX = 0.6

/**
 * 校验外部样本（不可信输入）：非法行不静默跳过，逐行报错并带行号。
 * 返回合法子集，调用方自行决定「有错即停」还是「部分可用」。
 */
export function validateSamples(input: unknown): { samples: CalibrationSample[]; errors: string[] } {
  if (!Array.isArray(input)) return { samples: [], errors: ['样本必须是数组'] }

  const samples: CalibrationSample[] = []
  const errors: string[] = []

  input.forEach((raw, index) => {
    const at = `#${index + 1}`
    if (!raw || typeof raw !== 'object') {
      errors.push(`${at} 不是对象`)
      return
    }
    const row = raw as Record<string, unknown>
    const shop = typeof row.shop === 'string' ? row.shop.trim() : ''
    if (!shop || shop.length > 60) {
      errors.push(`${at} 店名缺失或超过 60 字`)
      return
    }
    const category = row.category
    if (typeof category !== 'string' || !CATEGORY_SCOPE.includes(category as Category)) {
      errors.push(`${at} 品类「${String(category)}」不在 ${CATEGORY_SCOPE.join('/')} 内`)
      return
    }
    const count = row.count
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0 || count > DOMAIN_MAX) {
      errors.push(`${at} 门店数必须是 0–${DOMAIN_MAX} 的整数，收到 ${String(count)}`)
      return
    }
    samples.push({
      shop,
      category: category as Category,
      count,
      capped: row.capped === true || count >= COMPETITION.pageCap,
    })
  })

  return { samples, errors }
}

/**
 * 阈值敏感性：对 6–20 每个阈值算 pass/fail。样本不给区分度时明确返回「无区分度」，
 * 不编造推荐区间——这是回测的核心产出之一。
 */
export function calibrate(samples: CalibrationSample[]): CalibrationResult {
  const sampleSize = samples.length
  const cappedCount = samples.filter((s) => s.capped).length
  if (sampleSize === 0) {
    return { sampleSize: 0, cappedCount: 0, rows: [], flips: [], recommended: null, verdict: 'no-samples' }
  }

  const flips = [...new Set(samples.map((s) => s.count))].sort((a, b) => a - b)
  const rows: CalibrationRow[] = []
  for (let threshold = DOMAIN_MIN; threshold <= DOMAIN_MAX; threshold += 1) {
    const pass = samples.filter((s) => s.count <= threshold).length
    rows.push({
      threshold,
      pass,
      fail: sampleSize - pass,
      failRatio: (sampleSize - pass) / sampleSize,
    })
  }

  const balanced = rows.filter((row) => row.failRatio >= BALANCED_MIN && row.failRatio <= BALANCED_MAX)
  const recommended = balanced.length
    ? { min: balanced[0].threshold, max: balanced[balanced.length - 1].threshold }
    : null

  const verdict = recommended
    ? `建议 ${recommended.min}–${recommended.max}（fail 比例落在 30%–60%，样本 n=${sampleSize}，实验值）`
    : `样本无区分度（fail 比例不在 30%–60%），需补样本后重算（n=${sampleSize}，触顶 ${cappedCount}）`

  return { sampleSize, cappedCount, rows, flips, recommended, verdict }
}
