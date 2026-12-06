import type { CandidateSite, DataMode, LocaleLike } from './types'

/**
 * 商圈业态构成：从候选点证据的 POI 摘要（Evidence.pois）按高德一级分类聚合。
 * 纯展示统计，不参与硬门槛判定；无 POI 摘要时如实返回空，不补 0。
 */
export interface TradeMixEntry {
  /** 高德一级业态分类（type 分号前段），如「餐饮服务」。 */
  category: string
  count: number
}

export interface TradeMix {
  /** 按数量降序；无数据为空数组。 */
  entries: TradeMixEntry[]
  total: number
  /** 数据来源证据的数据模式（取第一条带 POI 的证据）；无数据为 null。 */
  dataMode: DataMode | null
  /** 数据来源证据的采集时间；无数据为 null。 */
  asOf: string | null
}

/** 常见高德一级分类的英文对照；未登记分类保留中文原文（专名不翻译）。 */
const CATEGORY_EN: Record<string, string> = {
  餐饮服务: 'Food & Beverage',
  购物服务: 'Shopping',
  交通设施服务: 'Transport',
  医疗保健服务: 'Healthcare',
  生活服务: 'Life Services',
  住宿服务: 'Accommodation',
  商务住宅: 'Residence & Business',
  教育培训文化服务: 'Education & Culture',
  体育休闲服务: 'Sports & Leisure',
  科教文化服务: 'Science & Culture',
  风景名胜: 'Scenic Spots',
}

export function tradeCategoryLabel(category: string, locale: LocaleLike = 'zh'): string {
  if (locale === 'en' && CATEGORY_EN[category]) return CATEGORY_EN[category]
  return category
}

/** 取 POI 的一级分类：type 按分号切分取首段；空 type 归入「未分类」。 */
function primaryCategory(type: string): string {
  const first = type.split(';')[0]?.trim()
  return first || '未分类'
}

export function buildTradeMix(candidate: CandidateSite): TradeMix {
  const counts = new Map<string, number>()
  let dataMode: DataMode | null = null
  let asOf: string | null = null
  for (const step of candidate.steps) {
    for (const evidence of step.evidence) {
      if (!evidence.pois || evidence.pois.length === 0) continue
      if (dataMode === null) {
        dataMode = evidence.dataMode
        asOf = evidence.asOf
      }
      for (const poi of evidence.pois) {
        const category = primaryCategory(poi.type)
        counts.set(category, (counts.get(category) ?? 0) + 1)
      }
    }
  }
  const entries = [...counts.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category))
  const total = entries.reduce((sum, entry) => sum + entry.count, 0)
  return { entries, total, dataMode, asOf }
}
