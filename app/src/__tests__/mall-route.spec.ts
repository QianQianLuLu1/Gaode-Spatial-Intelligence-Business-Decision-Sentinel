import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { collectLive, classifyMallDistance } from '@/services/collect'
import { evaluateSite } from '@/domain/site/evaluate-site'
import { saveAmapKeys } from '@/services/keys'
import type { CandidateSite } from '@/domain/site/types'

const NOW = new Date('2026-12-05T00:00:00.000Z')
const BASE_LNG = 112.987363
const BASE_LAT = 28.194129

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function latOffset(meters: number): number {
  return BASE_LAT + meters / 111_195
}

function poi(name: string, location: [number, number]) {
  return { name, location: `${location[0]},${location[1]}` }
}

const OPEN_METEO_FORECAST = {
  latitude: BASE_LAT,
  longitude: BASE_LNG,
  utc_offset_seconds: 480,
  current: { temperature_2m: 31, apparent_temperature: 33, weather_code: 0, time: '2026-12-05T12:00' },
  daily: { time: ['2026-12-05'], temperature_2m_max: [31], temperature_2m_min: [20] },
}

const OPEN_METEO_FLOOD = {
  latitude: BASE_LAT,
  longitude: BASE_LNG,
  daily: {
    time: ['2026-12-05', '2026-12-06'],
    river_discharge: [8, 12.5],
    river_discharge_median: [7, 10],
  },
}

