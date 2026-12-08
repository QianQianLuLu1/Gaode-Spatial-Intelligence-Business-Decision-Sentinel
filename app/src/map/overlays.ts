import type { CandidateSite, LocaleLike, Verdict } from '@/domain/site/types'
import { TRADE_AREA } from '@/domain/site/constants'
import { pick, verdictShort } from '@/domain/site/labels'
import { translate } from '@/i18n/translate'
import type { MapHandle } from './map'
import {
  buildLegend,
  lineGeometriesByTool,
  pointGeometries,
  polygonGeometry,
  validLngLat,
  type LegendItem,
} from './legend'

const COLORS: Record<Verdict, string> = {
  go: '#1f8f5f',
  supplement: '#c6861a',
  drop: '#b9473f',
}

export interface OverlayItem {
  candidate: CandidateSite
  verdict: Verdict
}

export interface OverlayCounts {
  marker: number
  circle: number
  polyline: number
  polygon: number
  emergency: number
}

export interface OverlayRenderResult {
  legend: LegendItem[]
  counts: OverlayCounts
}

/**
 * Evidence → 几何的唯一适配点。规则：
 * - 候选点本身必画（坐标非法则跳过并记 INVALID_COORD）；
 * - 竞品点只在证据带 Point 几何时画，否则图例记 NO_GEOMETRY，不补 0、不猜坐标；
 * - 商圈有 Polygon 画面，否则沿用 1,000 m 代理圆（图例记 PROXY_CIRCLE）；
 * - 单个覆盖物异常只影响它自己，其余继续画。
 */
export function renderOverlays(
  handle: MapHandle,
  items: OverlayItem[],
  selectedId: string | null,
  locale: LocaleLike = 'zh',
): OverlayRenderResult {
  const { map, AMap } = handle
  const legend = buildLegend(items, locale)
  const counts: OverlayCounts = { marker: 0, circle: 0, polyline: 0, polygon: 0, emergency: 0 }
  map.clearMap()

  for (const item of items) {
    const { candidate, verdict } = item
    const color = COLORS[verdict]
    const selected = candidate.id === selectedId
    const center = validLngLat(candidate.lngLat)

    const markReason = (kind: LegendItem['kind'], reason: LegendItem['reason']) => {
      const target = legend.find((entry) => entry.kind === kind && entry.id.endsWith(candidate.id))
      if (target) target.reason = reason
    }

    const name = pick(candidate.name, candidate.nameEn, locale)
    if (center) {
      try {
        const marker = new AMap.Marker({
          position: center,
          title: name,
          zIndex: selected ? 120 : 100,
          /* 候选标记只做标注、不接交互：可点会吞掉地图点击，导致 L3 图层拾取在候选点上失效。 */
          content: `<div class="amap-site-marker" style="--site-color:${color}">
            <strong>${name}</strong><span>${verdictShort(verdict, locale)}</span>
          </div>`,
          anchor: 'bottom-center',
        })
        marker.setMap(map)
        counts.marker += 1
      } catch {
        markReason('candidate', 'OVERLAY_ERROR')
      }
    }

    const tradePolygon = polygonGeometry(candidate, 'trade_area')
    if (tradePolygon) {
      try {
        const polygon = new AMap.Polygon({
          path: tradePolygon,
          strokeColor: color,
          strokeWeight: selected ? 2 : 1,
          strokeOpacity: 0.9,
          fillColor: color,
          fillOpacity: selected ? 0.1 : 0.05,
        })
        polygon.setMap(map)
        counts.polygon += 1
      } catch {
        markReason('trade_area', 'OVERLAY_ERROR')
      }
    } else if (center) {
      try {
        const circle = new AMap.Circle({
          center,
          radius: TRADE_AREA.radius,
          strokeColor: color,
          strokeOpacity: selected ? 0.9 : 0.45,
          strokeWeight: selected ? 2 : 1,
          fillColor: color,
          fillOpacity: selected ? 0.08 : 0.03,
        })
        circle.setMap(map)
        counts.circle += 1
      } catch {
        markReason('trade_area', 'OVERLAY_ERROR')
      }
    }

    for (const point of pointGeometries(candidate, 'competition')) {
      try {
        const competitor = new AMap.Marker({
          position: point,
          zIndex: 90,
          content: `<div class="amap-competitor-dot" style="--site-color:${color}" title="${translate(locale, 'map.competitorTitle')}"></div>`,
          anchor: 'center',
        })
        competitor.setMap(map)
        counts.marker += 1
      } catch {
        markReason('competition', 'OVERLAY_ERROR')
        break
      }
    }

    const access = candidate.steps
      .find((step) => step.id === 'access')
      ?.evidence.find((ev) => ev.geometry?.type === 'LineString')
    const accessPath = access?.geometry
      ? (access.geometry.coordinates as unknown[]).map(validLngLat).filter((p): p is [number, number] => p !== null)
      : []
    if (accessPath.length >= 2) {
      try {
        const line = new AMap.Polyline({
          path: accessPath,
          strokeColor: color,
          strokeWeight: selected ? 4 : 2,
          strokeOpacity: 0.85,
          showDir: true,
        })
        line.setMap(map)
        counts.polyline += 1
      } catch {
        markReason('access', 'OVERLAY_ERROR')
      }
    }

    /* 应急驾车线：固定红色虚线，与步行线（结论色实线）在视觉上区分；无几何记缺口不猜坐标。 */
    for (const emergencyPath of lineGeometriesByTool(candidate, 'access', 'maps_direction_driving')) {
      try {
        const emergencyLine = new AMap.Polyline({
          path: emergencyPath,
          strokeColor: '#b9473f',
          strokeWeight: selected ? 4 : 3,
          strokeOpacity: 0.9,
          strokeStyle: 'dashed',
          showDir: true,
        })
        emergencyLine.setMap(map)
        counts.emergency += 1
      } catch {
        markReason('emergency', 'OVERLAY_ERROR')
        break
      }
    }
  }

  if (items.length > 0) map.setFitView(undefined, false, [60, 60, 60, 60])
  return { legend, counts }
}
