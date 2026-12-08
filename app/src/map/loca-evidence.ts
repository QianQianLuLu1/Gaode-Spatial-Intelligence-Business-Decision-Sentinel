import type { CandidateSite, DataMode, Evidence } from '@/domain/site/types'
import { recordGeEvent } from '@/debug'
import { isLngLat, type FeatureCollection, type GeoFeature, type PointFeature } from './geo'
import { getLoca } from './loader'

/**
 * L3 证据图层适配器（Loca 2.0，官方契约见 work/AMAP-LOCA-API-CHECK.md）。
 *
 * 单页只允许一个 `Loca.Container`（官方未声明多容器共存），所以点位层、热力层、
 * 柱状层、路径层全部挂在同一个容器下，由本模块统一持有与销毁。
 *
 * 硬约束：
 * - 图层数据一律从域层证据数组派生，不新增证据、不改判定输入；
 * - 没数据的图层**不创建**（不是创建空图层），状态如实记为 NO_DATA；
 * - 客流类指标只能标成「代理」，本模块只画点位密度，不产出客流结论。
 */
export type LocaLayerId = 'poi' | 'heat' | 'prism' | 'path'

export type LocaLayerReason = 'OK' | 'NO_DATA' | 'NO_LOCA' | 'PITCH_LOW' | 'LAYER_FAILED'

export interface LocaLayerStat {
  id: LocaLayerId
  features: number
  visible: boolean
  reason: LocaLayerReason
  /** 该图层要素来源的数据模式：实时与冻结样例必须区分标注。 */
  dataMode: DataMode
}

export interface LocaPickResult {
  layerId: LocaLayerId
  candidateId: string | null
  evidenceId: string | null
  name: string | null
}

export interface LocaEvidenceController {
  update(candidates: CandidateSite[], view: { pitch: number; scores?: Record<string, number> }): void
  setVisible(id: LocaLayerId, visible: boolean): void
  isVisible(id: LocaLayerId): boolean
  stats(): LocaLayerStat[]
  pick(pixel: [number, number]): LocaPickResult | null
  /** 调试探针（?ge_debug 专用）：各图层 queryFeature 的原始返回形状，用于定位拾取口径；不含 Key。 */
  debugPick?(pixel: [number, number]): Array<{ id: LocaLayerId; hasMethod: boolean; rawType: string; keys: string[] }>
  /** 调试探针：当前点位层要素坐标，便于把 POI 换算成像素。 */
  debugPoints?(): Array<[number, number]>
  destroy(): void
}

/** 柱状层只在俯仰 ≥45° 时有判读意义，低于该角度直接隐藏。 */
export const PRISM_MIN_PITCH = 45

/** 点位层超过该阈值改用官方 PointSimplifier（本 WI 只记录判定，不偷偷降精度）。 */
export const POINT_SIMPLIFIER_THRESHOLD = 3000

function pointFeature(coordinates: [number, number], properties: Record<string, unknown>): PointFeature {
  return { type: 'Feature', properties, geometry: { type: 'Point', coordinates } }
}

/** 证据数组里的 POI 摘要 → 点位层要素（按 uid 或名称+坐标去重，同点只画一次）。 */
export function poiFeatures(candidates: CandidateSite[]): { collection: FeatureCollection; dataMode: DataMode } {
  const seen = new Set<string>()
  const features: GeoFeature[] = []
  let mode: DataMode = 'realtime'
  for (const candidate of candidates) {
    for (const step of candidate.steps) {
      for (const evidence of step.evidence) {
        if (evidence.dataMode === 'frozen-sample') mode = 'frozen-sample'
        for (const poi of evidence.pois ?? []) {
          if (!isLngLat(poi.lngLat)) continue
          const key = poi.uid ? `uid:${poi.uid}` : `geo:${poi.name}@${poi.lngLat[0]},${poi.lngLat[1]}`
          if (seen.has(key)) continue
          seen.add(key)
          features.push(
            pointFeature(poi.lngLat, {
              evidenceId: evidence.id,
              candidateId: candidate.id,
              name: poi.name,
              category: poi.type,
            }),
          )
        }
      }
    }
  }
  return { collection: { type: 'FeatureCollection', features }, dataMode: mode }
}

