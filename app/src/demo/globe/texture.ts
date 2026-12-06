import type { DemoGeoJSON } from '../types'
import type { GlobePalette } from './palette'
import { polygonsOf, ringSpan, traceRing } from './projection'

export interface TextureResult {
  canvas: HTMLCanvasElement
  stats: { features: number; polygons: number; skipped: number; size: number }
}

/* 等距圆柱纹理：GeoJSON 环直接画到 2:1 Canvas，再贴到球体。
   反子午线环画两遍（x 与 x-w），避免跨 ±180° 时出现整条横向拉丝。 */
export function createWorldTexture(
  geojson: DemoGeoJSON,
  size: number,
  palette: GlobePalette,
): TextureResult {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size / 2
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D 不可用')

  const w = canvas.width
  const h = canvas.height
  const lineWidth = Math.max(1, size / 2048)
  const stats = { features: 0, polygons: 0, skipped: 0, size }
  let drawn = 0

  ctx.fillStyle = palette.ocean
  ctx.fillRect(0, 0, w, h)

  /* 经纬网：每 30°，压在陆地下方，只做空间参照 */
  ctx.strokeStyle = palette.grid
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let lon = -180; lon <= 180; lon += 30) {
    const x = ((lon + 180) / 360) * w
    ctx.moveTo(x, 0)
    ctx.lineTo(x, h)
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * h
    ctx.moveTo(0, y)
    ctx.lineTo(w, y)
  }
  ctx.stroke()

  for (const feature of geojson.features) {
    stats.features++
    for (const poly of polygonsOf(feature.geometry)) {
      const outer = poly[0]
      if (!outer || outer.length < 3) {
        stats.skipped++
        continue
      }
      const unwrapped = ringSpan(outer) > 180
      const offsets = unwrapped ? [0, -w] : [0]

      for (const dx of offsets) {
        ctx.beginPath()
        traceRing(ctx, outer, w, h, dx, unwrapped)
        for (let hi = 1; hi < poly.length; hi++) {
          if (poly[hi] && poly[hi].length >= 3) traceRing(ctx, poly[hi], w, h, dx, unwrapped)
        }
        ctx.fillStyle = palette.land
        ctx.fill('evenodd')

        ctx.strokeStyle = palette.line
        ctx.lineWidth = lineWidth
        ctx.stroke()
      }
      stats.polygons++
      drawn++
    }
  }

  if (drawn === 0) throw new Error('未画出任何陆地多边形')
  return { canvas, stats }
}
