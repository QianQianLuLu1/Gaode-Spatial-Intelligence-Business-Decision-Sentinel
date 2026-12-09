import { parseLngLat } from './poi-facts'

/**
 * 竞争密度分页计数。
 *
 * 为什么不再用 `pois.length >= 20` 判断：`place/around` 单页最多 20–25 条，
 * 真实竞品多于单页时，旧口径只能给出「≥20 必然 fail」的下界判断，
 * 而且把系统限制写成了业务结论。这里按页累加、按 uid 去重，
 * 穷尽时给精确值；无法穷尽时如实标 `truncated`，交给判定层降置信。
 *
 * 纯函数 + 注入取页器：单测不碰网络，也不依赖高德 Key。
 */

export class CompetitionInputError extends Error {
  readonly field: string

  constructor(field: string, message: string) {
    super(`${field}: ${message}`)
    this.name = 'CompetitionInputError'
    this.field = field
  }
}

export interface CompetitionQuery {
  /** "lng,lat"，高德 REST 口径。 */
  location: string
  /** 每个关键词单独检索，结果按 uid 合并去重。 */
  keywords: string[]
  /** 检索半径（米）。 */
  radius: number
  /** 单页条数，收敛到 1–25。 */
  pageSize?: number
  /** 最多翻几页，收敛到 1–10。 */
  maxPages?: number
  /** 六位分类码（如 050500 咖啡厅）；给了就与关键词同时下发，作第二道过滤。 */
  types?: string
}

export interface CompetitionCount {
  /** 去重后的门店数（可能是下界，见 truncated）。 */
  count: number
  /** 未穷尽：count 是下界而不是精确值。 */
  truncated: boolean
  /** 实际成功取回的页数。 */
  pages: number
  /** 计入预算的请求次数（含失败的那一次）。 */
  calls: number
  /** 本条口径用的关键词（回显给证据，避免「查了咖啡却写成茶饮」）。 */
  keywords: string[]
  /** 上游没给 id 的条目数：无法去重，只能逐条计数。 */
  uidMissing: number
  /** 中途失败/形状异常的上游原因；无异常时缺省。 */
  reason?: string
  /** 分类码口径无返回、已回退纯关键词口径（摘要必须写明，否则「0 家」会被误读成没有竞品）。 */
  fallback?: 'keywords-only'
  /** 去重后的原始 POI 记录（证据展示用，不参与判定）。 */
  pois: unknown[]
}

export type CompetitionPageFetcher = (
  keyword: string,
  pageNum: number,
  pageSize: number,
  types?: string,
) => Promise<unknown>

const PAGE_SIZE_MAX = 25
const MAX_PAGES_LIMIT = 10
const KEYWORD_MAX = 40
/** 证据里保留的 POI 上限：再多也只影响展示，不影响 count。 */
const POI_SAMPLE_MAX = 60

function integerIn(value: unknown, min: number, max: number, fallback: number, field: string): number {
  if (value === undefined || value === null) return fallback
  const num = Number(value)
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < min || num > max) {
    throw new CompetitionInputError(field, `需要 ${min}–${max} 的整数`)
  }
  return num
}

function normalizeKeywords(input: unknown): string[] {
  if (!Array.isArray(input)) throw new CompetitionInputError('keywords', '需要非空数组')
  const out: string[] = []
  for (const item of input) {
    const text = typeof item === 'string' ? item.trim() : ''
    if (!text) continue
    if (text.length > KEYWORD_MAX) throw new CompetitionInputError('keywords', `单个关键词不得超过 ${KEYWORD_MAX} 字`)
    /* 空集合不允许：否则计数退化成 0 家，会被读成「没有竞品」的假通过。 */
    if (!out.includes(text)) out.push(text)
  }
  if (out.length === 0) throw new CompetitionInputError('keywords', '至少需要一个关键词')
  return out
}

