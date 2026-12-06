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

/* 单文件离线包由构建器注入这份数据；存在时不再 fetch，file:// 下也能直接开。 */
interface EmbeddedDemoData {
  world?: DemoGeoJSON
  cities?: DemoCity[]
  exhibition?: DemoExhibition
}

declare global {
  interface Window {
    __DEMO_DATA__?: EmbeddedDemoData
  }
}

function isUsableCity(city: DemoCity): boolean {
  return (
    Number.isFinite(city.lat) &&
    city.lat >= -90 &&
    city.lat <= 90 &&
    Number.isFinite(city.lon) &&
    city.lon >= -180 &&
    city.lon <= 180
  )
}

export function embeddedDemoData(source: EmbeddedDemoData | undefined): DemoData | null {
  if (!source) return null
  const world = source.world
  if (!world || !Array.isArray(world.features) || world.features.length < 100) {
    throw new Error('离线包内 world.geojson 要素不足')
  }
  if (!Array.isArray(source.cities) || !source.cities.length) {
    throw new Error('离线包内 cities.json 没有可用城市')
  }
  const cities = source.cities.filter(isUsableCity)
  if (!cities.length) throw new Error('离线包内 cities.json 无合法坐标')
  return {
    world,
    cities,
    exhibition: source.exhibition ?? {},
  }
}

export async function loadDemoData(signal: AbortSignal): Promise<DemoData> {
  const embedded = embeddedDemoData(typeof window === 'undefined' ? undefined : window.__DEMO_DATA__)
  if (embedded) return embedded

  const [world, cityDoc] = await Promise.all([
    getJson<DemoGeoJSON>('world.geojson', signal),
    getJson<{ exhibition?: DemoExhibition; cities?: DemoCity[] }>('cities.json', signal),
  ])

  if (!Array.isArray(world.features) || world.features.length < 100) {
    throw new Error('world.geojson 要素不足')
  }
  const cities = (cityDoc.cities ?? []).filter(isUsableCity)
  if (!cities.length) throw new Error('cities.json 没有可用城市')

  return { world, cities, exhibition: cityDoc.exhibition ?? {} }
}
