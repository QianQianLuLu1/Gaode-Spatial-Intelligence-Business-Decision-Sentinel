import { afterEach, describe, expect, it, vi } from 'vitest'
import { ClimateError, fetchFlood } from '@/services/climate'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => vi.unstubAllGlobals())

describe('fetchFlood', () => {
  it('解析未评级的洪涝峰值，保留未分级语义', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json({
          ok: true,
          risk_level: null,
          assessment_status: 'insufficient',
          as_of: '2026-12-05T00:00:00.000Z',
          evidence: { value: 12.5, unit: 'm³/s', date: '2026-12-06', median: 10, threshold: '无基线' },
        }),
      ),
    )
    const result = await fetchFlood(28.194129, 112.987363)
    expect(result.assessmentStatus).toBe('insufficient')
    expect(result.riskLevel).toBeNull()
    expect(result.value).toBe(12.5)
    expect(result.date).toBe('2026-12-06')
    expect(result.threshold).toBe('无基线')
  })

  it('ok=false 时抛 ClimateError，不伪造 0', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ ok: false, error: 'upstream_unreachable' })))
    await expect(fetchFlood(28.194129, 112.987363)).rejects.toBeInstanceOf(ClimateError)
  })

  it('经纬度越界时直接拒绝，不发起请求', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchFlood(91, 112.987363)).rejects.toBeInstanceOf(ClimateError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('响应缺少峰值时抛 ClimateError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ ok: true, assessment_status: 'insufficient', evidence: {} })),
    )
    await expect(fetchFlood(28.194129, 112.987363)).rejects.toBeInstanceOf(ClimateError)
  })
})
