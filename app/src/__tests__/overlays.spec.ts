import { describe, it, expect, vi } from 'vitest'
import type { CandidateSite, Evidence, StepId, StepResult } from '@/domain/site/types'
import { buildLegend } from '@/map/legend'
import { renderOverlays, type OverlayItem } from '@/map/overlays'

function ev(stepId: StepId, extra: Partial<Evidence> = {}): Evidence {
  return {
    id: `${stepId}-1`,
    stepId,
    source: '高德 MCP',
    tool: 'maps_around_search',
    label: '证据',
    asOf: '2026-12-05T14:19:33.000Z',
    dataMode: 'realtime',
    proxy: false,
    payloadHash: 'hash',
    ...extra,
  }
}

function step(id: StepId, evidence: Evidence[] = [], summary = '摘要'): StepResult {
  return { id, label: id, gate: 'hard', status: 'pass', summary, evidence }
}

function candidate(steps: StepResult[], lngLat: [number, number] = [112.98, 28.19]): CandidateSite {
  return {
    id: 'c1',
    name: '测试铺',
    address: '长沙',
    lngLat,
    rent: 10000,
    area: 50,
    leaseYears: 3,
    mallName: '',
    floor: '',
    entrance: '',
    steps,
  }
}

function fakeHandle() {
  const counts = { marker: 0, circle: 0, polyline: 0, polygon: 0 }
  class Base {
    setMap() { return this }
  }
  class Marker extends Base { constructor(_opts?: unknown) { super(); counts.marker += 1 } }
  class Circle extends Base { constructor(_opts?: unknown) { super(); counts.circle += 1 } }
  class Polyline extends Base { constructor(_opts?: unknown) { super(); counts.polyline += 1 } }
  class Polygon extends Base { constructor(_opts?: unknown) { super(); counts.polygon += 1 } }
  const map = { clearMap: vi.fn(), setFitView: vi.fn() }
  return {
    counts,
    map,
    handle: { map, AMap: { Marker, Circle, Polyline, Polygon }, destroy() {}, setCenter() {}, resize() {} },
  }
}

describe('图例模型', () => {
  it('竞品无坐标时给 NO_GEOMETRY，商圈给 PROXY_CIRCLE，来源/时间/模式齐全', () => {
    const c = candidate([
      step('competition', [ev('competition')], '1,000 m 内同类门店 ≥20 家（阈值 12）'),
      step('trade_area', [ev('trade_area', { tool: 'maps_around_search', proxy: true })], '商场 3 个（密度代理）'),
      step('access', [ev('access')], '步行 800 m'),
    ])
    const legend = buildLegend([{ candidate: c, verdict: 'drop' }])
    const competition = legend.find((item) => item.kind === 'competition')!
    expect(competition.reason).toBe('NO_GEOMETRY')
    expect(competition.source).toBe('高德 MCP')
    expect(competition.asOf).toBe('2026-12-05T14:19:33.000Z')
    expect(competition.dataMode).toBe('realtime')
    const trade = legend.find((item) => item.kind === 'trade_area')!
    expect(trade.reason).toBe('PROXY_CIRCLE')
  })

  it('有竞品点几何时不报缺口，商圈多边形也不报代理', () => {
    const c = candidate([
      step('competition', [ev('competition', { geometry: { type: 'Point', coordinates: [112.98, 28.19] } })]),
      step('trade_area', [ev('trade_area', { geometry: { type: 'Polygon', coordinates: [[[112.97, 28.18], [112.99, 28.18], [112.99, 28.2]]] } })]),
    ])
    const legend = buildLegend([{ candidate: c, verdict: 'go' }])
    expect(legend.find((item) => item.kind === 'competition')!.reason).toBeNull()
    expect(legend.find((item) => item.kind === 'trade_area')!.reason).toBeNull()
  })
})

describe('覆盖物渲染', () => {
  it('始终画候选点与 1 km 圆，无派生几何时不多画', () => {
    const { handle, counts } = fakeHandle()
    const c = candidate([
      step('competition', [ev('competition')]),
      step('trade_area', [ev('trade_area', { proxy: true })]),
      step('access', [ev('access')]),
    ])
    const item: OverlayItem = { candidate: c, verdict: 'drop' }
    const result = renderOverlays(handle, [item], null)
    expect(counts).toMatchObject({ marker: 1, circle: 1, polyline: 0, polygon: 0 })
    expect(result.legend).toHaveLength(4)
    expect(result.counts.polygon).toBe(0)
  })

  it('竞品点有坐标就画，商圈有面就画多边形', () => {
    const { handle, counts } = fakeHandle()
    const c = candidate([
      step('competition', [
        ev('competition', { id: 'p1', geometry: { type: 'Point', coordinates: [112.97, 28.18] } }),
        ev('competition', { id: 'p2', geometry: { type: 'Point', coordinates: [112.99, 28.2] } }),
      ]),
      step('trade_area', [ev('trade_area', { geometry: { type: 'Polygon', coordinates: [[[112.97, 28.18], [112.99, 28.18], [112.99, 28.2]]] } })]),
    ])
    const result = renderOverlays(handle, [{ candidate: c, verdict: 'go' }], 'c1')
    expect(counts.marker).toBe(3)
    expect(counts.polygon).toBe(1)
    expect(result.counts).toMatchObject({ marker: 3, polygon: 1 })
  })

  it('非法坐标跳过并记原因码，不影响其余覆盖物', () => {
    const { handle, counts } = fakeHandle()
    const bad = candidate([step('competition', [ev('competition', { geometry: { type: 'Point', coordinates: [Number.NaN, 28] } })])], [Number.NaN, 28.19])
    const result = renderOverlays(handle, [{ candidate: bad, verdict: 'supplement' }], null)
    expect(counts.marker).toBe(0)
    expect(result.legend.some((item) => item.reason === 'INVALID_COORD')).toBe(true)
  })

  it('清屏后重画，销毁不留残影', () => {
    const { handle, map, counts } = fakeHandle()
    const c = candidate([step('competition', [ev('competition')])])
    renderOverlays(handle, [{ candidate: c, verdict: 'go' }], null)
    expect(map.clearMap).toHaveBeenCalledTimes(1)
    handle.destroy()
    expect(counts.marker).toBe(1)
  })
})
