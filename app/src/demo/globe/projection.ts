export type Ring = Array<[number, number]>

export function lonLatToXY(lon: number, lat: number, w: number, h: number): [number, number] {
  return [((lon + 180) / 360) * w, ((90 - lat) / 180) * h]
}

export function clampLonLat(lon: number, lat: number): [number, number] {
  return [Math.max(-180, Math.min(180, lon)), Math.max(-90, Math.min(90, lat))]
}

export function polygonsOf(geometry: { type: string; coordinates: unknown } | null | undefined): Ring[][] {
  if (!geometry) return []
  const raw = geometry.coordinates as unknown
  const candidates = geometry.type === 'Polygon' ? [raw] : geometry.type === 'MultiPolygon' ? (raw as unknown[]) : []
  return candidates.filter((poly): poly is Ring[] => Array.isArray(poly) && Array.isArray(poly[0]))
}

export function ringSpan(ring: Ring): number {
  let min = Infinity
  let max = -Infinity
  for (const [lon] of ring) {
    if (!Number.isFinite(lon)) continue
    if (lon < min) min = lon
    if (lon > max) max = lon
  }
  return max - min
}

/* 反子午线：跨度超过 180° 的环把负经度平移到 0–360，再画两遍（x 与 x-w） */
export function ringPoints(ring: Ring, w: number, h: number, dx = 0, unwrapped = false): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (const [lon, lat] of ring) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue
    /* 反子午线平移后的经度允许落在 0–360，不能再 clamp 回 180，否则会被压在画布右缘 */
    const lonUse = unwrapped && lon < 0 ? lon + 360 : Math.max(-180, Math.min(180, lon))
    const latUse = Math.max(-90, Math.min(90, lat))
    const [x, y] = lonLatToXY(lonUse, latUse, w, h)
    out.push([x + dx, y])
  }
  return out
}

export function traceRing(ctx: CanvasRenderingContext2D, ring: Ring, w: number, h: number, dx = 0, unwrapped = false): void {
  const points = ringPoints(ring, w, h, dx, unwrapped)
  if (points.length < 3) return
  const [x0, y0] = points[0]
  ctx.moveTo(x0, y0)
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1])
  ctx.closePath()
}