/** 记录的几何为 LineString 的证据 → 路径层要素（步行路径只有真实采集到才画）。 */
export function pathFeatures(candidates: CandidateSite[]): { collection: FeatureCollection; dataMode: DataMode } {
  const features: GeoFeature[] = []
  let mode: DataMode = 'realtime'
  for (const candidate of candidates) {
    for (const step of candidate.steps) {
      for (const evidence of step.evidence) {
        if (evidence.dataMode === 'frozen-sample') mode = 'frozen-sample'
        const geometry = evidence.geometry
        if (!geometry || geometry.type !== 'LineString') continue
        const coordinates = geometry.coordinates
        if (!Array.isArray(coordinates) || coordinates.length < 2) continue
        const line: Array<[number, number]> = []
        for (const pair of coordinates) {
          if (!Array.isArray(pair) || pair.length < 2) continue
          const lng = Number(pair[0])
          const lat = Number(pair[1])
          if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue
          line.push([lng, lat])
        }
        if (line.length < 2) continue
        features.push({
          type: 'Feature',
          properties: { evidenceId: evidence.id, candidateId: candidate.id, name: evidence.label },
          geometry: { type: 'LineString', coordinates: line },
        })
      }
    }
  }
  return { collection: { type: 'FeatureCollection', features }, dataMode: mode }
}

/** 候选评分 → 柱状层要素；高度 = 评分归一（10 分制）× 40m，评分缺失的候选不画柱。 */
export function prismFeatures(
  candidates: CandidateSite[],
  scores: Record<string, number> | undefined,
): { collection: FeatureCollection; heights: Record<string, number> } {
  const features: GeoFeature[] = []
  const heights: Record<string, number> = {}
  for (const candidate of candidates) {
    const score = scores?.[candidate.id]
    if (typeof score !== 'number' || !Number.isFinite(score)) continue
    if (!isLngLat(candidate.lngLat)) continue
    const height = Math.max(4, Math.min(40, (score / 10) * 40))
    heights[candidate.id] = Math.round(height)
    features.push(
      pointFeature(candidate.lngLat, {
        candidateId: candidate.id,
        name: candidate.name,
        score,
        height: Math.round(height),
      }),
    )
  }
  return { collection: { type: 'FeatureCollection', features }, heights }
}

/** 证据集合里是否有实时数据（决定图层图例标注）。 */
export function evidenceMode(evidenceList: Evidence[]): DataMode {
  return evidenceList.some((evidence) => evidence.dataMode === 'realtime') ? 'realtime' : 'frozen-sample'
}

interface LocaLayerLike {
  setSource: (source: unknown) => void
  setStyle: (style: Record<string, unknown>) => void
  show: () => void
  hide: () => void
  queryFeature?: (pixel: [number, number]) => unknown
  destroy?: () => void
}

interface LocaContainerLike {
  add: (layer: unknown) => void
  remove: (layer: unknown) => void
  destroy?: () => void
}

interface LocaSourceLike {
  destroy?: () => void
}

interface LayerSlot {
  id: LocaLayerId
  layer: LocaLayerLike
  source: LocaSourceLike | null
  visible: boolean
  features: number
  dataMode: DataMode
  reason: LocaLayerReason
}

const HEAT_GRADIENT = { 0.2: '#2a9d8f', 0.4: '#48b8d0', 0.6: '#f4c95d', 0.8: '#f28f3b', 1: '#c1443c' }

function readProperties(hit: unknown): Record<string, unknown> | null {
  if (!hit || typeof hit !== 'object') return null
  const record = hit as Record<string, unknown>
  const direct = record.properties
  if (direct && typeof direct === 'object') return direct as Record<string, unknown>
  if (Array.isArray(hit)) {
    for (const item of hit) {
      const props = readProperties(item)
      if (props) return props
    }
  }
  /* Loca 拾取结果可能把业务属性放在 feature.properties 下。 */
  const nested = record.feature
  if (nested) return readProperties(nested)
  return null
}

