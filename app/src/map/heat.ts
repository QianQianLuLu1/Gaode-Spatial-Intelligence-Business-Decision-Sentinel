import type { CandidateSite } from '@/domain/site/types'
import type { FeatureCollection, PointFeature } from './geo'

/**
 * 热力层数据：只做「POI 点位密度」（每点权重 1），不是客流热力。
 * 客流类代理指标必须在图例标注为代理，本模块不产出任何客流结论。
 *
 * 图层挂载与生命周期统一由 `map/loca-evidence.ts` 的单容器适配器负责——官方未声明
 * 同一 map 可建多个 `Loca.Container`，因此这里只留纯数据函数。
 */
export interface HeatPoint {
  lngLat: [number, number]
  weight: number
}

/** 单候选 → 热力点：证据 POI 摘要逐点提取，权重恒 1（点位密度口径）。 */
export function heatPoints(candidate: CandidateSite): HeatPoint[] {
  const points: HeatPoint[] = []
  for (const step of candidate.steps) {
    for (const evidence of step.evidence) {
      for (const poi of evidence.pois ?? []) {
        const [lng, lat] = poi.lngLat
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue
        if (lng < -180 || lng > 180 || lat < -90 || lat > 90) continue
        points.push({ lngLat: [lng, lat], weight: 1 })
      }
    }
  }
  return points
}

/** 多候选合并热力点（地图证据视图一次画全部候选）。 */
export function heatPointsOf(candidates: CandidateSite[]): HeatPoint[] {
  return candidates.flatMap((candidate) => heatPoints(candidate))
}

/** 热力点 → 官方要求的标准 GeoJSON（properties.count 作为热力值）。 */
export function heatFeatureCollection(points: HeatPoint[]): FeatureCollection<PointFeature> {
  return {
    type: 'FeatureCollection',
    features: points.map((point) => ({
      type: 'Feature',
      properties: { count: point.weight },
      geometry: { type: 'Point', coordinates: [point.lngLat[0], point.lngLat[1]] },
    })),
  }
}
