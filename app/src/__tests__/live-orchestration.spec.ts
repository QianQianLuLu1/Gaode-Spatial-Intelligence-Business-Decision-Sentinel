import { afterEach, describe, expect, it, vi } from 'vitest'
import { collectLive } from '@/services/collect'
import { evaluateSite } from '@/domain/site/evaluate-site'
import type { CandidateSite } from '@/domain/site/types'

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

function installFetch(mode: 'realtime' | 'cached' | 'fail' = 'realtime') {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const args = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
    if (url.includes('/api/climate/heat')) {
      return json(
        {
          ok: true,
          risk_level: 'low',
          assessment_status: 'rated',
          as_of: '2026-12-05T00:00:00.000Z',
          evidence: { value: 31, unit: '℃' },
        },
        200,
        { 'x-ge-data-mode': 'live' },
      )
    }
    if (mode === 'fail' && url.includes('/api/amap/maps_geo')) {
      return json({ ok: false, error: 'amap_unreachable', data_mode: 'unreachable' }, 502)
    }
    if (url.includes('/api/amap/maps_geo')) {
      const address = String(args.address || '')
      const location = address.includes('芙蓉广场') ? '112.984666,28.194886' : '112.987363,28.194129'
      return json({
        ok: true,
        data_mode: mode,
        fetched_at: '2026-12-05T00:00:00.000Z',
        data: { results: [{ location, district: '芙蓉区' }] },
      })
    }
    if (url.includes('/api/amap/maps_around_search')) {
      const keywords = String(args.keywords || '')
      const count = keywords === '地铁站' ? 1 : keywords === '商场' ? 3 : 6
      return json({
        ok: true,
        data_mode: mode,
        fetched_at: '2026-12-05T00:00:00.000Z',
        data: { pois: Array.from({ length: count }, (_, index) => ({ name: `${keywords}${index}` })) },
      })
    }
    if (url.includes('/api/amap/maps_direction_walking')) {
      return json({
        ok: true,
        data_mode: mode,
        fetched_at: '2026-12-05T00:00:00.000Z',
        data: { route: { paths: [{ distance: 420, duration: 360 }] } },
      })
    }
    return json({ ok: false, error: 'not_found', data_mode: 'unreachable' }, 404)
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

afterEach(() => vi.unstubAllGlobals())

describe('collectLive', () => {
  it('六步成功时生成全实时证据并可判 go', async () => {
    const fetchMock = installFetch('realtime')
    const result = await collectLive(base, 'street_new', 'coffee', {
      now: new Date('2026-12-05T00:00:00.000Z'),
    })
    expect(fetchMock).toHaveBeenCalled()
    expect(result.calls).toBe(7)
    expect(result.budgetExceeded).toBe(false)
    expect(result.steps.find((step) => step.id === 'anchor')?.status).toBe('pass')
    expect(result.steps.find((step) => step.id === 'access')?.status).toBe('pass')
    expect(result.steps.find((step) => step.id === 'climate')?.status).toBe('pass')
    const evidenceModes = result.steps.flatMap((step) => step.evidence.map((ev) => ev.dataMode))
    expect(evidenceModes.every((mode) => mode === 'realtime')).toBe(true)
    const evaluation = evaluateSite({ ...base, steps: result.steps })
    expect(evaluation.verdict).toBe('go')
    expect(evaluation.confidence).toBe('high')
  })

  it('缓存模式原样写入 cached', async () => {
    installFetch('cached')
    const result = await collectLive(base, 'street_new', 'coffee')
    const amapEvidence = result.steps
      .filter((step) => step.id !== 'climate')
      .flatMap((step) => step.evidence)
    expect(amapEvidence.every((ev) => ev.dataMode === 'cached')).toBe(true)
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

  it('预算用尽时停止并标记，不继续发请求', async () => {
    installFetch('realtime')
    const result = await collectLive(base, 'street_new', 'coffee', { budgetPerSite: 2 })
    expect(result.calls).toBe(2)
    expect(result.budgetExceeded).toBe(true)
    expect(result.notes.join(' ')).toContain('预算')
  })
})