export function createLocaEvidenceController(map: unknown): LocaEvidenceController | null {
  const Loca = getLoca()
  if (
    !Loca ||
    typeof Loca.Container !== 'function' ||
    typeof Loca.GeoJSONSource !== 'function' ||
    typeof Loca.PointLayer !== 'function' ||
    typeof Loca.HeatMapLayer !== 'function' ||
    typeof Loca.PrismLayer !== 'function' ||
    typeof Loca.LineLayer !== 'function'
  ) {
    return null
  }

  let container: LocaContainerLike | null = null
  const slots = new Map<LocaLayerId, LayerSlot>()
  const failed: LocaLayerId[] = []
  let lastPoi: Array<[number, number]> = []

  /** 建一层：数据为空则不建；任何构造异常都记为 LAYER_FAILED，绝不留下半成品图层。 */
  function ensureLayer(id: LocaLayerId, collection: FeatureCollection, dataMode: DataMode): void {
    const existing = slots.get(id)
    if (existing) {
      existing.features = collection.features.length
      existing.dataMode = dataMode
      existing.reason = collection.features.length ? 'OK' : 'NO_DATA'
      if (!collection.features.length) {
        existing.layer.hide()
        existing.visible = false
        return
      }
      replaceSource(existing, collection)
      return
    }
    if (!collection.features.length) return
    try {
      const layer = createLayer(id) as LocaLayerLike
      const source = new Loca.GeoJSONSource({ data: collection }) as LocaSourceLike
      layer.setSource(source)
      applyStyle(id, layer)
      container?.add(layer)
      slots.set(id, {
        id,
        layer,
        source,
        visible: true,
        features: collection.features.length,
        dataMode,
        reason: 'OK',
      })
    } catch {
      failed.push(id)
      recordGeEvent('loca-layer', { id, reason: 'LAYER_FAILED' })
    }
  }

  /** 2.0 换数据 = 换 GeoJSONSource；旧源必须销毁，否则每次重绘留一个数据源。 */
  function replaceSource(slot: LayerSlot, collection: FeatureCollection): void {
    try {
      const next = new Loca.GeoJSONSource({ data: collection }) as LocaSourceLike
      slot.layer.setSource(next)
      try {
        slot.source?.destroy?.()
      } catch {
        /* 旧源销毁失败不影响新数据。 */
      }
      slot.source = next
    } catch {
      slot.reason = 'LAYER_FAILED'
    }
  }

  function createLayer(id: LocaLayerId): LocaLayerLike {
    if (id === 'poi') return new Loca.PointLayer({ zIndex: 110, visible: true, zooms: [2, 20] }) as LocaLayerLike
    if (id === 'heat') return new Loca.HeatMapLayer({ zIndex: 100, visible: true, depth: false, zooms: [2, 20] }) as LocaLayerLike
    if (id === 'prism') return new Loca.PrismLayer({ zIndex: 105, visible: true, zooms: [2, 20] }) as LocaLayerLike
    return new Loca.LineLayer({ zIndex: 120, visible: true, zooms: [2, 20] }) as LocaLayerLike
  }

  /** `setStyle` 是全量覆盖：每次都必须给全字段，不能只传改动项。 */
  function applyStyle(id: LocaLayerId, layer: LocaLayerLike): void {
    if (id === 'poi') {
      layer.setStyle({ radius: 6, color: '#2a9d8f', unit: 'px', borderWidth: 1, borderColor: '#ffffff' })
      return
    }
    if (id === 'heat') {
      layer.setStyle({ radius: 26, unit: 'px', gradient: HEAT_GRADIENT, opacity: [0, 1], height: 0, difference: false })
      return
    }
    if (id === 'prism') {
      layer.setStyle({
        radius: 18,
        unit: 'px',
        sideNumber: 4,
        rotation: 0,
        altitude: 0,
        height: (_index: number, feature: unknown) => Number(readProperties(feature)?.height ?? 8),
        topColor: '#f4c95d',
        sideTopColor: '#f28f3b',
        sideBottomColor: '#c1443c',
      })
      return
    }
    layer.setStyle({ color: '#48b8d0', lineWidth: 4, borderColor: '#ffffff', borderWidth: 1, altitude: 0 })
  }

  try {
    container = new Loca.Container({ map }) as LocaContainerLike
  } catch {
    return null
  }
  const loca = container

  const controller: LocaEvidenceController = {
    update(candidates, view): void {
      const poi = poiFeatures(candidates)
      const heat = poi.collection
      lastPoi = poi.collection.features.map((feature) => feature.geometry.coordinates as [number, number])
      const prism = prismFeatures(candidates, view.scores)
      const path = pathFeatures(candidates)
      ensureLayer('poi', poi.collection, poi.dataMode)
      ensureLayer('heat', heat, poi.dataMode)
      ensureLayer('prism', prism.collection, 'realtime')
      ensureLayer('path', path.collection, path.dataMode)

      /* 柱状层只在 3D 俯视角度有效；低于阈值隐藏而不是画成扁片误导判读。 */
      const prismSlot = slots.get('prism')
      if (prismSlot) {
        const shouldShow = view.pitch >= PRISM_MIN_PITCH && prismSlot.features > 0
        if (shouldShow && !prismSlot.visible) prismSlot.layer.show()
        if (!shouldShow && prismSlot.visible) prismSlot.layer.hide()
        prismSlot.visible = shouldShow
        prismSlot.reason = prismSlot.features ? (shouldShow ? 'OK' : 'PITCH_LOW') : 'NO_DATA'
      }

      recordGeEvent('loca-layers', {
        poi: poi.collection.features.length,
        heat: heat.features.length,
        prism: prism.collection.features.length,
        path: path.collection.features.length,
        pitch: Math.round(view.pitch),
        simplified: poi.collection.features.length > POINT_SIMPLIFIER_THRESHOLD ? 1 : 0,
      })
    },
    setVisible(id, visible): void {
      const slot = slots.get(id)
      if (!slot || slot.features === 0) return
      if (visible) slot.layer.show()
      else slot.layer.hide()
      slot.visible = visible
    },
    isVisible(id): boolean {
      return slots.get(id)?.visible ?? false
    },
    stats(): LocaLayerStat[] {
      const ids: LocaLayerId[] = ['poi', 'heat', 'prism', 'path']
      return ids.map((id) => {
        const slot = slots.get(id)
        if (slot) {
          return {
            id,
            features: slot.features,
            visible: slot.visible,
            reason: slot.reason,
            dataMode: slot.dataMode,
          }
        }
        return {
          id,
          features: 0,
          visible: false,
          reason: failed.includes(id) ? 'LAYER_FAILED' : 'NO_DATA',
          dataMode: 'frozen-sample',
        }
      })
    },
    pick(pixel): LocaPickResult | null {
      /* queryFeature 是官方唯一拾取入口；按视觉层次从上往下问，先命中先返回。 */
      const order: LocaLayerId[] = ['prism', 'poi', 'path']
      for (const id of order) {
        const slot = slots.get(id)
        if (!slot || !slot.visible || typeof slot.layer.queryFeature !== 'function') continue
        let hit: unknown
        try {
          hit = slot.layer.queryFeature(pixel)
        } catch {
          continue
        }
        const props = readProperties(hit)
        if (!props) continue
        return {
          layerId: id,
          candidateId: typeof props.candidateId === 'string' ? props.candidateId : null,
          evidenceId: typeof props.evidenceId === 'string' ? props.evidenceId : null,
          name: typeof props.name === 'string' ? props.name : null,
        }
      }
      return null
    },
    debugPick(pixel): Array<{ id: LocaLayerId; hasMethod: boolean; rawType: string; keys: string[] }> {
      const order: LocaLayerId[] = ['prism', 'poi', 'path']
      return order.map((id) => {
        const slot = slots.get(id)
        if (!slot || typeof slot.layer.queryFeature !== 'function') {
          return { id, hasMethod: false, rawType: 'no-layer', keys: [] }
        }
        let raw: unknown
        try {
          raw = slot.layer.queryFeature(pixel)
        } catch (err) {
          return { id, hasMethod: true, rawType: `throw:${err instanceof Error ? err.name : 'unknown'}`, keys: [] }
        }
        const keys = raw && typeof raw === 'object' ? Object.keys(raw as Record<string, unknown>).slice(0, 8) : []
        return { id, hasMethod: true, rawType: Array.isArray(raw) ? `array(${raw.length})` : typeof raw, keys }
      })
    },
    debugPoints(): Array<[number, number]> {
      return lastPoi.slice(0, 20)
    },
    destroy(): void {
      for (const slot of slots.values()) {
        try {
          loca.remove(slot.layer)
          slot.layer.destroy?.()
          slot.source?.destroy?.()
        } catch {
          /* 单个图层销毁失败不阻断其余图层清理。 */
        }
      }
      slots.clear()
      try {
        loca.destroy?.()
      } catch {
        /* 容器销毁失败不再上抛。 */
      }
    },
  }

  return controller
}
