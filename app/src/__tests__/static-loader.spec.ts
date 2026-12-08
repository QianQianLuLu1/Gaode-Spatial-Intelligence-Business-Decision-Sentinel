import { beforeEach, describe, expect, it, vi } from 'vitest'

/* 纯前端通道（静态托管）加载闭环：脚本加载成功 ≠ 服务通道可用，必须过校验才写 realtime。 */
const loadMock = vi.fn()
const probeMock = vi.fn()

vi.mock('@amap/amap-jsapi-loader', () => ({
  default: { load: (...args: unknown[]) => loadMock(...args) },
}))

vi.mock('@/map/security-probe', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/map/security-probe')>()
  return { ...actual, probeJsapiSecurity: (...args: unknown[]) => probeMock(...args) }
})

const KEYS = 'sentinel.amap-keys.v1'

function storeKeys(payload: Record<string, string>): void {
  localStorage.setItem(KEYS, JSON.stringify(payload))
}

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  delete (window as { __GE_AMAP_JSAPI__?: unknown }).__GE_AMAP_JSAPI__
  loadMock.mockReset()
  probeMock.mockReset()
  loadMock.mockResolvedValue({ plugin: (_n: string[], cb: () => void) => cb() })
  probeMock.mockResolvedValue({ ok: true, info: 'OK', security: false })
})

describe('静态托管通道的 JSAPI 加载与安全密钥校验', () => {
  it('Key 与安全密钥齐备且校验通过：底图写 realtime，且安全密钥走 securityJsCode', async () => {
    storeKeys({ jsapiKey: 'k-jsapi', securityJsCode: 'code-1', webServiceKey: 'k-rest' })
    const { loadAmap } = await import('@/map/loader')
    const { readMapConfig } = await import('@/map/config')
    const config = readMapConfig()
    expect(config.channel).toBe('local')

    await loadAmap(config)

    expect(window._AMapSecurityConfig).toEqual({ securityJsCode: 'code-1' })
    expect(probeMock).toHaveBeenCalledTimes(1)
    const { getSlot } = await import('@/map/capabilities')
    expect(getSlot('basemap')).toMatchObject({ mode: 'realtime', reason: 'OK' })
  })

  it('校验返回 INVALID_USER_SCODE：整页退草图，三槽 unreachable 且不写 realtime', async () => {
    storeKeys({ jsapiKey: 'k-jsapi', securityJsCode: 'code-bad', webServiceKey: 'k-rest' })
    probeMock.mockResolvedValue({ ok: false, info: 'INVALID_USER_SCODE', security: true })
    const { loadAmap, MapSecurityError } = await import('@/map/loader')
    const { readMapConfig } = await import('@/map/config')
    const { getSlot } = await import('@/map/capabilities')

    await expect(loadAmap(readMapConfig())).rejects.toBeInstanceOf(MapSecurityError)

    for (const slot of ['basemap', 'poi', 'loca'] as const) {
      expect(getSlot(slot)).toMatchObject({ mode: 'unreachable', reason: 'SECURITY_FAILED' })
    }
  })

  it('只有 Web 端 Key、缺安全密钥：不发车（不调用 loader），直接降级且原因可读', async () => {
    storeKeys({ jsapiKey: 'k-jsapi', securityJsCode: '', webServiceKey: '' })
    const { loadAmap, MapSecurityError } = await import('@/map/loader')
    const { readMapConfig } = await import('@/map/config')
    const { getSlot } = await import('@/map/capabilities')

    await expect(loadAmap(readMapConfig())).rejects.toBeInstanceOf(MapSecurityError)
    expect(loadMock).not.toHaveBeenCalled()
    expect(getSlot('basemap')).toMatchObject({ mode: 'unreachable', reason: 'SECURITY_FAILED' })
  })

  it('校验因网络超时未证实：底图仍可用，但 POI 槽不预支绿灯', async () => {
    storeKeys({ jsapiKey: 'k-jsapi', securityJsCode: 'code-1', webServiceKey: '' })
    probeMock.mockResolvedValue({ ok: false, info: 'TIMEOUT', security: false })
    const { loadAmap } = await import('@/map/loader')
    const { readMapConfig } = await import('@/map/config')
    const { getSlot } = await import('@/map/capabilities')

    await loadAmap(readMapConfig())

    expect(getSlot('basemap')).toMatchObject({ mode: 'realtime', reason: 'OK' })
    expect(getSlot('poi')).toMatchObject({ mode: 'unreachable', reason: 'UPSTREAM_UNREACHABLE' })
  })

  it('服务端代理通道（serviceHost）：不做前端校验，直接沿用既有路径', async () => {
    window.__GE_AMAP_JSAPI__ = {
      enabled: true,
      version: '2.0',
      key: 'k-jsapi',
      serviceHost: 'http://127.0.0.1:8787/_AMapService',
      styleProxy: null,
      offline: false,
    }
    const { loadAmap } = await import('@/map/loader')
    const { readMapConfig } = await import('@/map/config')
    const config = readMapConfig()
    expect(config.channel).toBe('proxy')

    await loadAmap(config)

    expect(window._AMapSecurityConfig).toEqual({ serviceHost: 'http://127.0.0.1:8787/_AMapService' })
    expect(probeMock).not.toHaveBeenCalled()
    const { getSlot } = await import('@/map/capabilities')
    expect(getSlot('basemap').mode).toBe('realtime')
  })
})