/** 校验并归一化查询；任何非法输入直接抛错，不静默取默认值。 */
export function normalizeCompetitionQuery(input: CompetitionQuery): {
  location: string
  keywords: string[]
  radius: number
  pageSize: number
  maxPages: number
  types?: string
} {
  if (!parseLngLat(input?.location)) throw new CompetitionInputError('location', '需要 "lng,lat" 合法坐标')
  const radius = integerIn(input.radius, 1, 50_000, 1_000, 'radius')
  const types = (input.types ?? '').trim()
  /* 只接受六位分类码：写错一位会被上游当「无条件」返回全城餐饮，比 0 家更危险。 */
  if (types && !/^\d{6}$/.test(types)) throw new CompetitionInputError('types', '需要六位数字分类码')
  return {
    location: input.location,
    keywords: normalizeKeywords(input.keywords),
    radius,
    pageSize: integerIn(input.pageSize, 1, PAGE_SIZE_MAX, PAGE_SIZE_MAX, 'pageSize'),
    maxPages: integerIn(input.maxPages, 1, MAX_PAGES_LIMIT, 5, 'maxPages'),
    ...(types ? { types } : {}),
  }
}

interface PageShape {
  pois: Array<Record<string, unknown>>
  ids: string[]
  signature: string
}

/** 上游页形状校验：`pois` 缺失或不是数组时返回 null，由调用方按「不可信」处理。 */
function readPage(raw: unknown): PageShape | null {
  if (!raw || typeof raw !== 'object') return null
  const pois = (raw as { pois?: unknown }).pois
  if (!Array.isArray(pois)) return null
  const records = pois.filter(
    (item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object',
  )
  const ids = records.map((item) => (typeof item.id === 'string' ? item.id.trim() : ''))
  return { pois: records, ids, signature: [...ids].sort().join('|') }
}

export async function countCompetitors(
  input: CompetitionQuery,
  fetchPage: CompetitionPageFetcher,
): Promise<CompetitionCount> {
  const query = normalizeCompetitionQuery(input)
  const seen = new Set<string>()
  const pois: unknown[] = []
  let uidMissing = 0
  let pages = 0
  let calls = 0
  let truncated = false
  let reason: string | undefined

  const accumulate = (page: PageShape, keyword: string): void => {
    for (const [index, record] of page.pois.entries()) {
      const uid = page.ids[index] ?? ''
      /* 无 id 的条目无法跨页去重：按关键词+页+位次落一个稳定键，宁可多算也不误并两家店。 */
      const key = uid ? `uid:${uid}` : `anon:${keyword}:${pages}:${index}`
      if (!uid) uidMissing += 1
      if (seen.has(key)) continue
      seen.add(key)
      if (pois.length < POI_SAMPLE_MAX) pois.push(record)
    }
  }

  /** 一轮翻页；`types` 为空即纯关键词口径。返回本轮是否被迫截断。 */
  const sweep = async (types: string | undefined, pageBudget: number): Promise<void> => {
    for (const keyword of query.keywords) {
      let previousSignature = ''
      for (let pageNum = 1; pageNum <= pageBudget; pageNum += 1) {
        calls += 1
        let raw: unknown
        try {
          raw = await fetchPage(keyword, pageNum, query.pageSize, types)
        } catch (err) {
          reason = err instanceof Error && err.message ? err.message : '上游不可达'
          truncated = true
          return
        }
        const page = readPage(raw)
        if (!page) {
          reason = '返回结构缺少 pois 数组'
          truncated = true
          return
        }
        pages += 1
        accumulate(page, keyword)
        if (page.pois.length === 0 || page.pois.length < query.pageSize) {
          previousSignature = ''
          break
        }
        /* 上游忽略 page_num 时会反复返回同一页：立即停，别把一页当成无限家。 */
        if (previousSignature && page.signature === previousSignature) {
          reason = '上游重复返回同一页（分页参数未生效）'
          truncated = true
          return
        }
        previousSignature = page.signature
        if (pageNum === pageBudget) truncated = true
      }
    }
  }

  await sweep(query.types, query.maxPages)

  /*
   * 分类码是第二道过滤，写错或过窄都会让结果恒为 0。此时用纯关键词补一页：
   * 有结果就回退关键词口径并标记 fallback；仍然 0 家才说明真的没有竞品。
   */
  let fallback: CompetitionCount['fallback']
  if (query.types && seen.size === 0 && !reason) {
    await sweep(undefined, Math.min(query.maxPages, 1))
    if (seen.size > 0) fallback = 'keywords-only'
  }

  return {
    count: seen.size,
    truncated,
    pages,
    calls,
    keywords: query.keywords,
    uidMissing,
    ...(reason ? { reason } : {}),
    ...(fallback ? { fallback } : {}),
    pois,
  }
}
