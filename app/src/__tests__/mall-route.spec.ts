import { afterEach, describe, expect, it, vi } from 'vitest'
import { collectLive, classifyMallDistance } from '@/services/collect'
import { evaluateSite } from '@/domain/site/evaluate-site'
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

function installFetch(options: { mallOffset?: number; mallFail?: boolean; mallNoLocation?: boolean } = {}) {
  const mallOffset = options.mallOffset ?? 120
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const args = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
    if (url.includes('/api/climate/heat')) {
      return json({
        ok: true,
        risk_level: 'low',
        assessment_status: 'rated',
        as_of: '2026-12-05T00:00:00.000Z',
        evidence: { value: 31, unit: '℃' },
      })
    }
    if (url.includes('/api/climate/flood')) {
      return json({
        ok: true,
        risk_level: null,
        assessment_status: 'insufficient',
        as_of: '2026-12-05T00:00:00.000Z',
        evidence: { value: 12.5, unit: 'm³/s', date: '2026-12-06', median: 10 },
      })
    }
    if (url.includes('/api/amap/maps_geo')) {
      const address = String(args.address || '')
      if (options.mallFail && address.includes('长沙IFS')) {
        return json({ ok: false, error: 'amap_unreachable' }, 502)
      }
      const location = address.includes('地铁') ? [BASE_LNG + 0.003, BASE_LAT] : [BASE_LNG, BASE_LAT]
      return json({
        ok: true,
        data_mode: 'realtime',
        fetched_at: '2026-12-05T00:00:00.000Z',
        data: { results: [{ location: `${location[0]},${location[1]}`, district: '芙蓉区' }] },
      })
    }
    if (url.includes('/api/amap/maps_around_search')) {
      const keywords = String(args.keywords || '')
      if (keywords === '地铁站') {
        return json({
          ok: true,
          data_mode: 'realtime',
          data: { pois: [poi('地铁站0', [BASE_LNG + 0.003, BASE_LAT])] },
        })
      }
      if (keywords === '长沙IFS' || keywords === '商场') {
        if (options.mallFail) return json({ ok: false, error: 'amap_unreachable' }, 502)
        const mall = poi('长沙IFS', [BASE_LNG, latOffset(mallOffset)])
        return json({
          ok: true,
          data_mode: 'realtime',
          data: {
            pois: keywords === '商场'
              ? [options.mallNoLocation ? { name: '长沙IFS' } : mall, poi('其他商场', [BASE_LNG, latOffset(900)])]
              : [mall],
          },
        })
      }
      return json({
        ok: true,
        data_mode: 'realtime',
        data: { pois: Array.from({ length: 6 }, (_, index) => poi(`咖啡${index}`, [BASE_LNG, BASE_LAT])) },
      })
    }
    if (url.includes('/api/amap/maps_direction_walking')) {
      return json({
        ok: true,
        data_mode: 'realtime',
        data: { route: { paths: [{ distance: 420, duration: 360 }] } },
      })
    }
    return json({ ok: false, error: 'not_found' }, 404)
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

afterEach(() => vi.unstubAllGlobals())

describe('mall_inline 采集', () => {
  it('商场任务生成 8 步；父级与楼层齐全时可判 go', async () => {
    installFetch()
    const base = mallCandidate()
    const result = await collectLive(base, 'mall_inline', 'coffee', { now: NOW })

    expect(result.steps).toHaveLength(8)
    expect(result.calls).toBe(8)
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

    const mallCall = fetchMock.mock.calls.find(([input, init]) => {
      if (!String(input).includes('maps_around_search')) return false
      const args = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
      return args.keywords === '商场'
    })
    const args = mallCall?.[1]?.body ? (JSON.parse(String(mallCall[1].body)) as Record<string, unknown>) : {}
    expect(args.location).toBe(`${BASE_LNG},${BASE_LAT}`)

    const evaluation = evaluateSite({ ...base, steps: result.steps }, NOW)
    expect(evaluation.confidence).not.toBe('high')
  })

  it('商场 around 无坐标时补一次地理编码，9 次调用不超 10 次预算', async () => {
    installFetch({ mallOffset: 200, mallNoLocation: true })
    const base = mallCandidate({ mallName: '' })
    const result = await collectLive(base, 'mall_inline', 'coffee', { now: NOW })

    expect(result.calls).toBe(9)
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
