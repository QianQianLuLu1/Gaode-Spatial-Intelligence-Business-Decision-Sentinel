import { describe, it, expect } from 'vitest'
import type { CandidateSite, Evidence, EvidencePoi, StepId, StepResult } from '@/domain/site/types'
import { buildTradeMix, tradeCategoryLabel } from '@/domain/site/trade-mix'

function poi(name: string, type: string, lng: number, lat: number): EvidencePoi {
  return { name, type, lngLat: [lng, lat] }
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
    pois,
    ...extra,
  }
}

function step(id: StepId, evidence: Evidence[] = []): StepResult {
  return { id, label: id, gate: 'hard', status: 'pass', summary: '摘要', evidence }
}

function candidate(steps: StepResult[]): CandidateSite {
  return {
    id: 'c1',
    name: '测试铺',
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

describe('商圈业态聚合', () => {
  it('按高德一级分类计数并降序排序，dataMode/asOf 取第一条带 POI 的证据', () => {
    const c = candidate([
      step('competition', [
        ev('competition', [
          poi('星巴克', '餐饮服务;咖啡厅', 112.98, 28.19),
          poi('瑞幸', '餐饮服务;咖啡厅', 112.99, 28.19),
        ]),
      ]),
      step('trade_area', [
        ev('trade_area', [
          poi('IFS', '购物服务;商场;购物中心', 112.98, 28.18),
        ], { dataMode: 'frozen-sample' }),
      ]),
    ])
    const mix = buildTradeMix(c)
    expect(mix.total).toBe(3)
    expect(mix.entries[0]).toEqual({ category: '餐饮服务', count: 2 })
    expect(mix.entries[1]).toEqual({ category: '购物服务', count: 1 })
    /* dataMode 取第一条带 POI 的证据（competition 的 realtime），不是后面的 frozen-sample。 */
    expect(mix.dataMode).toBe('realtime')
    expect(mix.asOf).toBe('2026-12-05T14:19:33.000Z')
  })

  it('空 type 归入未分类，多级 type 只取首段', () => {
    const c = candidate([
      step('competition', [
        ev('competition', [
          poi('无名店', '', 112.98, 28.19),
          poi('商场咖啡', '购物服务;商场;百货商场', 112.98, 28.19),
        ]),
      ]),
    ])
    const mix = buildTradeMix(c)
    expect(mix.entries).toHaveLength(2)
    expect(mix.entries.some((entry) => entry.category === '未分类')).toBe(true)
    expect(mix.entries.some((entry) => entry.category === '购物服务')).toBe(true)
  })

  it('无 POI 摘要时如实返回空，不补 0', () => {
    const c = candidate([step('competition', [ev('competition')])])
    const mix = buildTradeMix(c)
    expect(mix.entries).toEqual([])
    expect(mix.total).toBe(0)
    expect(mix.dataMode).toBeNull()
    expect(mix.asOf).toBeNull()
  })

  it('常见一级分类有英文对照，未登记分类保留中文原文', () => {
    expect(tradeCategoryLabel('餐饮服务', 'en')).toBe('Food & Beverage')
    expect(tradeCategoryLabel('餐饮服务', 'zh')).toBe('餐饮服务')
    expect(tradeCategoryLabel('一级新分类', 'en')).toBe('一级新分类')
  })
})
