import { afterEach, describe, expect, it, vi } from 'vitest'
import { ClimateError, fetchFlood } from '@/services/climate'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Open-Meteo Flood API 原始形状：daily 数组，取有效行中流量最大者为峰值。 */
function openMeteoFlood(rows: Array<{ date: string; discharge: number | null; median?: number | null }>) {
  return {
    latitude: 28.19,
    longitude: 112.99,
    daily: {
      time: rows.map((row) => row.date),
      river_discharge: rows.map((row) => row.discharge),
      river_discharge_median: rows.map((row) => row.median ?? null),
    },
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('fetchFlood（Open-Meteo 直连）', () => {
  it('解析未评级的洪涝峰值，保留未分级语义', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json(
          openMeteoFlood([
            { date: '2026-12-05', discharge: 8, median: 7 },
            { date: '2026-12-06', discharge: 12.5, median: 10 },
            { date: '2026-12-07', discharge: 9, median: 8 },
          ]),
        ),
      ),
    )
    const result = await fetchFlood(28.194129, 112.987363)
    expect(result.assessmentStatus).toBe('insufficient')
    expect(result.riskLevel).toBeNull()
    expect(result.value).toBe(12.5)
    expect(result.date).toBe('2026-12-06')
    expect(result.median).toBe(10)
    expect(result.unit).toBe('m³/s')
    expect(result.dataMode).toBe('realtime')
  })

  it('空值行被跳过，不参与峰值选取', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json(
          openMeteoFlood([
            { date: '2026-12-05', discharge: null },
            { date: '2026-12-06', discharge: 12.5, median: 10 },
          ]),
        ),
      ),
    )
    const result = await fetchFlood(28.194129, 112.987363)
    expect(result.value).toBe(12.5)
    expect(result.date).toBe('2026-12-06')
  })

  it('上游 HTTP 失败时抛 ClimateError，不伪造 0', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'upstream' }, 502)))
    await expect(fetchFlood(28.194129, 112.987363)).rejects.toBeInstanceOf(ClimateError)
  })

  it('经纬度越界时直接拒绝，不发起请求', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchFlood(91, 112.987363)).rejects.toBeInstanceOf(ClimateError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('响应缺少有效峰值时抛 ClimateError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(openMeteoFlood([{ date: '2026-12-05', discharge: null }]))),
    )
    await expect(fetchFlood(28.194129, 112.987363)).rejects.toBeInstanceOf(ClimateError)
  })
})
