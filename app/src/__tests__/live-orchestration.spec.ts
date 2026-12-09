import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { collectLive } from '@/services/collect'
import { evaluateSite } from '@/domain/site/evaluate-site'
import { saveAmapKeys } from '@/services/keys'
import type { CandidateSite } from '@/domain/site/types'

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

/** Open-Meteo Forecast 原始形状：31℃ 无风险 → low。 */
const OPEN_METEO_FORECAST = {
  latitude: 28.19,
  longitude: 112.99,
  utc_offset_seconds: 480,
  current: { temperature_2m: 31, apparent_temperature: 33, weather_code: 0, time: '2026-12-05T12:00' },
  daily: { time: ['2026-12-05'], temperature_2m_max: [31], temperature_2m_min: [20] },
}

/** Open-Meteo Flood 原始形状：峰值 12.5 m³/s，恒未分级。 */
const OPEN_METEO_FLOOD = {
  latitude: 28.19,
  longitude: 112.99,
  daily: {
    time: ['2026-12-05', '2026-12-06'],
    river_discharge: [8, 12.5],
    river_discharge_median: [7, 10],
  },
}

/**
 * 无后端口径：浏览器直调 restapi.amap.com 与 open-meteo.com。
 * 参数在 URL query（GET），响应是上游原始形状，归一化在前端完成。
 */
function installFetch(mode: 'realtime' | 'fail' = 'realtime', floodMode: 'ok' | 'fail' = 'ok') {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input))
    const params = url.searchParams
    if (url.hostname === 'api.open-meteo.com') {
      return json(OPEN_METEO_FORECAST)
    }
    if (url.hostname === 'flood-api.open-meteo.com') {
      if (floodMode === 'fail') return json({ error: 'upstream' }, 502)
      return json(OPEN_METEO_FLOOD)
    }
    if (url.hostname !== 'restapi.amap.com') {
      return json({ status: '0', info: 'not_found', infocode: '404' }, 404)
    }
    if (mode === 'fail' && url.pathname === '/v3/geocode/geo') {
      return json({ status: '0', info: 'amap_unreachable', infocode: '502' }, 502)
    }
    if (url.pathname === '/v3/geocode/geo') {
      const address = params.get('address') ?? ''
      const location = address.includes('芙蓉广场') ? '112.984666,28.194886' : '112.987363,28.194129'
      return json({
        status: '1',
        info: 'OK',
        infocode: '10000',
        geocodes: [{ formatted_address: address, location, district: '芙蓉区' }],
      })
    }
    if (url.pathname === '/v3/place/around') {
      const keywords = params.get('keywords') ?? ''
      const count = keywords === '地铁站' ? 1 : keywords === '商场' ? 3 : keywords === '医院' ? 1 : 6
      return json({
        status: '1',
        info: 'OK',
        infocode: '10000',
        pois: Array.from({ length: count }, (_, index) => ({
          name: `${keywords}${index}`,
          location: '112.987363,28.194129',
        })),
      })
    }
    if (url.pathname === '/v3/direction/walking') {
      return json({
        status: '1',
        info: 'OK',
        infocode: '10000',
        route: { paths: [{ distance: '420', duration: '360' }] },
      })
    }
    if (url.pathname === '/v3/direction/driving') {
      return json({
        status: '1',
        info: 'OK',
        infocode: '10000',
        route: {
          paths: [
            {
              distance: '1819',
              duration: '720',
              steps: [{ polyline: '112.987363,28.194129;112.990000,28.195000;112.995000,28.200000' }],
            },
          ],
        },
      })
    }
    if (url.pathname === '/v3/distance') {
      return json({
        status: '1',
        info: 'OK',
        infocode: '10000',
        results: [{ origin_id: '1', dest_id: '1', distance: '410', duration: '0' }],
      })
    }
    if (url.pathname === '/v3/geocode/regeo') {
      return json({
        status: '1',
        info: 'OK',
        infocode: '10000',
        regeocode: {
          formatted_address: '湖南省长沙市芙蓉区五一大道',
          aois: [{ id: 'B0FFFJ7X1S', name: '芙蓉广场', adcode: '430102', area: '40000', type: '购物中心;商场' }],
        },
      })
    }
    if (url.pathname === '/v3/weather/weatherInfo') {
      return json({
        status: '1',
        info: 'OK',
        infocode: '10000',
        lives: [{ province: '湖南', city: '长沙市', weather: '晴', temperature: '26', reporttime: '2026-12-05 14:00:00' }],
      })
    }
    if (url.pathname === '/v3/config/district') {
      return json({
        status: '1',
        info: 'OK',
        infocode: '10000',
        districts: [
          {
            adcode: '430102',
            name: '芙蓉区',
            center: '112.988,28.193',
            level: 'district',
            polyline: '112.97,28.18;112.99,28.18;112.99,28.21;112.97,28.21;112.97,28.18',
          },
        ],
      })
    }
    return json({ status: '0', info: 'not_found', infocode: '404' }, 404)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const base: CandidateSite = {
  id: 'live-a',
  name: '五一广场 A 铺',
  address: '长沙市芙蓉区五一广场',
  lngLat: [112.987363, 28.194129],
  rent: 38_000,
  area: 45,
  leaseYears: 3,
  mallName: '',
  floor: '',
  entrance: '',
  steps: [],
}

