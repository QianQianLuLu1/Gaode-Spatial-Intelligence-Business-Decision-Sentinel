import { describe, it, expect, afterEach } from 'vitest'
import type { CandidateSite, Evidence, EvidencePoi, StepId, StepResult } from '@/domain/site/types'
import {
  LOCA_LAYER_IDS,
  POINT_SIMPLIFIER_THRESHOLD,
  createLocaEvidenceController,
  districtFeatures,
  gridFeatures,
  linkFeatures,
  pathFeatures,
  poiFeatures,
  prismFeatures,
  sampleFeatures,
} from '@/map/loca-evidence'

function poi(name: string, lng: number, lat: number, uid?: string): EvidencePoi {
  return { name, type: '餐饮服务;咖啡厅', lngLat: [lng, lat], ...(uid ? { uid } : {}) }
}

function ev(stepId: StepId, pois?: EvidencePoi[], extra: Partial<Evidence> = {}): Evidence {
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
    ...(pois ? { pois } : {}),
    ...extra,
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

function sample(): CandidateSite[] {
  return [
    candidate('a', [
      step('competition', [
        ev('competition', [poi('星巴克', 112.98, 28.19, 'uid-1'), poi('瑞幸', 112.99, 28.2, 'uid-2')]),
      ]),
    ]),
  ]
}

interface FakeLoca {
  created: string[]
  calls: string[]
  hit: Record<string, unknown> | null
  api: Record<string, unknown>
}

function fakeLoca(failOn?: string): FakeLoca {
  const state: FakeLoca = { created: [], calls: [], hit: null, api: {} }

  class Base {
    constructor(options?: Record<string, unknown>) {
      state.created.push(this.constructor.name)
      if (failOn === this.constructor.name) throw new Error('ctor failed')
      if (options && Object.keys(options).length === 0) throw new Error('bad options')
    }
    setSource(): void {
      state.calls.push('setSource')
    }
    setStyle(): void {
      state.calls.push('setStyle')
    }
    show(): void {
      state.calls.push('show')
    }
    hide(): void {
      state.calls.push('hide')
    }
    queryFeature(): unknown {
      state.calls.push('queryFeature')
      return state.hit
    }
    destroy(): void {
      state.calls.push('layer-destroy')
    }
  }



  function named(name: string): unknown {
    const Klass = class extends Base {}
    Object.defineProperty(Klass, 'name', { value: name })
    return Klass
  }

  state.api = {
    Container: class {
      add(): void {
        state.calls.push('add')
      }
      remove(): void {
        state.calls.push('remove')
      }
      destroy(): void {
        state.calls.push('container-destroy')
      }
    },
    GeoJSONSource: class {
      constructor(_options: Record<string, unknown>) {}
      destroy(): void {
        state.calls.push('source-destroy')
      }
    },
    PointLayer: named('PointLayer'),
    HeatMapLayer: named('HeatMapLayer'),
    PrismLayer: named('PrismLayer'),
    LineLayer: named('LineLayer'),
    PolygonLayer: named('PolygonLayer'),
  }
  ;(window as unknown as { Loca?: unknown }).Loca = state.api
  return state
}

describe('L3 证据图层：纯数据派生', () => {
  it('POI 点位按 uid 去重，缺失 uid 时按名称+坐标去重', () => {
    const candidates = [
      candidate('a', [
        step('competition', [
          ev('competition', [poi('同店', 112.9, 28.1, 'uid-9')]),
          ev('competition', [poi('同店', 112.9, 28.1, 'uid-9')]),
          ev('competition', [poi('无uid', 112.8, 28.1)]),
          ev('competition', [poi('无uid', 112.8, 28.1)]),
        ]),
      ]),
    ]
    const { collection, dataMode } = poiFeatures(candidates)
    expect(collection.features).toHaveLength(2)
    expect(dataMode).toBe('realtime')
    expect(collection.features[0].properties.evidenceId).toBe('competition-1')
  })

  it('冻结样例数据来源的图层必须标 frozen-sample', () => {
    const candidates = [candidate('a', [step('competition', [ev('competition', [poi('x', 112.9, 28.1)], { dataMode: 'frozen-sample' })])])]
    expect(poiFeatures(candidates).dataMode).toBe('frozen-sample')
  })

  it('只有真实 LineString 几何才生成路径层；无几何则不产要素', () => {
    const withLine = [
      candidate('a', [
        step('anchor', [
          ev('anchor', undefined, { geometry: { type: 'LineString', coordinates: [[112.9, 28.1], [112.91, 28.11]] } }),
          ev('anchor', undefined, { geometry: { type: 'LineString', coordinates: [[112.9, 28.1]] } }),
        ]),
      ]),
    ]
    expect(pathFeatures(withLine).collection.features).toHaveLength(1)
    expect(pathFeatures([candidate('b', [step('anchor', [ev('anchor')])])]).collection.features).toHaveLength(0)
  })

  it('柱状高度由评分归一（缺失评分不画柱），且限定在 4–40m', () => {
    const candidates = [candidate('a', []), candidate('b', [])]
    const { collection, heights } = prismFeatures(candidates, { a: 8.5 })
    expect(collection.features).toHaveLength(1)
    expect(heights.a).toBe(34)
    expect(heights.b).toBeUndefined()
    expect(prismFeatures([candidate('c', [])], { c: 99 }).heights.c).toBe(40)
  })
})

describe('L3 证据图层：Loca 2.0 单容器生命周期', () => {
  afterEach(() => {
    delete (window as unknown as { Loca?: unknown }).Loca
  })

  it('无 Loca 或类缺失直接返回 null，绝不创建容器', () => {
    delete (window as unknown as { Loca?: unknown }).Loca
    expect(createLocaEvidenceController({})).toBeNull()
    ;(window as unknown as { Loca?: unknown }).Loca = { Container: class {} }
    expect(createLocaEvidenceController({})).toBeNull()
  })

  it('有点位数据即建 poi+heat 两层，柱状层按评分与俯仰决定，无路径数据不建路径层', () => {
    const state = fakeLoca()
    const controller = createLocaEvidenceController({})
    expect(controller).not.toBeNull()
    controller?.update(sample(), { pitch: 75, scores: { a: 6 } })
    const stats = controller?.stats() ?? []
    const byId = Object.fromEntries(stats.map((s) => [s.id, s]))
    expect(byId.poi.features).toBe(2)
    expect(byId.heat.features).toBe(2)
    expect(byId.prism.features).toBe(1)
    expect(byId.prism.reason).toBe('OK')
    expect(byId.path.features).toBe(0)
    expect(byId.path.reason).toBe('NO_DATA')
    /* 无数据不建图层：只允许 Point/Heat/Prism/Grid 四类被构造。 */
    expect(state.created).toEqual(['PointLayer', 'HeatMapLayer', 'PrismLayer', 'PolygonLayer'])
    expect(state.calls.filter((c) => c === 'add')).toHaveLength(4)
  })

  it('俯仰低于 45° 柱状层隐藏并记 PITCH_LOW；回到 45° 以上重新显示', () => {
    const state = fakeLoca()
    const controller = createLocaEvidenceController({})
    controller?.update(sample(), { pitch: 20, scores: { a: 6 } })
    expect(controller?.stats().find((s) => s.id === 'prism')?.visible).toBe(false)
    expect(controller?.stats().find((s) => s.id === 'prism')?.reason).toBe('PITCH_LOW')
    controller?.update(sample(), { pitch: 60, scores: { a: 6 } })
    expect(controller?.stats().find((s) => s.id === 'prism')?.visible).toBe(true)
    expect(state.calls).toContain('show')
  })

  it('拾取走 queryFeature，返回图层/候选/证据 id；无命中返回 null', () => {
    const state = fakeLoca()
    const controller = createLocaEvidenceController({})
    /* 未给评分时柱状层不建，因此按视觉层次先问到的是点位层。 */
    controller?.update(sample(), { pitch: 60 })
    state.hit = { properties: { candidateId: 'a', evidenceId: 'competition-1', name: '星巴克' } }
    expect(controller?.pick([10, 10])).toEqual({
      layerId: 'poi',
      candidateId: 'a',
      evidenceId: 'competition-1',
      name: '星巴克',
    })
    state.hit = null
    expect(controller?.pick([10, 10])).toBeNull()
  })

  it('单层构造失败记 LAYER_FAILED，其余图层照常，不抛给调用方', () => {
    fakeLoca('PrismLayer')
    const controller = createLocaEvidenceController({})
    expect(() => controller?.update(sample(), { pitch: 60, scores: { a: 6 } })).not.toThrow()
    const stats = controller?.stats() ?? []
    expect(stats.find((s) => s.id === 'prism')?.reason).toBe('LAYER_FAILED')
    expect(stats.find((s) => s.id === 'poi')?.features).toBe(2)
  })

  it('超过 3000 点真降采样，统计标 SIMPLIFIED 且数量等于实际绘制数', () => {
    const pois = Array.from({ length: POINT_SIMPLIFIER_THRESHOLD + 500 }, (_, index) =>
      poi(`p${index}`, 112.9 + (index % 40) * 0.0002, 28.1 + Math.floor(index / 40) * 0.0002, `uid-${index}`),
    )
    const state = fakeLoca()
    const controller = createLocaEvidenceController({})
    controller?.update([candidate('a', [step('competition', [ev('competition', pois)])])], { pitch: 60 })
    const poiStat = controller?.stats().find((s) => s.id === 'poi')
    expect(poiStat?.reason).toBe('SIMPLIFIED')
    expect(poiStat?.features).toBeLessThanOrEqual(POINT_SIMPLIFIER_THRESHOLD)
    expect(state.created).toContain('PolygonLayer')
  })

  it('销毁逐层 remove/destroy 后再销毁容器', () => {
    const state = fakeLoca()
    const controller = createLocaEvidenceController({})
    controller?.update(sample(), { pitch: 60, scores: { a: 6 } })
    controller?.destroy()
    expect(state.calls.filter((c) => c === 'remove')).toHaveLength(4)
    expect(state.calls[state.calls.length - 1]).toBe('container-destroy')

    expect(controller?.stats().every((s) => s.reason === 'NO_DATA')).toBe(true)
  })
})

describe('新增三层：网格 / 范围面 / 连线', () => {
  it('网格按约 160m 格子计数，格子高随数量递增', () => {
    const candidates = [
      candidate('a', [
        step('competition', [
          ev('competition', [poi('甲', 112.9800, 28.1900), poi('乙', 112.9801, 28.1901), poi('丙', 112.9900, 28.2000)]),
        ]),
      ]),
    ]
    const grid = gridFeatures(poiFeatures(candidates).collection)
    expect(grid.cells).toBe(2)
    expect(grid.collection.features[0].geometry.type).toBe('Polygon')
    const counts = grid.collection.features.map((f) => Number(f.properties.count))
    expect(counts.sort()).toEqual([1, 2])
  })

  it('只有证据里的 Polygon 才画范围面，且保留冻结样例标注', () => {
    const candidates = [
      candidate('a', [
        step('trade_area', [
          ev('trade_area', undefined, {
            dataMode: 'frozen-sample',
            geometry: { type: 'Polygon', coordinates: [[[112.9, 28.1], [112.92, 28.1], [112.92, 28.12], [112.9, 28.1]]] },
          }),
        ]),
      ]),
    ]
    const district = districtFeatures(candidates)
    expect(district.collection.features).toHaveLength(1)
    expect(district.dataMode).toBe('frozen-sample')
    expect(districtFeatures(sample()).collection.features).toHaveLength(0)
  })

  it('连线只连「候选 → 真实步行起点」，没有路径证据不画', () => {
    const candidates = [
      candidate('a', [
        step('access', [
          ev('access', undefined, { geometry: { type: 'LineString', coordinates: [[112.985, 28.195], [112.98, 28.19]] } }),
        ]),
      ]),
    ]
    const link = linkFeatures(candidates)
    expect(link.collection.features).toHaveLength(1)
    expect((link.collection.features[0].geometry.coordinates as Array<[number, number]>)[0]).toEqual([112.98, 28.19])
    expect(linkFeatures(sample()).collection.features).toHaveLength(0)
  })

  it('超阈值按等距抽样到阈值内，保序且数量受控', () => {
    const features = Array.from({ length: 9 }, (_, index) => ({
      type: 'Feature' as const,
      properties: { index },
      geometry: { type: 'Point' as const, coordinates: [112.9 + index * 0.001, 28.1] as [number, number] },
    }))
    const sampled = sampleFeatures({ type: 'FeatureCollection', features }, 3)
    expect(sampled.features).toHaveLength(3)
    expect(sampled.features[0]).toBe(features[0])
    const untouched = { type: 'FeatureCollection' as const, features }
    expect(sampleFeatures(untouched, 9)).toBe(untouched)
  })

  it('图层全集固定为七层，统计与开关同源', () => {
    expect([...LOCA_LAYER_IDS]).toEqual(['poi', 'heat', 'prism', 'path', 'grid', 'district', 'link'])
  })
})

describe('海量点阈值', () => {
  it('阈值常量与官方 PointSimplifier 建议一致（过阈值只记录，不静默降精度）', () => {
    expect(POINT_SIMPLIFIER_THRESHOLD).toBe(3000)
  })
})

