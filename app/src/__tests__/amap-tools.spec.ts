import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { callAmapTool, fetchAmapStatus } from '@/services/amap'
import { saveAmapKeys } from '@/services/keys'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(() => {
  localStorage.clear()
  saveAmapKeys({ jsapiKey: 'test-jsapi', securityJsCode: 'test-sec', webServiceKey: 'test-rest' })
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

function lastUrl(fetchMock: ReturnType<typeof vi.fn>): URL {
  const call = fetchMock.mock.calls[0] as unknown as [RequestInfo | URL] | undefined
  return new URL(String(call?.[0]))
}

describe('P1 扩面的六个 REST 端点', () => {
  it('inputtips：同城限制默认 true，tips 归一化', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ status: '1', tips: [{ id: 'B001', name: '五一广场', district: '芙蓉区' }] }))
    vi.stubGlobal('fetch', fetchMock)
    const result = await callAmapTool<{ tips: Array<{ name: string }> }>('maps_input_tips', { keywords: '五一', city: '长沙' })
    const url = lastUrl(fetchMock)
    expect(url.pathname).toBe('/v3/assistant/inputtips')
    expect(url.searchParams.get('keywords')).toBe('五一')
    expect(url.searchParams.get('city')).toBe('长沙')
    expect(url.searchParams.get('citylimit')).toBe('true')
    expect(result.data.tips[0].name).toBe('五一广场')
  })

  it('text：带分类码与前缀检索、extensions=all', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ status: '1', pois: [{ id: 'B002', name: 'Manner', location: '112.9,28.1' }] }))
    vi.stubGlobal('fetch', fetchMock)
    await callAmapTool('maps_text_search', {
      keywords: '咖啡',
      types: '050500',
      city: '长沙',
      page_num: 2,
      page_size: 25,
    })
    const url = lastUrl(fetchMock)
    expect(url.pathname).toBe('/v3/place/text')
    expect(url.searchParams.get('types')).toBe('050500')
    expect(url.searchParams.get('page_num')).toBe('2')
    expect(url.searchParams.get('page_size')).toBe('25')
    expect(url.searchParams.get('extensions')).toBe('all')
    expect(url.searchParams.get('citylimit')).toBe('true')
  })

  it('text：显式 citylimit=false 时透传 false（不做同城限制）', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ status: '1', pois: [] }))
    vi.stubGlobal('fetch', fetchMock)
    await callAmapTool('maps_text_search', { keywords: '咖啡', city: '长沙', citylimit: false })
    expect(lastUrl(fetchMock).searchParams.get('citylimit')).toBe('false')
  })

  it('detail：按 id 取全量扩展，pois 归一化', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ status: '1', pois: [{ id: 'B003', name: '瑞幸', biz_ext: { rating: '4.3' } }] }))
    vi.stubGlobal('fetch', fetchMock)
    const result = await callAmapTool<{ pois: unknown[] }>('maps_place_detail', { id: 'B003' })
    const url = lastUrl(fetchMock)
    expect(url.pathname).toBe('/v3/place/detail')
    expect(url.searchParams.get('id')).toBe('B003')
    expect(url.searchParams.get('extensions')).toBe('all')
    expect(result.data.pois).toHaveLength(1)
  })

  it('distance：批量起点 + 单终点，type 只接受 1/3，非法值回落 1', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ status: '1', results: [{ origin_id: '1', dest_id: '1', distance: '820', duration: '0' }] }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const result = await callAmapTool<{ durations: Array<{ distance: string }> }>('maps_distance', {
      origins: '112.98,28.19|112.99,28.20',
      destination: '112.97,28.18',
      type: '9',
    })
    const url = lastUrl(fetchMock)
    expect(url.pathname).toBe('/v3/distance')
    expect(url.searchParams.get('origins')).toContain('|')
    expect(url.searchParams.get('type')).toBe('1')
    expect(result.data.durations[0].distance).toBe('820')
  })

  it('regeo：location + extensions=all，regeocode 归一化为对象', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        status: '1',
        regeocode: { formatted_address: '长沙市芙蓉区五一大道', aois: [{ name: '五一广场', distance: '12' }] },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const result = await callAmapTool<{ regeocode: { formatted_address: string } | null }>('maps_regeocode', {
      location: '112.98,28.19',
    })
    const url = lastUrl(fetchMock)
    expect(url.pathname).toBe('/v3/geocode/regeo')
    expect(url.searchParams.get('extensions')).toBe('all')
    expect(result.data.regeocode?.formatted_address).toBe('长沙市芙蓉区五一大道')
  })

  it('polygon：多边形 + 分类码 + 分页，pois 归一化', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ status: '1', pois: [{ id: 'B004', name: '茶颜悦色', location: '112.9,28.1' }] }))
    vi.stubGlobal('fetch', fetchMock)
    const result = await callAmapTool<{ pois: unknown[] }>('maps_polygon_search', {
      polygon: '112.97,28.18|112.99,28.18|112.99,28.20|112.97,28.20',
      keywords: '茶饮',
      page_size: 25,
    })
    const url = lastUrl(fetchMock)
    expect(url.pathname).toBe('/v3/place/polygon')
    expect(url.searchParams.get('polygon')?.split('|')).toHaveLength(4)
    expect(result.data.pois).toHaveLength(1)
  })

  it('未登记工具名仍被拒绝，不会把任意路径透传', async () => {
    await expect(callAmapTool('maps_unknown', {})).rejects.toMatchObject({ name: 'AmapError' })
  })

  it('上游 status:0 仍抛 AmapError（新端点同一套失败语义）', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ status: '0', info: 'DAILY_QUERY_OVER_LIMIT', infocode: '10044' })))
    await expect(callAmapTool('maps_input_tips', { keywords: 'x' })).rejects.toMatchObject({
      reason: 'DAILY_QUERY_OVER_LIMIT（infocode 10044）',
    })
  })

  it('工具总数锁死为 12：再扩面必须显式改测试与台账', async () => {
    const status = await fetchAmapStatus()
    expect(status.tools).toBe(12)
  })
})