beforeEach(() => {
  localStorage.clear()
  saveAmapKeys({ jsapiKey: 'test-jsapi', securityJsCode: 'test-sec', webServiceKey: 'test-rest' })
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('collectLive', () => {
  it('六步成功时生成全实时证据并可判 go', async () => {
    const fetchMock = installFetch('realtime')
    const result = await collectLive(base, 'street_new', 'coffee', {
      now: new Date('2026-12-05T00:00:00.000Z'),
    })
    expect(fetchMock).toHaveBeenCalled()
    /* 街边店 14 次 = 地理编码、枢纽 around、枢纽地理编码、行政区边界、逆地理 AOI、商场密度、
       同类 around、步行、直线距离、医院 around、驾车、高温、天气、洪涝。 */
    expect(result.calls).toBe(14)
    expect(result.budgetExceeded).toBe(false)
    expect(result.steps.find((step) => step.id === 'anchor')?.status).toBe('pass')
    expect(result.steps.find((step) => step.id === 'access')?.status).toBe('pass')
    /* 行政区真实边界：商圈步骤首条证据带 Polygon 几何，地图画真实边界而非代理圆。 */
    const trade = result.steps.find((step) => step.id === 'trade_area')
    expect(trade?.evidence[0].tool).toBe('maps_district_search')
    expect(trade?.evidence[0].geometry?.type).toBe('Polygon')
    expect(trade?.evidence[0].label).toContain('芙蓉区')
    /* 应急驾车：可达步骤附加 maps_direction_driving 证据，带 LineString 几何，不改步行结论。 */
    const access = result.steps.find((step) => step.id === 'access')
    const driving = access?.evidence.find((item) => item.tool === 'maps_direction_driving')
    expect(driving).toBeDefined()
    expect(driving?.geometry?.type).toBe('LineString')
    expect(driving?.label).toContain('应急驾车')
    /* 直线距离：附加证据走 proxy 通道，步行结论由 maps_direction_walking 决定。 */
    const straight = access?.evidence.find((item) => item.tool === 'maps_distance')
    expect(straight).toBeDefined()
    expect(straight?.proxy).toBe(true)
    expect(straight?.label).toContain('直线 410 m')
    expect(straight?.label).toContain('绕行系数 1.02')
    /* 逆地理 AOI：商圈步骤多一条面名证据，不改行政区边界的首条位置。 */
    const aoi = trade?.evidence.find((item) => item.tool === 'maps_regeocode')
    expect(aoi).toBeDefined()
    expect(aoi?.label).toContain('芙蓉广场')
    expect(trade?.evidence[0].tool).toBe('maps_district_search')
    const climate = result.steps.find((step) => step.id === 'climate')
    expect(climate?.status).toBe('pass')
    expect(climate?.summary).toContain('洪涝预报峰值')
    expect(climate?.summary).toContain('未分级')
    /* 气候证据序列：高温（Open-Meteo）→ 高德天气实况（交叉验证）→ 洪涝（未分级）。 */
    expect(climate?.evidence.map((item) => item.tool)).toEqual(['climate/heat', 'maps_weather', 'climate/flood'])
    expect(climate?.evidence[1].label).toContain('高德天气实况')
    expect(climate?.evidence[2].label).toContain('未分级')
    const evidenceModes = result.steps.flatMap((step) => step.evidence.map((ev) => ev.dataMode))
    /* REST 直调没有服务端缓存层：成功一律 realtime，不存在 cached 态。 */
    expect(evidenceModes.every((mode) => mode === 'realtime')).toBe(true)
    const evaluation = evaluateSite({ ...base, steps: result.steps })
    expect(evaluation.verdict).toBe('go')
    expect(evaluation.confidence).toBe('high')
  })

  it('直调成功恒 realtime：所有高德证据不带 cached/frozen-sample', async () => {
    installFetch('realtime')
    const result = await collectLive(base, 'street_new', 'coffee')
    const amapEvidence = result.steps
      .filter((step) => step.id !== 'climate')
      .flatMap((step) => step.evidence)
    expect(amapEvidence.length).toBeGreaterThan(0)
    expect(amapEvidence.every((ev) => ev.dataMode === 'realtime')).toBe(true)
  })

  it('锚点失败时转补证，不伪造坐标', async () => {
    installFetch('fail')
    const result = await collectLive(base, 'street_new', 'coffee')
    const anchor = result.steps.find((step) => step.id === 'anchor')
    expect(anchor?.status).toBe('unknown')
    expect(anchor?.evidence).toEqual([])
    expect(result.notes.join(' ')).toContain('502')
    const evaluation = evaluateSite({ ...base, steps: result.steps })
    expect(evaluation.verdict).toBe('supplement')
  })

  it('洪涝上游失败时只记备注，不改变高温评级', async () => {
    installFetch('realtime', 'fail')
    const result = await collectLive(base, 'street_new', 'coffee')
    const climate = result.steps.find((step) => step.id === 'climate')
    expect(climate?.status).toBe('pass')
    expect(climate?.evidence.map((item) => item.tool)).toEqual(['climate/heat', 'maps_weather'])
    expect(result.notes.join(' ')).toContain('洪涝')
    expect(result.notes.join(' ')).toContain('502')
  })

  it('行政区边界失败时降级代理圆，只记缺口不阻塞判定', async () => {
    /* 先装好常规 mock，再用外层包装拦截 /v3/config/district 返回 502，其余端点透传。 */
    const inner = installFetch('realtime')
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input))
      if (url.pathname === '/v3/config/district') {
        return json({ status: '0', info: 'district_unreachable', infocode: '502' }, 502)
      }
      return inner(input)
    })
    vi.stubGlobal('fetch', fetchMock)
    const result = await collectLive(base, 'street_new', 'coffee')
    const trade = result.steps.find((step) => step.id === 'trade_area')
    /* 边界失败：商圈步骤仍按商场密度判定，证据只剩密度代理（proxy=true），缺口进 notes。 */
    expect(trade?.status).toBe('pass')
    expect(trade?.evidence.every((item) => item.tool !== 'maps_district_search')).toBe(true)
    expect(result.notes.join(' ')).toContain('行政区边界')
  })

  it('预算用尽时停止并标记，不继续发请求', async () => {
    installFetch('realtime')
    const result = await collectLive(base, 'street_new', 'coffee', { budgetPerSite: 2 })
    expect(result.calls).toBe(2)
    expect(result.budgetExceeded).toBe(true)
    expect(result.notes.join(' ')).toContain('预算')
  })

  it('未配置 Web 服务 Key 时采集转补证，不发高德请求', async () => {
    localStorage.clear()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const result = await collectLive(base, 'street_new', 'coffee')
    const amapCalls = fetchMock.mock.calls.filter(([input]) => String(input).includes('restapi.amap.com'))
    expect(amapCalls).toHaveLength(0)
    const anchor = result.steps.find((step) => step.id === 'anchor')
    expect(anchor?.status).toBe('unknown')
    const evaluation = evaluateSite({ ...base, steps: result.steps })
    expect(evaluation.verdict).toBe('supplement')
  })

  it('城市取自任务参数，不再把长沙写死进采集链', async () => {
    const fetchMock = installFetch('realtime')
    await collectLive(base, 'street_new', 'coffee', { city: '武汉' })
    const urls = fetchMock.mock.calls.map(([input]) => String(input))
    const geocode = urls.find((url) => url.includes('/v3/geocode/geo'))
    expect(geocode).toBeDefined()
    expect(new URL(String(geocode)).searchParams.get('city')).toBe('武汉')
  })

  it('竞争分页取满仍未穷尽时标 truncated，不写成精确家数', async () => {
    const inner = installFetch('realtime')
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input))
      if (url.pathname === '/v3/place/around' && url.searchParams.get('keywords') === '咖啡') {
        const pageNum = Number(url.searchParams.get('page_num') ?? 1)
        return json({
          status: '1',
          info: 'OK',
          infocode: '10000',
          pois: Array.from({ length: 25 }, (_, index) => ({
            id: `coffee-p${pageNum}-${index}`,
            name: `咖啡 p${pageNum}-${index}`,
            location: '112.987363,28.194129',
          })),
        })
      }
      return inner(input)
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await collectLive(base, 'street_new', 'coffee')
    const competition = result.steps.find((step) => step.id === 'competition')
    expect(competition?.truncated).toBe(true)
    expect(competition?.status).toBe('fail')
    expect(competition?.summary).toContain('≥125')
    expect(competition?.evidence[0].label).toContain('≥125')
    expect(result.notes.join(' ')).toContain('未穷尽')
    /* 计数只是下界：置信度按 medium，不给「精确达标」的错觉。 */
    const evaluation = evaluateSite({ ...base, steps: result.steps })
    expect(evaluation.confidence).toBe('medium')
  })
})
