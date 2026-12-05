import { afterEach, describe, expect, it, vi } from 'vitest'
import { AmapError, callAmapTool } from '@/services/amap'
import { ApiError } from '@/services/http'

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('callAmapTool', () => {
  it('成功响应解析四态与数据', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          ok: true,
          tool: 'maps_around_search',
          data_mode: 'realtime',
          fetched_at: '2026-12-05T00:00:00.000Z',
          data: { pois: [{ name: 'A' }] },
        }),
      ),
    )
    const result = await callAmapTool<{ pois: unknown[] }>('maps_around_search', { keywords: '咖啡' })
    expect(result.dataMode).toBe('realtime')
    expect(result.data.pois).toHaveLength(1)
    expect(result.fetchedAt).toBe('2026-12-05T00:00:00.000Z')
  })

  it('ok:false 抛 AmapError 并保留原因', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ ok: false, error: 'amap_rate_limited', data_mode: 'unreachable' })),
    )
    await expect(callAmapTool('maps_geo', { address: 'x' })).rejects.toMatchObject({
      name: 'AmapError',
      reason: 'amap_rate_limited',
    })
  })

  it('unreachable 模式即使 ok:true 也拒绝', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ ok: true, data_mode: 'unreachable', data: { pois: [] } })),
    )
    await expect(callAmapTool('maps_around_search', {})).rejects.toBeInstanceOf(AmapError)
  })

  it('坏 JSON 抛 ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 200 })))
    await expect(callAmapTool('maps_geo', {})).rejects.toBeInstanceOf(ApiError)
  })
})
