export interface DemoCurrency {
  code: string
  zh: string
  en?: string
  sym: string
}

export interface DemoCity {
  id: string
  zh: string
  en: string
  country: string
  countryEn?: string
  lat: number
  lon: number
  region?: string
  regionEn?: string
  quote?: string
  quoteEn?: string
  desc?: string
  descEn?: string
  cur?: DemoCurrency
}

export interface DemoExhibition {
  title?: string
  titleEn?: string
  subtitle?: string
  subtitleEn?: string
  intro?: string
  introEn?: string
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
