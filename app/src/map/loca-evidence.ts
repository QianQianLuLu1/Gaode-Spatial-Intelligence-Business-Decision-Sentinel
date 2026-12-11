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
export type LocaLayerId = 'poi' | 'heat' | 'prism' | 'path' | 'grid' | 'district' | 'link'

/** 图层全集：图层面板与统计按此顺序展开，新增图层只改这一处。 */
export const LOCA_LAYER_IDS: readonly LocaLayerId[] = ['poi', 'heat', 'prism', 'path', 'grid', 'district', 'link']

export type LocaLayerReason = 'OK' | 'NO_DATA' | 'NO_LOCA' | 'PITCH_LOW' | 'LAYER_FAILED' | 'SIMPLIFIED'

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
  /** 宿主被压成 0×0 时暂停渲染循环：0 尺寸下投影会抛 `Pixel(NaN, NaN)`。 */
  pause(): void
  /** 恢复可见后继续渲染；无动画循环时为空操作。 */
  resume(): void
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

/**
 * 点位 → 网格密度块：把每个 POI 落到约 160m 的格子里计数，格子高 = 该格 POI 数。
 * 网格只反映「点位密度」，不是客流；为空的格子不画（避免整片假热区）。
 */
export function gridFeatures(collection: FeatureCollection): { collection: FeatureCollection; cells: number } {
  const CELL = 0.0016
  const counts = new Map<string, number>()
  for (const feature of collection.features) {
    const coordinates = feature.geometry.coordinates
    if (!Array.isArray(coordinates)) continue
    const lng = Number(coordinates[0])
    const lat = Number(coordinates[1])
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue
    const key = `${Math.floor(lng / CELL)}:${Math.floor(lat / CELL)}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const features: GeoFeature[] = []
  for (const [key, count] of counts) {
    const [ix, iy] = key.split(':').map(Number)
    const west = ix * CELL
    const south = iy * CELL
    features.push({
      type: 'Feature',
      properties: { count, name: `${count} 个点位` },
      geometry: {
        type: 'Polygon',
        coordinates: [[[west, south], [west + CELL, south], [west + CELL, south + CELL], [west, south + CELL], [west, south]]],
      },
    })
  }
  return { collection: { type: 'FeatureCollection', features }, cells: features.length }
}

/** 证据里记录为 Polygon 的面（商圈范围/行政区边界）→ 面图层要素。 */
export function districtFeatures(candidates: CandidateSite[]): { collection: FeatureCollection; dataMode: DataMode } {
  const features: GeoFeature[] = []
  let mode: DataMode = 'realtime'
  for (const candidate of candidates) {
    for (const step of candidate.steps) {
      for (const evidence of step.evidence) {
        if (evidence.dataMode === 'frozen-sample') mode = 'frozen-sample'
        const geometry = evidence.geometry
        if (!geometry || geometry.type !== 'Polygon') continue
        const rings = geometry.coordinates
        if (!Array.isArray(rings) || !rings.length) continue
        features.push({
          type: 'Feature',
          properties: { evidenceId: evidence.id, name: evidence.label },
          geometry: { type: 'Polygon', coordinates: rings as Array<[number, number]>[] },
        })
      }
    }
  }
  return { collection: { type: 'FeatureCollection', features }, dataMode: mode }
}

/**
 * 候选 → 步行线起点 的连线（link）：只连接「真实走过」的线段，没有路径证据的候选不画。
 * 用途是看清「候选与到达口的关系」，不是直线距离结论。
 */
export function linkFeatures(candidates: CandidateSite[]): { collection: FeatureCollection; dataMode: DataMode } {
  const features: GeoFeature[] = []
  let mode: DataMode = 'realtime'
  const paths = pathFeatures(candidates)
  for (const candidate of candidates) {
    if (!isLngLat(candidate.lngLat)) continue
    const line = paths.collection.features.find((feature) => feature.properties?.candidateId === candidate.id)
    const coordinates = line?.geometry.coordinates
    if (!Array.isArray(coordinates) || !coordinates.length) continue
    const start = coordinates[0]
    if (!Array.isArray(start)) continue
    features.push({
      type: 'Feature',
      properties: { candidateId: candidate.id, name: candidate.name },
      geometry: { type: 'LineString', coordinates: [[candidate.lngLat[0], candidate.lngLat[1]], [Number(start[0]), Number(start[1])]] },
    })
  }
  if (paths.dataMode === 'frozen-sample') mode = 'frozen-sample'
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

/** 等距抽样到 limit 条以内（保序），用于超阈值点位的真降采样。 */
export function sampleFeatures(collection: FeatureCollection, limit: number): FeatureCollection {
  const total = collection.features.length
  if (total <= limit || limit <= 0) return collection
  const stride = Math.ceil(total / limit)
  const features: GeoFeature[] = []
  for (let index = 0; index < total; index += stride) features.push(collection.features[index])
  return { type: 'FeatureCollection', features }
}

interface LocaLayerLike {
  setSource: (source: unknown) => void
  setStyle: (style: Record<string, unknown>) => void
  show: () => void
  hide: () => void
  addAnimate?: (opts: Record<string, unknown>) => void
  queryFeature?: (pixel: [number, number]) => unknown
  destroy?: () => void
}

/** 柱体呼吸动画：只做高度缩放，不改数据；官方 addAnimate 各版本参数有差异，
 *  失败就当作「无动画」并记事件，绝不让动画异常影响图层本身。 */
function animatePrism(layer: LocaLayerLike): void {
  if (typeof layer.addAnimate !== 'function') return
  try {
    layer.addAnimate({ key: 'height', value: [0.9, 1.1], duration: 3000, easing: 'Linear', loop: true })
    recordGeEvent('loca-animate', { layer: 'prism', ok: 1 })
  } catch {
    recordGeEvent('loca-animate', { layer: 'prism', ok: 0 })
  }
}

interface LocaContainerLike {
  add: (layer: unknown) => void
  remove: (layer: unknown) => void
  destroy?: () => void
  /** Loca 2.0 的渲染循环（官方 animate.start/pause/stop）；测试替身可能没有。 */
  animate?: { pause?: () => void; start?: () => void }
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
    typeof Loca.LineLayer !== 'function' ||
    typeof Loca.PolygonLayer !== 'function'
  ) {
    return null
  }

  let container: LocaContainerLike | null = null
  const slots = new Map<LocaLayerId, LayerSlot>()
  const failed: LocaLayerId[] = []
  let lastPoi: Array<[number, number]> = []
  /* 0×0 期间暂停渲染循环：Loca 每帧按 map.getSize() 投影，尺寸为 0 会抛 Pixel(NaN, NaN)。 */
  let paused = false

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
      if (id === 'prism') animatePrism(layer)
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
    /* 网格/行政面都用官方 PolygonLayer（GridLayer、DistrictLayer 在 2.0 参考手册里没有
       已核实的构造契约，按 PolygonLayer 画同一份几何，接口只依赖已验证类）。 */
    if (id === 'grid') {
      return new Loca.PolygonLayer({ zIndex: 95, visible: true, zooms: [2, 20], opacity: 0.75, depth: true }) as LocaLayerLike
    }
    if (id === 'district') {
      return new Loca.PolygonLayer({ zIndex: 90, visible: true, zooms: [2, 20], opacity: 0.35, depth: false }) as LocaLayerLike
    }
    if (id === 'link') return new Loca.LineLayer({ zIndex: 118, visible: true, zooms: [2, 20] }) as LocaLayerLike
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
    if (id === 'grid') {
      layer.setStyle({
        topColor: '#2a9d8f',
        sideTopColor: '#48b8d0',
        sideBottomColor: '#2a9d8f',
        altitude: 0,
        height: (_index: number, feature: unknown) => Math.min(40, 4 + Number(readProperties(feature)?.count ?? 1) * 4),
      })
      return
    }
    if (id === 'district') {
      layer.setStyle({ topColor: '#48b8d0', sideTopColor: '#48b8d0', sideBottomColor: '#48b8d0', altitude: 0, height: 0 })
      return
    }
    if (id === 'link') {
      layer.setStyle({ color: '#c1443c', lineWidth: 2, dash: [10, 6], borderWidth: 0, altitude: 0 })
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
      /* 暂停态不换源、不显隐：0 尺寸下任何一次图层写入都可能触发一次投影。
         恢复可见由宿主重新 redraw()，数据不会丢。 */
      if (paused) return
      const raw = poiFeatures(candidates)
      /* 超过阈值不再「画全量但记一笔」：按等距抽样真降采样，图层状态标 SIMPLIFIED，
         用户在图层面板看到的要素数就是实际绘制数。 */
      const simplified = raw.collection.features.length > POINT_SIMPLIFIER_THRESHOLD
      const poi = simplified
        ? { collection: sampleFeatures(raw.collection, POINT_SIMPLIFIER_THRESHOLD), dataMode: raw.dataMode }
        : raw
      const heat = poi.collection
      lastPoi = poi.collection.features.map((feature) => feature.geometry.coordinates as [number, number])
      const prism = prismFeatures(candidates, view.scores)
      const path = pathFeatures(candidates)
      const grid = gridFeatures(poi.collection)
      const district = districtFeatures(candidates)
      const link = linkFeatures(candidates)
      ensureLayer('poi', poi.collection, poi.dataMode)
      ensureLayer('heat', heat, poi.dataMode)
      ensureLayer('prism', prism.collection, 'realtime')
      ensureLayer('path', path.collection, path.dataMode)
      ensureLayer('grid', grid.collection, poi.dataMode)
      ensureLayer('district', district.collection, district.dataMode)
      ensureLayer('link', link.collection, link.dataMode)

      if (simplified) {
        for (const id of ['poi', 'heat', 'grid'] as const) {
          const slot = slots.get(id)
          if (slot && slot.features > 0) slot.reason = 'SIMPLIFIED'
        }
      }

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
        grid: grid.cells,
        district: district.collection.features.length,
        link: link.collection.features.length,
        pitch: Math.round(view.pitch),
        simplified: simplified ? 1 : 0,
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
      return LOCA_LAYER_IDS.map((id) => {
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
    pause(): void {
      if (paused) return
      paused = true
      try {
        loca.animate?.pause?.()
        recordGeEvent('loca-render', { paused: 1 })
      } catch {
        /* 无动画循环（旧版本或测试替身）时无需暂停。 */
      }
    },
    resume(): void {
      if (!paused) return
      paused = false
      try {
        loca.animate?.start?.()
        recordGeEvent('loca-render', { paused: 0 })
      } catch {
        /* 同上：恢复失败不影响图层数据，下一次 update 仍会重画。 */
      }
    },
    pick(pixel): LocaPickResult | null {
      /* queryFeature 是官方唯一拾取入口；按视觉层次从上往下问，先命中先返回。 */
      const order: LocaLayerId[] = ['prism', 'poi', 'path', 'link']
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
      const order: LocaLayerId[] = ['prism', 'poi', 'path', 'link']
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
