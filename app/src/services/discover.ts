import { COMPETITION } from '@/domain/site/constants'
import type { Category } from '@/domain/site/types'
import { normalizePoiList, type PoiFact } from './poi-facts'

/**
 * 候选发现链路：地址 → 输入提示 → 关键字检索 → 事实列表。
 *
 * 为什么单独成模块：这条链路是「手填地址」与「逐条提升候选」之间缺的那一段，
 * 但它只产出**候选事实**，不碰判定、不写 evidence —— 判定仍由 collectLive 采集，
 * 避免「提案发现」与「证据采集」两套口径各自解释同一件事。
 *
 * 取数器注入：单测不碰网络，也不依赖 Web 服务 Key。
 */

export class DiscoverInputError extends Error {
  readonly field: string

  constructor(field: string, message: string) {
    super(`${field}: ${message}`)
    this.name = 'DiscoverInputError'
    this.field = field
  }
}

export interface DiscoverTip {
  id: string
  name: string
  district: string
  address: string
  /** "lng,lat"；tip 里可能为空（行政区/公交站等非 POI 提示），保留原文不补坐标。 */
  location: string
}

export interface DiscoverInput {
  /** 用户输入的门牌/商圈/地址片段。 */
  address: string
  city: string
  category: Category
  /** 提示条数上限，默认 5；超上限收敛，不放大请求。 */
  limit?: number
}

export interface DiscoverResult {
  tips: DiscoverTip[]
  facts: PoiFact[]
  /** 降级说明：哪一段没走通。UI 需要原样展示，不许静默。 */
  degraded?: 'inputtips' | 'text-search'
  notes: string[]
}

export type DiscoverFetcher = (tool: string, args: Record<string, unknown>) => Promise<unknown>

const ADDRESS_MAX = 60
const TIP_LIMIT_MAX = 10

function normalizeAddress(raw: unknown): string {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (!text) throw new DiscoverInputError('address', '地址不能为空')
  if (text.length > ADDRESS_MAX) throw new DiscoverInputError('address', `不得超过 ${ADDRESS_MAX} 字`)
  return text
}

/** tips 归一化：只取有名字的提示；id 缺失（行政区/纯文本提示）仍保留，但标空串不伪造。 */
export function parseTips(raw: unknown, limit = 5): DiscoverTip[] {
  if (!raw || typeof raw !== 'object') return []
  const tips = (raw as { tips?: unknown }).tips
  if (!Array.isArray(tips)) return []
  const out: DiscoverTip[] = []
  for (const item of tips) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const name = typeof record.name === 'string' ? record.name.trim() : ''
    if (!name) continue
    out.push({
      id: typeof record.id === 'string' ? record.id.trim() : '',
      name,
      district: typeof record.district === 'string' ? record.district : '',
      address: typeof record.address === 'string' ? record.address : '',
      location: typeof record.location === 'string' ? record.location : '',
    })
    if (out.length >= limit) break
  }
  return out
}

/** 只查提示：给输入框下拉用，不触发检索、不消耗检索配额。 */
export async function suggestPlaces(
  keyword: string,
  city: string,
  fetchTool: DiscoverFetcher,
  limit = 5,
): Promise<DiscoverTip[]> {
  const text = typeof keyword === 'string' ? keyword.trim() : ''
  if (text.length < 2) return []
  const raw = await fetchTool('maps_input_tips', { keywords: text, city })
  return parseTips(raw, Math.min(limit, TIP_LIMIT_MAX))
}

/** REST `place/text` 的 payload 是 `{pois:[...]}`；也接受直接给数组的取数器，便于单测。 */
function poisOf(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw
  if (raw && typeof raw === 'object') {
    const pois = (raw as { pois?: unknown }).pois
    if (Array.isArray(pois)) return pois
  }
  return []
}

export async function discoverCandidates(
  input: DiscoverInput,
  fetchTool: DiscoverFetcher,
): Promise<DiscoverResult> {
  const address = normalizeAddress(input?.address)
  const city = (input.city ?? '').trim()
  if (!city) throw new DiscoverInputError('city', '城市不能为空')
  const limit = Math.min(Math.max(1, Math.floor(input.limit ?? 5)), TIP_LIMIT_MAX)
  const notes: string[] = []

  let tips: DiscoverTip[] = []
  let degraded: DiscoverResult['degraded']
  try {
    tips = await suggestPlaces(address, city, fetchTool, limit)
    if (tips.length === 0) {
      degraded = 'inputtips'
      notes.push('输入提示无结果，已直接按关键字检索')
    }
  } catch (err) {
    /* 提示失败不阻断检索：候选发现的价值在「找到点」，不在提示条本身。 */
    degraded = 'inputtips'
    notes.push(`输入提示不可用：${err instanceof Error ? err.message : String(err)}`)
  }

  let facts: PoiFact[] = []
  try {
    const raw = await fetchTool('maps_text_search', {
      keywords: address,
      city,
      types: COMPETITION.types[input.category],
      page_size: limit,
    })
    facts = normalizePoiList(poisOf(raw), 'rest', new Date().toISOString())
    if (facts.length === 0) notes.push('关键字检索无结果')
  } catch (err) {
    degraded = degraded ?? 'text-search'
    notes.push(`关键字检索不可用：${err instanceof Error ? err.message : String(err)}`)
  }

  return { tips, facts, ...(degraded ? { degraded } : {}), notes }
}
