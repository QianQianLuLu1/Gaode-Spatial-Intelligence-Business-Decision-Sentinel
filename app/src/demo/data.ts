import type { DemoCity, DemoExhibition, DemoGeoJSON } from './types'

const BASE = import.meta.env.BASE_URL

async function getJson<T>(name: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${BASE}demo/${name}`, { signal, headers: { accept: 'application/json' } })
  if (!response.ok) throw new Error(`${name} 加载失败（HTTP ${response.status}）`)
  return (await response.json()) as T
}

export interface DemoData {
  world: DemoGeoJSON
  cities: DemoCity[]
  exhibition: DemoExhibition
}

export async function loadDemoData(signal: AbortSignal): Promise<DemoData> {
  const [world, cityDoc] = await Promise.all([
    getJson<DemoGeoJSON>('world.geojson', signal),
    getJson<{ exhibition?: DemoExhibition; cities?: DemoCity[] }>('cities.json', signal),
  ])

  if (!Array.isArray(world.features) || world.features.length < 100) {
    throw new Error('world.geojson 要素不足')
  }
  const cities = (cityDoc.cities ?? []).filter(
    (city) => Number.isFinite(city.lat) && Number.isFinite(city.lon),
  )
  if (!cities.length) throw new Error('cities.json 没有可用城市')

  return { world, cities, exhibition: cityDoc.exhibition ?? {} }
}
