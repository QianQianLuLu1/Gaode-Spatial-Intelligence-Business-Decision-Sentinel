import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AmapError, callAmapTool } from '@/services/amap'
import { ApiError } from '@/services/http'
import { saveAmapKeys } from '@/services/keys'

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

/** REST 直调需要 Web 服务 Key；每个用例前写入测试 Key，用例间隔离。 */
beforeEach(() => {
  localStorage.clear()
  saveAmapKeys({ jsapiKey: 'test-jsapi', securityJsCode: 'test-sec', webServiceKey: 'test-rest' })
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('callAmapTool（REST 直调）', () => {
  it('成功响应归一化为原 data 形状并标 realtime', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        status: '1',
        info: 'OK',
        infocode: '10000',
        pois: [{ name: 'A', location: '112.98,28.19' }],
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const result = await callAmapTool<{ pois: unknown[] }>('maps_around_search', { keywords: '咖啡' })
    expect(result.dataMode).toBe('realtime')
    expect(result.data.pois).toHaveLength(1)
    expect(typeof result.fetchedAt).toBe('string')
    /* REST 端点与 Key 拼接正确：直调 restapi.amap.com，Key 只出现在 query。 */
    const firstCall = fetchMock.mock.calls[0] as unknown as [RequestInfo | URL] | undefined
    const url = String(firstCall?.[0])
    expect(url).toContain('https://restapi.amap.com/v3/place/around')
    expect(url).toContain('keywords=')
    expect(url).toContain('key=test-rest')
  })

  it('maps_geo 把 geocodes 归一化为 results（保持 geoPoint 解析形状）', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          status: '1',
          geocodes: [{ formatted_address: '湖南省长沙市芙蓉区', location: '112.987363,28.194129', district: '芙蓉区' }],
        }),
      ),
    )
    const result = await callAmapTool<{ results: unknown[] }>('maps_geo', { address: '五一广场', city: '长沙' })
    const first = result.data.results[0] as { location: string; district: string }
    expect(first.location).toBe('112.987363,28.194129')
    expect(first.district).toBe('芙蓉区')
  })

  it('REST status:"0" 抛 AmapError 并保留 info/infocode', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ status: '0', info: 'INVALID_USER_KEY', infocode: '10001' })),
    )
    await expect(callAmapTool('maps_geo', { address: 'x' })).rejects.toMatchObject({
      name: 'AmapError',
      reason: 'INVALID_USER_KEY（infocode 10001）',
    })
  })

  it('未配置 Web 服务 Key 时直接拒绝，不发请求', async () => {
    localStorage.clear()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(callAmapTool('maps_geo', { address: 'x' })).rejects.toBeInstanceOf(AmapError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('未登记的工具名拒绝，不透传', async () => {
    await expect(callAmapTool('maps_unknown_tool', {})).rejects.toBeInstanceOf(AmapError)
  })

  it('坏 JSON 抛 ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 200 })))
    await expect(callAmapTool('maps_geo', {})).rejects.toBeInstanceOf(ApiError)
  })

  it('maps_direction_driving 拼 strategy=0 并归一化 route', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        status: '1',
        route: { paths: [{ distance: '1819', duration: '720', steps: [{ polyline: '112.98,28.19;112.99,28.20' }] }] },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const result = await callAmapTool<{ route: { paths: unknown[] } }>('maps_direction_driving', {
      origin: '112.98,28.19',
      destination: '112.99,28.20',
    })
    const url = String((fetchMock.mock.calls[0] as unknown as [RequestInfo | URL])[0])
    expect(url).toContain('https://restapi.amap.com/v3/direction/driving')
    expect(url).toContain('strategy=0')
    expect(url).toContain('origin=112.98%2C28.19')
    expect(result.data.route.paths).toHaveLength(1)
  })

  it('maps_weather 拼 extensions=base 并归一化 lives', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        status: '1',
        lives: [{ city: '长沙市', weather: '晴', temperature: '26' }],
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const result = await callAmapTool<{ lives: unknown[] }>('maps_weather', { city: '长沙' })
    const url = String((fetchMock.mock.calls[0] as unknown as [RequestInfo | URL])[0])
    expect(url).toContain('https://restapi.amap.com/v3/weather/weatherInfo')
    expect(url).toContain('extensions=base')
    expect(url).toContain('city=')
    expect(result.data.lives).toHaveLength(1)
  })

  it('maps_district_search 拼 subdistrict=0&extensions=all 并归一化 districts', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        status: '1',
        districts: [{ adcode: '430102', name: '芙蓉区', polyline: '112.97,28.18;112.99,28.18;112.99,28.21' }],
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const result = await callAmapTool<{ districts: unknown[] }>('maps_district_search', { keywords: '芙蓉区' })
    const url = String((fetchMock.mock.calls[0] as unknown as [RequestInfo | URL])[0])
    expect(url).toContain('https://restapi.amap.com/v3/config/district')
    expect(url).toContain('subdistrict=0')
    expect(url).toContain('extensions=all')
    expect(result.data.districts).toHaveLength(1)
  })
})