/** 无后端口径：直调 restapi.amap.com（GET + query），响应为上游原始形状。 */
function installFetch(options: { mallOffset?: number; mallFail?: boolean; mallNoLocation?: boolean } = {}) {
  const mallOffset = options.mallOffset ?? 120
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input))
    const params = url.searchParams
    if (url.hostname === 'api.open-meteo.com') {
      return json(OPEN_METEO_FORECAST)
    }
    if (url.hostname === 'flood-api.open-meteo.com') {
      return json(OPEN_METEO_FLOOD)
    }
    if (url.hostname !== 'restapi.amap.com') {
      return json({ status: '0', info: 'not_found', infocode: '404' }, 404)
    }
    if (url.pathname === '/v3/geocode/geo') {
      const address = params.get('address') ?? ''
      if (options.mallFail && address.includes('长沙IFS')) {
        return json({ status: '0', info: 'amap_unreachable', infocode: '502' }, 502)
      }
      const location = address.includes('地铁') ? [BASE_LNG + 0.003, BASE_LAT] : [BASE_LNG, BASE_LAT]
      return json({
        status: '1',
        info: 'OK',
        infocode: '10000',
        geocodes: [{ formatted_address: address, location: `${location[0]},${location[1]}`, district: '芙蓉区' }],
      })
    }
    if (url.pathname === '/v3/place/around') {
      const keywords = params.get('keywords') ?? ''
      if (keywords === '地铁站') {
        return json({
          status: '1',
          info: 'OK',
          infocode: '10000',
          pois: [poi('地铁站0', [BASE_LNG + 0.003, BASE_LAT])],
        })
      }
      if (keywords === '长沙IFS' || keywords === '商场') {
        if (options.mallFail) return json({ status: '0', info: 'amap_unreachable', infocode: '502' }, 502)
        const mall = poi('长沙IFS', [BASE_LNG, latOffset(mallOffset)])
        return json({
          status: '1',
          info: 'OK',
          infocode: '10000',
          pois:
            keywords === '商场'
              ? [options.mallNoLocation ? { name: '长沙IFS' } : mall, poi('其他商场', [BASE_LNG, latOffset(900)])]
              : [mall],
        })
      }
      return json({
        status: '1',
        info: 'OK',
        infocode: '10000',
        pois: Array.from({ length: 6 }, (_, index) => poi(`咖啡${index}`, [BASE_LNG, BASE_LAT])),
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
    return json({ status: '0', info: 'not_found', infocode: '404' }, 404)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function mallCandidate(overrides: Partial<CandidateSite> = {}): CandidateSite {
  return {
    id: 'mall-a',
    name: '商场 A 铺',
    address: '长沙市芙蓉区长沙IFS',
    lngLat: [BASE_LNG, BASE_LAT],
    rent: 38_000,
    area: 45,
    leaseYears: 3,
    mallName: '长沙IFS',
    floor: 'L3',
    entrance: '商场东门',
    steps: [],
    ...overrides,
  }
}

beforeEach(() => {
  localStorage.clear()
  saveAmapKeys({ jsapiKey: 'test-jsapi', securityJsCode: 'test-sec', webServiceKey: 'test-rest' })
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('mall_inline 采集', () => {
  it('商场任务生成 8 步；父级与楼层齐全时可判 go', async () => {
    installFetch()
    const base = mallCandidate()
    const result = await collectLive(base, 'mall_inline', 'coffee', { now: NOW })

    expect(result.steps).toHaveLength(8)
    /* 方案 B：商场店 12 次 = 地理编码、枢纽 around、枢纽地理编码、父级商场地理编码、
       同类 around、步行、直线距离、医院 around、驾车、高温、天气、洪涝
       （mall_inline 无商圈步骤，不查行政区边界）。 */
    expect(result.calls).toBe(12)
    expect(result.steps.some((step) => step.id === 'trade_area')).toBe(false)
    expect(result.steps.find((step) => step.id === 'mall_parent')?.status).toBe('pass')
    expect(result.steps.find((step) => step.id === 'floor_entrance')?.status).toBe('pass')
    expect(result.steps.find((step) => step.id === 'floor_entrance')?.evidence).toEqual([])

    const evaluation = evaluateSite({ ...base, steps: result.steps }, NOW)
    expect(evaluation.verdict).toBe('go')
    expect(evaluation.confidence).toBe('high')
    expect(evaluation.coverage).toBeCloseTo(5 / 6, 5)
  })

  it('未填父级商场时按最近商场代理，置信度不升为 high', async () => {
    const fetchMock = installFetch({ mallOffset: 200 })
    const base = mallCandidate({ mallName: '' })
    const result = await collectLive(base, 'mall_inline', 'coffee', { now: NOW })

    const mall = result.steps.find((step) => step.id === 'mall_parent')
    expect(mall?.status).toBe('warn')
    expect(mall?.evidence[0].proxy).toBe(true)
    expect(mall?.summary).toContain('代理')

    /* 直调口径：参数在 URL query，不再有 POST body。 */
    const mallCall = fetchMock.mock.calls.find(([input]) => {
      const url = new URL(String(input))
      return url.hostname === 'restapi.amap.com' && url.pathname === '/v3/place/around' && url.searchParams.get('keywords') === '商场'
    })
    expect(mallCall).toBeTruthy()
    expect(new URL(String(mallCall?.[0])).searchParams.get('location')).toBe(`${BASE_LNG},${BASE_LAT}`)

    const evaluation = evaluateSite({ ...base, steps: result.steps }, NOW)
    expect(evaluation.confidence).not.toBe('high')
  })

  it('商场 around 无坐标时补一次地理编码，13 次调用不超 18 次预算', async () => {
    installFetch({ mallOffset: 200, mallNoLocation: true })
    const base = mallCandidate({ mallName: '' })
    const result = await collectLive(base, 'mall_inline', 'coffee', { now: NOW })

    expect(result.calls).toBe(13)
    expect(result.budgetExceeded).toBe(false)
    expect(result.steps.find((step) => step.id === 'mall_parent')?.status).toBe('warn')
  })

  it('父级距离边界：300 通过、301 有条件、1000 有条件、1001 不通过', () => {
    expect(classifyMallDistance(300)).toBe('pass')
    expect(classifyMallDistance(301)).toBe('warn')
    expect(classifyMallDistance(1000)).toBe('warn')
    expect(classifyMallDistance(1001)).toBe('fail')
    expect(classifyMallDistance(Number.NaN)).toBe('unknown')
  })

  it('楼层/入口只填一项时转 unknown 并判补证', async () => {
    installFetch()
    const base = mallCandidate({ floor: '', entrance: '商场东门' })
    const result = await collectLive(base, 'mall_inline', 'coffee', { now: NOW })

    const floor = result.steps.find((step) => step.id === 'floor_entrance')
    expect(floor?.status).toBe('unknown')
    expect(floor?.summary).toContain('成对')

    const evaluation = evaluateSite({ ...base, steps: result.steps }, NOW)
    expect(evaluation.verdict).toBe('supplement')
    expect(evaluation.missing).toContain('floor_entrance')
  })

  it('父级检索 502 时转 unknown，不伪造证据', async () => {
    installFetch({ mallFail: true })
    const base = mallCandidate()
    const result = await collectLive(base, 'mall_inline', 'coffee', { now: NOW })

    const mall = result.steps.find((step) => step.id === 'mall_parent')
    expect(mall?.status).toBe('unknown')
    expect(mall?.evidence).toEqual([])
    expect(result.notes.join(' ')).toContain('502')
  })
})
