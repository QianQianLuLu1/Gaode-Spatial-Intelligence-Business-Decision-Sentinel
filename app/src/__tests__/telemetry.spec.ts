import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearEvents,
  configureSink,
  currentRuntime,
  flush,
  getSinkConfig,
  layerContextCounts,
  readEvents,
  record,
  recordLayerContext,
  sinkBlocked,
  stopTelemetry,
  telemetryErrorHandler,
  timeSearch,
} from '@/telemetry'
import { resetCameraTracking, recordView } from '@/map/view-evidence'
import type { ViewEvidence } from '@/map/view-evidence'

beforeEach(() => {
  stopTelemetry()
  resetCameraTracking()
  configureSink({ endpoint: '', enabled: false })
  clearEvents()
})

afterEach(() => {
  stopTelemetry()
  configureSink({ endpoint: '', enabled: false })
  vi.unstubAllGlobals()
})

describe('正常场景', () => {
  it('N1 record 写入后可读回，事件名与载荷保真', () => {
    record('sentinel.data.mode', { slot: 'poi', mode: 'realtime', reason: 'OK' })
    const events = readEvents()
    expect(events).toHaveLength(1)
    expect(events[0].name).toBe('sentinel.data.mode')
    expect(events[0].detail).toEqual({ slot: 'poi', mode: 'realtime', reason: 'OK' })
    expect(typeof events[0].at).toBe('string')
  })

  it('N2 sink 默认关闭且无 endpoint', () => {
    expect(getSinkConfig()).toEqual({ endpoint: '', enabled: false })
    expect(sinkBlocked()).toBe(true)
  })

  it('N3 凭证形态字段被整字段丢弃（X-05）', () => {
    record('sentinel.probe', {
      key: 'should-not-appear',
      securityJsCode: 'should-not-appear',
      jsapiKey: 'should-not-appear',
      webServiceKey: 'should-not-appear',
      token: 'should-not-appear',
      /* keyword 不属凭证形态，必须保留，避免误伤正常字段 */
      keyword: '咖啡',
    })
    const detail = readEvents()[0].detail ?? {}
    expect(detail).toEqual({ keyword: '咖啡' })
  })

  it('N4 timeSearch 成功与失败都落一条 sentinel.perf.search', async () => {
    await timeSearch('placesearch', async () => 'ok')
    await expect(
      timeSearch('rest', async () => {
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')

    const events = readEvents().filter((e) => e.name === 'sentinel.perf.search')
    expect(events).toHaveLength(2)
    expect(events[0].detail?.entry).toBe('placesearch')
    expect(events[0].detail?.status).toBe('ok')
    expect(events[1].detail?.entry).toBe('rest')
    expect(events[1].detail?.status).toBe('error')
    expect(typeof events[0].detail?.ms).toBe('number')
  })

  it('N5 recordLayerContext 计数随 create / dispose 增减', () => {
    recordLayerContext('amap-map', 'create')
    recordLayerContext('amap-map', 'create')
    expect(layerContextCounts()['amap-map']).toBe(2)
    recordLayerContext('amap-map', 'dispose')
    expect(layerContextCounts()['amap-map']).toBe(1)
    const events = readEvents().filter((e) => e.name === 'sentinel.layer.context')
    expect(events).toHaveLength(3)
    expect(events[2].detail).toEqual({ kind: 'amap-map', op: 'dispose', total: 1 })
  })

  it('N6 telemetryErrorHandler 只记错误名与来源，不记正文', () => {
    telemetryErrorHandler(new TypeError('上游响应里可能带敏感片段'), null, 'render')
    const detail = readEvents()[0].detail ?? {}
    expect(detail.name).toBe('TypeError')
    expect(detail.info).toBe('render')
    expect(JSON.stringify(detail)).not.toContain('上游响应')
  })
})

describe('异常场景', () => {
  it('E1 file: 协议下 sink 被硬禁用（保护离线零外联断言）', () => {
    configureSink({ endpoint: 'https://example.invalid/t', enabled: true })
    vi.stubGlobal('location', { protocol: 'file:', search: '' })
    expect(sinkBlocked()).toBe(true)
  })

  it('E2 offline 态下 sink 被硬禁用', () => {
    configureSink({ endpoint: 'https://example.invalid/t', enabled: true })
    vi.stubGlobal('location', { protocol: 'http:', search: '?offline=1' })
    expect(sinkBlocked()).toBe(true)
  })

  it('E3 启用但无 endpoint 时仍禁用', () => {
    configureSink({ endpoint: '   ', enabled: true })
    expect(sinkBlocked()).toBe(true)
  })

  it('E4 record 遇到非法载荷不抛错', () => {
    expect(() => record('sentinel.probe', { bad: {} as unknown as string })).not.toThrow()
    expect(readEvents()).toHaveLength(1)
    expect(readEvents()[0].detail).toBeUndefined()
  })

  it('E5 sink 禁用时 flush 不产生任何请求', () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    record('sentinel.probe', { a: 1 })
    flush()
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

describe('边界场景', () => {
  it('B1 dispose 计数不下溢到负数', () => {
    recordLayerContext('webgl-renderer', 'dispose')
    recordLayerContext('webgl-renderer', 'dispose')
    expect(layerContextCounts()['webgl-renderer']).toBe(0)
  })

  it('B2 环形缓冲超上限后丢弃最旧事件', () => {
    for (let i = 0; i < 520; i++) record('sentinel.probe', { i })
    const events = readEvents()
    expect(events).toHaveLength(500)
    expect(events[0].detail?.i).toBe(20)
    expect(events[499].detail?.i).toBe(519)
  })

  it('B3 currentRuntime 按实际信号推导 GC-3 枚举', () => {
    vi.stubGlobal('location', { protocol: 'http:', search: '' })
    vi.stubGlobal('window', { __GE_AMAP_JSAPI__: { serviceHost: '/_AMapService' } })
    expect(currentRuntime()).toBe('local-proxy')

    vi.stubGlobal('window', {})
    expect(currentRuntime()).toBe('static')

    vi.stubGlobal('location', { protocol: 'file:', search: '' })
    expect(currentRuntime()).toBe('offline')
  })

  it('B4 stopTelemetry 清空缓冲与计数', () => {
    record('sentinel.probe', { a: 1 })
    recordLayerContext('loca-layer', 'create')
    stopTelemetry()
    expect(readEvents()).toHaveLength(0)
    expect(layerContextCounts()).toEqual({})
  })
})

describe('相机进出事件（显式相机态）', () => {
  const flat: ViewEvidence = { center: [112.9388, 28.2282], zoom: 15, pitch: 0, rotation: 0, at: '2026-12-10T00:00:00.000Z' }

  it('N7 相机态由调用方给：pitch=0 也可能是 god，不能按 pitch 推导', () => {
    recordView(flat, 'init', 'god')
    const events = readEvents().filter((e) => e.name.startsWith('sentinel.camera.'))
    expect(events.map((e) => e.name)).toEqual(['sentinel.camera.exit', 'sentinel.camera.enter'])
    expect(events[0].detail?.camera).toBe('2d')
    expect(events[1].detail?.camera).toBe('god')
    /* pitch 载荷必须保留，重分类时不丢原始观测 */
    expect(events[1].detail?.pitch).toBe(0)
  })

  it('N8 相机态不变时不重复发进出事件', () => {
    recordView(flat, 'a', '3d')
    clearEvents()
    recordView(flat, 'b', '3d')
    expect(readEvents().filter((e) => e.name.startsWith('sentinel.camera.'))).toHaveLength(0)
  })

  it('E6 视角取不到时不写任何事件', () => {
    recordView(null, 'init', '3d')
    expect(readEvents()).toHaveLength(0)
  })
})
