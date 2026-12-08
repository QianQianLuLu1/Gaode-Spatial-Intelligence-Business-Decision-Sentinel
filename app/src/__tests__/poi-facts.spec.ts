import { describe, expect, it } from 'vitest'
import { mergePoiFacts, normalizePoiList, normalizeRestPoi, parseLngLat, toEvidencePoi, type PoiFact } from '@/services/poi-facts'

function fact(overrides: Partial<PoiFact> = {}): PoiFact {
  return {
    uid: 'B001',
    name: '星巴克',
    type: '餐饮服务;咖啡厅',
    lngLat: [112.98, 28.19],
    source: 'rest',
    dataMode: 'realtime',
    capturedAt: '2026-12-08T05:00:00.000Z',
    ...overrides,
  }
}

describe('POI 归一化：坐标与字段解析', () => {
  it('同时接受字符串、数组与 LngLat 对象', () => {
    expect(parseLngLat('112.9,28.1')).toEqual([112.9, 28.1])
    expect(parseLngLat([112.9, 28.1])).toEqual([112.9, 28.1])
    expect(parseLngLat({ lng: 112.9, lat: 28.1 })).toEqual([112.9, 28.1])
    expect(parseLngLat({ getLng: () => 112.9, getLat: () => 28.1 })).toEqual([112.9, 28.1])
  })

  it('越界、非数值、坏字符串一律返回 null，不返回近似值', () => {
    expect(parseLngLat('112.9')).toBeNull()
    expect(parseLngLat('abc,def')).toBeNull()
    expect(parseLngLat('200,28')).toBeNull()
    expect(parseLngLat(null)).toBeNull()
  })

  it('REST 条目缺坐标即丢弃，不补假坐标', () => {
    expect(normalizeRestPoi({ name: '无坐标' })).toBeNull()
    expect(normalizeRestPoi(null)).toBeNull()
    expect(normalizePoiList([{ name: 'a' }, { name: 'b', location: '112.9,28.1' }], 'rest')).toHaveLength(1)
  })

  it('uid 缺失时留空串，不伪造', () => {
    const parsed = normalizeRestPoi({ name: 'a', location: '112.9,28.1' })
    expect(parsed?.uid).toBe('')
  })
})

describe('POI 归一化：按 uid 合并两条通道', () => {
  it('同 uid 内容一致时只保留一条', () => {
    const rest = [fact()]
    const search = [fact({ source: 'placesearch' })]
    const { facts, conflicts } = mergePoiFacts(rest, search)
    expect(facts).toHaveLength(1)
    expect(facts[0].source).toBe('rest')
    expect(conflicts).toHaveLength(0)
  })

  it('同 uid 冲突时保留 REST 并逐字段记冲突，不静默覆盖', () => {
    const rest = [fact()]
    const search = [fact({ source: 'placesearch', name: '星巴克臻选', lngLat: [112.99, 28.2] })]
    const { facts, conflicts } = mergePoiFacts(rest, search)
    expect(facts).toHaveLength(1)
    expect(facts[0].name).toBe('星巴克')
    expect(conflicts.map((item) => item.field)).toEqual(['name', 'lngLat'])
  })

  it('uid 为空时不合并（宁可重复也不误并）', () => {
    const rest = [fact({ uid: '' })]
    const search = [fact({ uid: '', source: 'placesearch' })]
    expect(mergePoiFacts(rest, search).facts).toHaveLength(2)
  })

  it('PlaceSearch 独有的 uid 追加进列表', () => {
    const { facts } = mergePoiFacts([fact()], [fact({ uid: 'B002', source: 'placesearch', name: '瑞幸' })])
    expect(facts.map((item) => item.uid)).toEqual(['B001', 'B002'])
  })
})

describe('POI 归一化：证据摘要', () => {
  it('有 uid 时写入溯源字段，无 uid 时不写空字段', () => {
    expect(toEvidencePoi(fact())).toMatchObject({ uid: 'B001', sources: ['rest'] })
    expect(toEvidencePoi(fact({ uid: '' }))).not.toHaveProperty('uid')
  })
})
