import type { DataMode, EvidencePoi } from '@/domain/site/types'

/**
 * POI 事实归一化层：REST `place/around` 与 JSAPI `PlaceSearch` 的**唯一合流点**。
 *
 * 为什么单独抽出来而不是在 collect.ts 里再写一份：
 * - 两条通道字段形状不同（location 是 "lng,lat" 字符串 vs LngLat 对象，distance 是字符串 vs 数字），
 *   若各写一份解析，uid 合并与去重口径会漂成“两个真源”；
 * - 判定口径不受影响：这里只产出事实对象，`poiCount` 仍由调用方按 `pois.length` 计算。
 */
export type PoiSource = 'rest' | 'placesearch'

export interface PoiFact {
  /** 高德 POI 唯一 id；缺失时为空串（**不伪造**），空串条目不参与 uid 合并。 */
  uid: string
  name: string
  type: string
  lngLat: [number, number]
  address?: string
  /** 直线距离（米），上游给了才填。 */
  distanceM?: number
  source: PoiSource
  dataMode: DataMode
  capturedAt: string | null
}

export interface PoiConflict {
  uid: string
  field: 'name' | 'type' | 'lngLat' | 'address'
  rest: string
  placesearch: string
}

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/

function asText(value: unknown): string {
  return typeof value === 'string' ? value.replace(CONTROL_CHARS, '').trim() : ''
}

/** 坐标解析：同时接受 "lng,lat" 字符串、[lng,lat] 数组、{lng,lat} 与 AMap.LngLat 实例。 */
export function parseLngLat(value: unknown): [number, number] | null {
  if (typeof value === 'string') {
    const parts = value.split(',')
    if (parts.length !== 2) return null
    const lng = Number(parts[0])
    const lat = Number(parts[1])
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null
    if (lng < -180 || lng > 180 || lat < -90 || lat > 90) return null
    return [lng, lat]
  }
  if (Array.isArray(value) && value.length === 2) {
    const lng = Number(value[0])
    const lat = Number(value[1])
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null
    return [lng, lat]
  }
  if (value && typeof value === 'object') {
    const record = value as { lng?: unknown; lat?: unknown; getLng?: unknown; getLat?: unknown }
    const lngRaw = typeof record.getLng === 'function' ? (record.getLng as () => unknown)() : record.lng
    const latRaw = typeof record.getLat === 'function' ? (record.getLat as () => unknown)() : record.lat
    const lng = Number(lngRaw)
    const lat = Number(latRaw)
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null
    if (lng < -180 || lng > 180 || lat < -90 || lat > 90) return null
    return [lng, lat]
  }
  return null
}

function parseDistance(value: unknown): number | undefined {
  const num = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  return Number.isFinite(num) && num >= 0 ? num : undefined
}

/** REST `place/around` 单条 → 事实；缺坐标直接丢弃（与旧 poiSummaries 口径一致）。 */
export function normalizeRestPoi(raw: unknown, capturedAt: string | null = null): PoiFact | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const lngLat = parseLngLat(record.location)
  if (!lngLat) return null
  const distanceM = parseDistance(record.distance)
  const address = asText(record.address)
  return {
    uid: asText(record.id),
    name: asText(record.name),
    type: asText(record.type),
    lngLat,
    ...(address ? { address } : {}),
    ...(distanceM === undefined ? {} : { distanceM }),
    source: 'rest',
    dataMode: 'realtime',
    capturedAt,
  }
}

/** PlaceSearch 回调里的 POI → 事实；`location` 多为 AMap.LngLat，故走同一解析器。 */
export function normalizePlaceSearchPoi(raw: unknown, capturedAt: string | null = null): PoiFact | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const lngLat = parseLngLat(record.location)
  if (!lngLat) return null
  const distanceM = parseDistance(record.distance)
  const address = asText(record.address)
  return {
    uid: asText(record.id),
    name: asText(record.name),
    type: asText(record.type),
    lngLat,
    ...(address ? { address } : {}),
    ...(distanceM === undefined ? {} : { distanceM }),
    source: 'placesearch',
    dataMode: 'realtime',
    capturedAt,
  }
}

export function normalizePoiList(
  list: unknown,
  source: PoiSource,
  capturedAt: string | null = null,
): PoiFact[] {
  if (!Array.isArray(list)) return []
  const normalize = source === 'rest' ? normalizeRestPoi : normalizePlaceSearchPoi
  const facts: PoiFact[] = []
  for (const item of list) {
    const fact = normalize(item, capturedAt)
    if (fact) facts.push(fact)
  }
  return facts
}

function sameFact(a: PoiFact, b: PoiFact): boolean {
  return a.name === b.name && a.type === b.type && a.lngLat[0] === b.lngLat[0] && a.lngLat[1] === b.lngLat[1]
}

/**
 * 按 uid 合并两条通道：
 * - 同 uid 且内容一致 → 保留一条，`sources` 记两路来源；
 * - 同 uid 但内容冲突 → 保留 REST（在线检索是既有判定链路的真源），**把差异记进 conflicts 交调用方展示**，
 *   绝不静默覆盖；
 * - uid 为空 → 不合并（无可靠主键时宁可重复，也不误并两个不同门店）。
 */
export function mergePoiFacts(
  rest: PoiFact[],
  placesearch: PoiFact[],
): { facts: PoiFact[]; conflicts: PoiConflict[] } {
  const merged: PoiFact[] = []
  const byUid = new Map<string, number>()
  const conflicts: PoiConflict[] = []

  for (const fact of rest) {
    if (fact.uid && byUid.has(fact.uid)) continue
    if (fact.uid) byUid.set(fact.uid, merged.length)
    merged.push(fact)
  }

  for (const fact of placesearch) {
    if (!fact.uid) {
      merged.push(fact)
      continue
    }
    const index = byUid.get(fact.uid)
    if (index === undefined) {
      byUid.set(fact.uid, merged.length)
      merged.push(fact)
      continue
    }
    const existing = merged[index]
    if (!existing || existing.source !== 'rest') continue
    if (sameFact(existing, fact)) continue
    const pairs: Array<[PoiConflict['field'], string, string]> = [
      ['name', existing.name, fact.name],
      ['type', existing.type, fact.type],
      ['lngLat', `${existing.lngLat[0]},${existing.lngLat[1]}`, `${fact.lngLat[0]},${fact.lngLat[1]}`],
      ['address', existing.address ?? '', fact.address ?? ''],
    ]
    for (const [field, restValue, searchValue] of pairs) {
      if (restValue !== searchValue) conflicts.push({ uid: fact.uid, field, rest: restValue, placesearch: searchValue })
    }
  }

  return { facts: merged, conflicts }
}

/** 事实 → 证据摘要（域层只认 name/type/lngLat，uid/来源是可选的溯源标注）。 */
export function toEvidencePoi(fact: PoiFact): EvidencePoi {
  return {
    name: fact.name,
    type: fact.type,
    lngLat: fact.lngLat,
    ...(fact.uid ? { uid: fact.uid } : {}),
    sources: [fact.source],
  }
}
