import type { CandidateSite, DataMode, Evidence, StepId, StepResult, LocaleLike } from '@/domain/site/types'
import { pick } from '@/domain/site/labels'
import { translate } from '@/i18n/translate'
import { TRADE_AREA } from '@/domain/site/constants'

export type LegendReason = 'NO_GEOMETRY' | 'PROXY_CIRCLE' | 'INVALID_COORD' | 'OVERLAY_ERROR' | null

export interface LegendItem {
  id: string
  kind: 'candidate' | 'competition' | 'trade_area' | 'access' | 'emergency' | 'heat'
  label: string
  source: string
  sourceEn?: string
  asOf: string | null
  dataMode: DataMode
  proxy: boolean
  /** 缺口原因码：有值就表示这一层没画，不是失败而是如实缺口。 */
  reason: LegendReason
  /** 对应 Loca 图层；用户点图例行即显隐该层。无对应图层的条目不可点。 */
  layerId?: 'poi' | 'heat' | 'prism' | 'path'
}

/** 图例 → 图层映射：图例不是只读清单，点一下就能核对「这层到底画没画」。 */
const LAYER_OF_KIND: Record<LegendItem['kind'], LegendItem['layerId']> = {
  candidate: 'poi',
  competition: 'poi',
  trade_area: 'prism',
  access: 'path',
  emergency: 'path',
  heat: 'heat',
}

export interface LegendSource {
  candidate: CandidateSite
}

const ORDER: Array<'candidate' | 'trade_area' | 'competition' | 'access' | 'emergency'> = [
  'candidate',
  'trade_area',
  'competition',
  'access',
  'emergency',
]

function stepOf(candidate: CandidateSite, id: StepId): StepResult | null {
  return candidate.steps.find((step) => step.id === id) || null
}

function firstEvidence(candidate: CandidateSite, id: StepId): Evidence | null {
  return stepOf(candidate, id)?.evidence[0] || null
}

/** 只接受有限数字二元组；NaN / 越界一律视为无几何。 */
export function validLngLat(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length !== 2) return null
  const [lng, lat] = value
  if (typeof lng !== 'number' || typeof lat !== 'number') return null
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null
  if (lng < -180 || lng > 180 || lat < -90 || lat > 90) return null
  return [lng, lat]
}

/** 从某一步的证据里收集可画点；无几何返回空数组，不抛。 */
export function pointGeometries(candidate: CandidateSite, id: StepId): Array<[number, number]> {
  const step = stepOf(candidate, id)
  if (!step) return []
  const points: Array<[number, number]> = []
  for (const item of step.evidence) {
    if (item.geometry?.type !== 'Point') continue
    const point = validLngLat(item.geometry.coordinates)
    if (point) points.push(point)
  }
  return points
}

/** 商圈多边形：至少 3 个合法点才算面，否则按代理圆处理。 */
export function polygonGeometry(candidate: CandidateSite, id: StepId): Array<[number, number]> | null {
  const step = stepOf(candidate, id)
  if (!step) return null
  for (const item of step.evidence) {
    if (item.geometry?.type !== 'Polygon') continue
    const coords = item.geometry.coordinates
    const ring = Array.isArray(coords) && Array.isArray(coords[0]) ? (coords[0] as unknown[]) : null
    if (!ring) continue
    const points = ring.map(validLngLat).filter((p): p is [number, number] => p !== null)
    if (points.length >= 3) return points
  }
  return null
}

/** 从某一步的证据里按工具名收集 LineString 坐标；无几何返回空数组，不抛。 */
export function lineGeometriesByTool(
  candidate: CandidateSite,
  id: StepId,
  tool: string,
): Array<Array<[number, number]>> {
  const step = stepOf(candidate, id)
  if (!step) return []
  const lines: Array<Array<[number, number]>> = []
  for (const item of step.evidence) {
    if (item.tool !== tool || item.geometry?.type !== 'LineString') continue
    const points = (item.geometry.coordinates as unknown[])
      .map(validLngLat)
      .filter((p): p is [number, number] => p !== null)
    if (points.length >= 2) lines.push(points)
  }
  return lines
}

function base(
  candidate: CandidateSite,
  kind: LegendItem['kind'],
  id: StepId,
  label: string,
  reason: LegendReason,
): LegendItem {
  const evidence = firstEvidence(candidate, id)
  return {
    id: `${kind}:${candidate.id}`,
    kind,
    label,
    source: evidence?.source || translate('zh', kind === 'candidate' ? 'map.sourceClient' : 'map.sourceMissing'),
    sourceEn: evidence?.sourceEn || translate('en', kind === 'candidate' ? 'map.sourceClient' : 'map.sourceMissing'),
    asOf: evidence?.asOf || null,
    dataMode: evidence?.dataMode || 'unreachable',
    proxy: evidence?.proxy === true,
    reason,
    layerId: LAYER_OF_KIND[kind],
  }
}

