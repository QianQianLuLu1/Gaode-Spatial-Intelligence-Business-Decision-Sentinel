import { beforeEach, describe, expect, it, vi } from 'vitest'

const pluginMock = vi.fn()

vi.mock('@/map/config', () => ({
  readMapConfig: () => ({
    enabled: true,
    version: '2.0',
    key: 'test-jsapi',
    securityJsCode: 'test-code',
    serviceHost: null,
    styleProxy: null,
    offline: false,
  }),
}))

vi.mock('@/map/loader', () => {
  class MapDisabledError extends Error {}
  return {
    MapDisabledError,
    loadAmap: vi.fn(async () => ({
      plugin: (_names: string[], cb: () => void) => {
        pluginMock(_names)
        cb()
      },
      PlaceSearch: class {
        options: Record<string, unknown>
        constructor(options: Record<string, unknown>) {
          this.options = options
        }
        search(_keyword: string, cb: (status: string, result: unknown) => void): void {
          cb(lastStatus, lastResult)
        }
      },
    })),
  }
})

let lastStatus = 'complete'
let lastResult: unknown = {
  poiList: {
    count: 37,
    pois: [
      { id: 'B001', name: '星巴克', type: '餐饮服务;咖啡厅', location: { lng: 112.98, lat: 28.19 } },
      { id: 'B002', name: '瑞幸', type: '餐饮服务;咖啡厅', location: '112.99,28.2', address: '五一大道' },
      { name: '无坐标', type: '餐饮服务' },
    ],
  },
}

beforeEach(() => {
  pluginMock.mockClear()
  lastStatus = 'complete'
})

describe('PlaceSearch 检索封装', () => {
  it('成功时按 uid 归一化，并把命中总数与分页原样回报', async () => {
    const { searchPoi } = await import('@/map/place-search')
    const outcome = await searchPoi({ keyword: '星巴克', pageIndex: 1, pageSize: 20 })
    expect(outcome.count).toBe(37)
    expect(outcome.facts.map((fact) => fact.uid)).toEqual(['B001', 'B002'])
    expect(outcome.facts[0].lngLat).toEqual([112.98, 28.19])
    expect(pluginMock).toHaveBeenCalledWith(['AMap.PlaceSearch'])
  })

  it('关键词为空或超长直接拒绝，不发请求', async () => {
    const { searchPoi, PoiSearchError } = await import('@/map/place-search')
    await expect(searchPoi({ keyword: '   ' })).rejects.toBeInstanceOf(PoiSearchError)
    await expect(searchPoi({ keyword: 'x'.repeat(41) })).rejects.toMatchObject({ reason: 'INVALID_ARG' })
    expect(pluginMock).not.toHaveBeenCalled()
  })

  it('分页参数被钳制到 1–100，非法值收敛而不是报错', async () => {
    const { searchPoi } = await import('@/map/place-search')
    const outcome = await searchPoi({ keyword: '咖啡', pageIndex: -3, pageSize: 999 })
    expect(outcome.pageIndex).toBe(1)
    expect(outcome.pageSize).toBe(100)
  })

  it('no_data 是真实空结果，不当作失败', async () => {
    lastStatus = 'no_data'
    lastResult = undefined
    const { searchPoi } = await import('@/map/place-search')
    const outcome = await searchPoi({ keyword: '不存在' })
    expect(outcome.facts).toEqual([])
    expect(outcome.count).toBe(0)
  })

  it('上游 error 抛 UPSTREAM，且 poi 槽落 unreachable', async () => {
    lastStatus = 'error'
    lastResult = undefined
    const { searchPoi, PoiSearchError } = await import('@/map/place-search')
    const { getSlot } = await import('@/map/capabilities')
    await expect(searchPoi({ keyword: '咖啡' })).rejects.toBeInstanceOf(PoiSearchError)
    expect(getSlot('poi')).toMatchObject({ mode: 'unreachable', reason: 'UPSTREAM_UNREACHABLE' })
  })
})
