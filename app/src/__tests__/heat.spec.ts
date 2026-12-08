import { describe, it, expect, afterEach } from 'vitest'
import type { CandidateSite, Evidence, EvidencePoi, StepId, StepResult } from '@/domain/site/types'
import { heatFeatureCollection, heatPoints, heatPointsOf } from '@/map/heat'

function poi(name: string, lng: number, lat: number): EvidencePoi {
  return { name, type: '餐饮服务;咖啡厅', lngLat: [lng, lat] }
}

function ev(stepId: StepId, pois?: EvidencePoi[]): Evidence {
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
    pois,
  }
}

function step(id: StepId, evidence: Evidence[] = []): StepResult {
  return { id, label: id, gate: 'hard', status: 'pass', summary: '摘要', evidence }
}

function candidate(id: string, steps: StepResult[]): CandidateSite {
  return {
    id,
    name: `候选 ${id}`,
    address: '长沙',
    lngLat: [112.98, 28.19],
    rent: 10000,
    area: 50,
    leaseYears: 3,
    mallName: '',
    floor: '',
    entrance: '',
    steps,
  }
}

describe('热力层数据（点位密度口径，不含客流推断）', () => {
  it('从证据 POI 摘要逐点提取，权重恒 1', () => {
    const c = candidate('a', [
      step('competition', [ev('competition', [poi('1', 112.9, 28.1), poi('2', 112.9, 28.2)])]),
      step('trade_area', [ev('trade_area', [poi('m', 112.8, 28.1)])]),
    ])
    const points = heatPoints(c)
    expect(points).toHaveLength(3)
    expect(points.every((p) => p.weight === 1)).toBe(true)
    expect(points[0].lngLat).toEqual([112.9, 28.1])
  })

  it('非法坐标（NaN/越界）如实丢弃，不进热力层', () => {
    const c = candidate('a', [
      step('competition', [
        ev('competition', [
          { name: 'bad-nan', type: 't', lngLat: [Number.NaN, 28.1] },
          { name: 'bad-out', type: 't', lngLat: [200, 28.1] },
          { name: 'ok', type: 't', lngLat: [112.9, 28.1] },
        ]),
      ]),
    ])
    const points = heatPoints(c)
    expect(points).toHaveLength(1)
  })

  it('无 POI 摘要返回空数组；多候选合并不重复不遗漏；GeoJSON 用标准 FeatureCollection', () => {
    const a = candidate('a', [step('competition', [ev('competition', [poi('1', 112.9, 28.1)])])])
    const b = candidate('b', [step('competition', [ev('competition')])])
    const c = candidate('c', [step('competition', [ev('competition', [poi('2', 112.8, 28.1)])])])
    expect(heatPoints(b)).toEqual([])
    expect(heatPointsOf([a, b, c])).toHaveLength(2)
    const geo = heatFeatureCollection(heatPointsOf([a, b, c]))
    expect(geo.type).toBe('FeatureCollection')
    expect(geo.features[0].geometry.coordinates).toEqual([112.9, 28.1])
    expect(geo.features[0].properties).toEqual({ count: 1 })
  })

  afterEach(() => {
    delete (window as unknown as { Loca?: unknown }).Loca
  })
})