/**
 * 图例模型：逐项给出「画了什么 / 为什么没画」。
 * 缺口不隐藏、不折算成 0，直接进图例与报告口径。
 */
export function buildLegend(
  items: Array<{ candidate: CandidateSite; verdict: string }>,
  locale: LocaleLike = 'zh',
): LegendItem[] {
  const legend: LegendItem[] = []
  for (const { candidate } of items) {
    const anchor = validLngLat(candidate.lngLat)
    const tradePolygon = polygonGeometry(candidate, 'trade_area')
    const competitorPoints = pointGeometries(candidate, 'competition')
    const accessLine = stepOf(candidate, 'access')?.evidence.some(
      (item) => item.geometry?.type === 'LineString',
    ) === true
    const competitionStep = stepOf(candidate, 'competition')
    const accessStep = stepOf(candidate, 'access')

    legend.push(base(candidate, 'candidate', 'anchor', pick(candidate.name, candidate.nameEn, locale), anchor ? null : 'INVALID_COORD'))
    legend.push(
      base(
        candidate,
        'trade_area',
        'trade_area',
        tradePolygon
          ? translate(locale, 'map.tradeBoundary')
          : translate(locale, 'map.tradeProxy', { radius: TRADE_AREA.radius.toLocaleString('en-US') }),
        tradePolygon ? null : 'PROXY_CIRCLE',
      ),
    )
    legend.push(
      base(
        candidate,
        'competition',
        'competition',
        pick(competitionStep?.summary, competitionStep?.summaryEn, locale) ||
          translate(locale, 'map.fallbackCompetition'),
        competitorPoints.length > 0 ? null : 'NO_GEOMETRY',
      ),
    )
    legend.push(
      base(
        candidate,
        'access',
        'access',
        pick(accessStep?.summary, accessStep?.summaryEn, locale) || translate(locale, 'map.fallbackAccess'),
        accessLine ? null : 'NO_GEOMETRY',
      ),
    )
    /* 应急驾车线：证据带 maps_direction_driving 的 LineString 才算画了，否则如实记缺口。 */
    const emergencyLines = lineGeometriesByTool(candidate, 'access', 'maps_direction_driving')
    const emergencyEvidence = accessStep?.evidence.find((item) => item.tool === 'maps_direction_driving') || null
    legend.push({
      id: `emergency:${candidate.id}`,
      kind: 'emergency',
      label: emergencyEvidence
        ? pick(emergencyEvidence.label, emergencyEvidence.labelEn, locale)
        : translate(locale, 'map.emergency'),
      source: emergencyEvidence?.source || translate('zh', 'map.sourceMissing'),
      sourceEn: emergencyEvidence?.sourceEn || translate('en', 'map.sourceMissing'),
      asOf: emergencyEvidence?.asOf || null,
      dataMode: emergencyEvidence?.dataMode || 'unreachable',
      proxy: emergencyEvidence?.proxy === true,
      reason: emergencyLines.length > 0 ? null : 'NO_GEOMETRY',
      layerId: LAYER_OF_KIND.emergency,
    })
  }
  /* 热力图（全局一项）：POI 密度分布，数据源为全部候选证据的 POI 摘要；无点如实记 NO_GEOMETRY。 */
  const heatPois = items.flatMap(({ candidate }) =>
    candidate.steps.flatMap((step) => step.evidence.flatMap((ev) => ev.pois ?? [])),
  )
  const heatEvidence = items
    .flatMap(({ candidate }) => candidate.steps.flatMap((step) => step.evidence))
    .find((ev) => ev.pois && ev.pois.length > 0)
  legend.push({
    id: 'heat:all',
    kind: 'heat',
    label: translate(locale, 'map.heat', { count: heatPois.length }),
    source: heatEvidence?.source || translate('zh', 'map.sourceMissing'),
    sourceEn: heatEvidence?.sourceEn || translate('en', 'map.sourceMissing'),
    asOf: heatEvidence?.asOf || null,
    dataMode: heatEvidence?.dataMode || 'unreachable',
    proxy: false,
    reason: heatPois.length > 0 ? null : 'NO_GEOMETRY',
    layerId: LAYER_OF_KIND.heat,
  })
  return legend
}

export const LEGEND_ORDER = ORDER
