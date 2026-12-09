/**
 * Loca 2.0 只接受标准 GeoJSON（见 work/AMAP-LOCA-API-CHECK.md 第三节）。
 * 这里只放图层适配器共用的最小几何类型，避免各模块各自重复声明。
 */
export type LngLat = [number, number]

export interface PointFeature {
  type: 'Feature'
  properties: Record<string, unknown>
  geometry: { type: 'Point'; coordinates: LngLat }
}

export interface LineFeature {
  type: 'Feature'
  properties: Record<string, unknown>
  geometry: { type: 'LineString'; coordinates: LngLat[] }
}

export interface PolygonFeature {
  type: 'Feature'
  properties: Record<string, unknown>
  geometry: { type: 'Polygon'; coordinates: LngLat[][] }
}

export type GeoFeature = PointFeature | LineFeature | PolygonFeature

export interface FeatureCollection<F extends GeoFeature = GeoFeature> {
  type: 'FeatureCollection'
  features: F[]
}

export function isLngLat(value: LngLat): boolean {
  const [lng, lat] = value
  return Number.isFinite(lng) && Number.isFinite(lat) && lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90
}
