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

describe('POI 事实扩展：分类码 / 标签 / 评分 / 人均 / 照片', () => {
  const restPoi = {
    id: 'B0FFG',
    name: 'Manner 咖啡',
    type: '餐饮服务;咖啡厅;咖啡厅',
    typecode: '050500',
    adcode: '430102',
    tag: '咖啡,连锁',
    tel: '0731-88888888',
    address: '芙蓉区五一大道 1 号',
    distance: '120',
    biz_ext: { rating: '4.6', cost: '28', open_time: '07:30-19:00' },
    photos: [{ title: '门头', url: 'https://a.example/1.jpg' }, { title: '内景', url: 'https://a.example/2.jpg' }],
    location: '112.9,28.1',
  }

  it('REST 全字段解析：数值字符串转数字，标签拆数组，照片留 3 张以内', () => {
    const parsed = normalizeRestPoi(restPoi)
    expect(parsed).toMatchObject({
      uid: 'B0FFG',
      typecode: '050500',
      adcode: '430102',
      tel: '0731-88888888',
      address: '芙蓉区五一大道 1 号',
      distanceM: 120,
      rating: 4.6,
      cost: 28,
      openTime: '07:30-19:00',
    })
    expect(parsed?.tag).toEqual(['咖啡', '连锁'])
    expect(parsed?.photos).toEqual(['https://a.example/1.jpg', 'https://a.example/2.jpg'])
  })

  it('biz_ext 脏值逐字段丢弃，不写 0 也不抛错', () => {
    const parsed = normalizeRestPoi({
      ...restPoi,
      biz_ext: { rating: 'N/A', cost: -1, open_time: '  ' },
    })
    expect(parsed?.rating).toBeUndefined()
    expect(parsed?.cost).toBeUndefined()
    expect(parsed?.openTime).toBeUndefined()
    expect(parsed?.typecode).toBe('050500')
  })

  it('biz_ext 非对象（null / 字符串）时当没有，不构造空壳', () => {
    expect(normalizeRestPoi({ ...restPoi, biz_ext: null })?.rating).toBeUndefined()
    expect(normalizeRestPoi({ ...restPoi, biz_ext: 'oops' })?.cost).toBeUndefined()
  })

  it('评分 0 是合法值，不被当成缺失', () => {
    expect(normalizeRestPoi({ ...restPoi, biz_ext: { rating: 0 } })?.rating).toBe(0)
  })

  it('PlaceSearch 形状共用同一套解析（tel 在顶层）', () => {
    const [parsed] = normalizePoiList([{ ...restPoi, biz_ext: { rating: 4.2 }, tel: '0731-1234' }], 'placesearch')
    expect(parsed.rating).toBe(4.2)
    expect(parsed.tel).toBe('0731-1234')
    expect(parsed.source).toBe('placesearch')
  })

  it('照片超过 3 张只留前 3 张，坏项跳过', () => {
    const photos: Array<Record<string, unknown>> = [1, 2, 3, 4].map((n) => ({ url: `https://a.example/${n}.jpg` }))
    photos.splice(1, 0, { title: '无 url' })
    const parsed = normalizeRestPoi({ ...restPoi, photos })
    expect(parsed?.photos).toHaveLength(3)
    expect(parsed?.photos?.[0]).toBe('https://a.example/1.jpg')
  })

  it('证据摘要透传下钻字段，未给值的键不出现', () => {
    const parsed = normalizeRestPoi(restPoi)
    const evidencePoi = toEvidencePoi(parsed as PoiFact)
    expect(evidencePoi).toMatchObject({ typecode: '050500', rating: 4.6, tag: ['咖啡', '连锁'] })
    expect(toEvidencePoi(fact())).not.toHaveProperty('typecode')
    expect(toEvidencePoi(fact())).not.toHaveProperty('rating')
  })
})
