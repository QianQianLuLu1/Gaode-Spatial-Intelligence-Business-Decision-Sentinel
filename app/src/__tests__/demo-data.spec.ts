import { readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { embeddedDemoData } from '@/demo/data'
import type { DemoCity, DemoGeoJSON } from '@/demo/types'

/* vitest 会把 import.meta.url 改写成 http URL，直接用路径解析（用例 cwd = app/） */
const GEO_FILE = resolve(process.cwd(), 'public/demo/world.geojson')
const CITIES_FILE = resolve(process.cwd(), 'public/demo/cities.json')

function finiteCoords(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every(finiteCoords)
  return true
}

describe('离线包内联数据', () => {
  const world = {
    type: 'FeatureCollection',
    features: Array.from({ length: 100 }, () => ({
      type: 'Feature',
      properties: { name: 'x' },
      geometry: { type: 'Point', coordinates: [0, 0] },
    })),
  } as unknown as DemoGeoJSON

  it('没有内联数据时返回 null，走正常 fetch', () => {
    expect(embeddedDemoData(undefined)).toBeNull()
  })

  it('内联数据完整时直接返回，并过滤非法坐标城市', () => {
    const result = embeddedDemoData({
      world,
      cities: [
        { id: 'ok', zh: '北京', en: 'Beijing', country: '中国', lat: 39.9, lon: 116.4, region: '亚洲' },
        { id: 'bad', zh: '坏点', en: 'Bad', country: '中国', lat: 999, lon: 0, region: '亚洲' },
      ],
      exhibition: { title: '演示' },
    })
    expect(result?.world.features).toHaveLength(100)
    expect(result?.cities.map((city) => city.id)).toEqual(['ok'])
    expect(result?.exhibition.title).toBe('演示')
  })

  it('世界要素不足或城市坐标全非法时明确抛错', () => {
    expect(() => embeddedDemoData({ world: { ...world, features: [] }, cities: [] })).toThrow(/要素不足/)
    expect(() =>
      embeddedDemoData({ world, cities: [{ id: 'bad', zh: '坏点', en: 'Bad', country: '中国', lat: 999, lon: 0, region: '亚洲' }] }),
    ).toThrow(/无合法坐标/)
  })
})

describe('demo data assets', () => {
  it('world.geojson 要素充足、含中国、坐标全有限、体积受控', () => {
    const geo = JSON.parse(readFileSync(GEO_FILE, 'utf8')) as DemoGeoJSON
    expect(geo.features.length).toBeGreaterThanOrEqual(170)
    expect(geo.features.some((feature) => feature.properties.name === 'China')).toBe(true)
    for (const feature of geo.features) {
      expect(finiteCoords(feature.geometry.coordinates)).toBe(true)
    }
    expect(statSync(GEO_FILE).size).toBeLessThan(900 * 1024)
  })

  it('cities.json 有 8 个演示城市且经纬度有效', () => {
    const doc = JSON.parse(readFileSync(CITIES_FILE, 'utf8')) as { cities: DemoCity[] }
    expect(doc.cities).toHaveLength(8)
    for (const city of doc.cities) {
      expect(city.zh).toBeTruthy()
      expect(city.lat).toBeGreaterThanOrEqual(-90)
      expect(city.lat).toBeLessThanOrEqual(90)
      expect(city.lon).toBeGreaterThanOrEqual(-180)
      expect(city.lon).toBeLessThanOrEqual(180)
    }
  })
})
