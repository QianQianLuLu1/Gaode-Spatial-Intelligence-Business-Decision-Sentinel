import type { CandidateSite, Verdict } from '@/domain/site/types'
import type { MapHandle } from './map'

const COLORS: Record<Verdict, string> = {
  go: '#1f8f5f',
  supplement: '#c6861a',
  drop: '#b9473f',
}

const LABELS: Record<Verdict, string> = {
  go: '可谈',
  supplement: '补证',
  drop: '放弃',
}

export interface OverlayItem {
  candidate: CandidateSite
  verdict: Verdict
}

/** 8 类覆盖物先落 3 类：候选点、1,000 m 商圈圆、可达线。 */
export function renderOverlays(handle: MapHandle, items: OverlayItem[], selectedId: string | null): void {
  const { map, AMap } = handle
  map.clearMap()

  for (const item of items) {
    const { candidate, verdict } = item
    const color = COLORS[verdict]
    const selected = candidate.id === selectedId

    const marker = new AMap.Marker({
      position: candidate.lngLat,
      title: candidate.name,
      zIndex: selected ? 120 : 100,
      content: `<div class="amap-site-marker" style="--site-color:${color}">
        <strong>${candidate.name}</strong><span>${LABELS[verdict]}</span>
      </div>`,
      anchor: 'bottom-center',
    })
    marker.setMap(map)

    const circle = new AMap.Circle({
      center: candidate.lngLat,
      radius: 1000,
      strokeColor: color,
      strokeOpacity: selected ? 0.9 : 0.45,
      strokeWeight: selected ? 2 : 1,
      fillColor: color,
      fillOpacity: selected ? 0.08 : 0.03,
    })
    circle.setMap(map)

    const access = candidate.steps.find((step) => step.id === 'access')?.evidence.find((ev) => ev.geometry?.type === 'LineString')
    if (access?.geometry && Array.isArray(access.geometry.coordinates)) {
      const path = access.geometry.coordinates as [number, number][]
      const line = new AMap.Polyline({
        path,
        strokeColor: color,
        strokeWeight: selected ? 4 : 2,
        strokeOpacity: 0.85,
        showDir: true,
      })
      line.setMap(map)
    }
  }

  if (items.length > 0) map.setFitView(undefined, false, [60, 60, 60, 60])
}
