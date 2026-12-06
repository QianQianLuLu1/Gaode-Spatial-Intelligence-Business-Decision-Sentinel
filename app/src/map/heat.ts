import type { CandidateSite } from '@/domain/site/types'
import { getLoca } from './loader'

/**
 * Loca 热力图：商圈 POI 密度分布。
 * 口径与旧页一致——只做点位密度（每 POI 权重 1），不是客流热力；
 * 数据源是证据 POI 摘要（Evidence.pois），无摘要时如实返回空，不补点、不猜坐标。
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
      if (!evidence.pois) continue
      for (const poi of evidence.pois) {
        const lng = poi.lngLat[0]
        const lat = poi.lngLat[1]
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

export interface HeatController {
  update(points: HeatPoint[]): void
  setVisible(visible: boolean): void
  destroy(): void
}

/**
 * 创建 Loca 热力层控制器。
 * Loca 未加载成功（网络/版本问题）返回 null，调用方如实降级为「热力图不可用」，不阻塞地图本身。
 * Loca.Container 独立于 map.clearMap()，覆盖物重绘不会误删热力层。
 */
export function createHeatController(map: unknown): HeatController | null {
  const Loca = getLoca()
  if (!Loca || typeof Loca.Container !== 'function' || typeof Loca.HeatMapLayer !== 'function') {
    return null
  }
  try {
    const loca = new Loca.Container({ map })
    const layer = new Loca.HeatMapLayer({
      zIndex: 50,
      opacity: 1,
      visible: true,
    })
    loca.add(layer)
    layer.setOptions({
      style: {
        radius: 26,
        color: {
          0.2: '#2a9d8f',
          0.4: '#48b8d0',
          0.6: '#f4c95d',
          0.8: '#f28f3b',
          1: '#c1443c',
        },
      },
    })
    return {
      update(points: HeatPoint[]): void {
        if (points.length === 0) {
          layer.setData([], { type: 'json', lnglat: 'lnglat' })
          return
        }
        layer.setData(
          points.map((point) => ({ lnglat: point.lngLat, count: point.weight })),
          { type: 'json', lnglat: 'lnglat' },
        )
      },
      setVisible(visible: boolean): void {
        layer.setVisible(visible)
      },
      destroy(): void {
        try {
          loca.remove(layer)
          if (typeof loca.destroy === 'function') loca.destroy()
        } catch {
          /* 销毁异常不向上抛，避免影响地图本体销毁。 */
        }
      },
    }
  } catch {
    return null
  }
}
