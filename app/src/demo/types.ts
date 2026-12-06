export interface DemoCity {
  id: string
  zh: string
  en: string
  country: string
  lat: number
  lon: number
  region?: string
}

export interface DemoExhibition {
  title?: string
  subtitle?: string
  intro?: string
}

export interface DemoGeoFeature {
  type: 'Feature'
  properties: { name: string; iso: string }
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: number[][] | number[][][] | number[][][][] }
}

export interface DemoGeoJSON {
  type: 'FeatureCollection'
  metadata?: Record<string, string>
  features: DemoGeoFeature[]
}
