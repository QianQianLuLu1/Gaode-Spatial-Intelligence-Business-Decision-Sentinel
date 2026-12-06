import { describe, it, expect } from 'vitest'
import type { CandidateSite, Evidence, EvidencePoi, SiteEvaluation, StepId, StepResult } from '@/domain/site/types'
import { buildCompareRows } from '@/domain/site/compare'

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

function step(id: StepId, gate: 'hard' | 'soft', evidence: Evidence[] = []): StepResult {
  return { id, label: id, gate, status: 'pass', summary: '摘要', evidence }
}

function candidate(id: string, steps: StepResult[], rent: number | null = 10000): CandidateSite {
  return {
    id,
    name: `候选 ${id}`,
    address: '长沙',
    lngLat: [112.98, 28.19],
    rent,
    area: 50,
    leaseYears: 3,
    mallName: '',
    floor: '',
    entrance: '',
    steps,
  }
}

const evaluation = (verdict: SiteEvaluation['verdict'], coverage: number, proxyRatio: number): SiteEvaluation => ({
  verdict,
  confidence: 'high',
  coverage,
  proxyRatio,
  blockers: [],
  missing: [],
  conditions: [],
  headline: '',
})

describe('多候选对比行', () => {
  it('提取客观指标：POI 数与判定口径同源，覆盖度/代理比来自 evaluateSite', () => {
    const a = candidate('a', [
      step('competition', 'hard', [ev('competition', [poi('1', 112.9, 28.1), poi('2', 112.9, 28.2), poi('3', 112.9, 28.3)])]),
      step('trade_area', 'hard', [ev('trade_area', [poi('m1', 112.9, 28.1)])]),
      step('cost', 'soft'),
    ])
    const b = candidate('b', [
      step('competition', 'hard', [ev('competition', [poi('1', 112.9, 28.1)])]),
      step('trade_area', 'hard', [ev('trade_area')]),
      step('cost', 'soft'),
    ])
    const rows = buildCompareRows([a, b], {
      a: evaluation('go', 1, 0),
      b: evaluation('supplement', 0.5, 0.2),
    })
    expect(rows).toHaveLength(2)
    expect(rows[0].competitorCount).toBe(3)
    expect(rows[0].mallCount).toBe(1)
    expect(rows[0].verdict).toBe('go')
    expect(rows[0].coverage).toBe(1)
    /* trade_area 证据无 POI 摘要：如实 null，不补 0。 */
    expect(rows[1].mallCount).toBeNull()
    expect(rows[1].verdict).toBe('supplement')
    expect(rows[1].proxyRatio).toBe(0.2)
  })

  it('hardSteps 只含硬门槛步骤，软步骤（成本/结论）不进状态点行', () => {
    const c = candidate('a', [
      step('anchor', 'hard'),
      step('competition', 'hard'),
      step('cost', 'soft'),
      step('conclusion', 'soft'),
    ])
    const rows = buildCompareRows([c], { a: evaluation('go', 1, 0) })
    expect(rows[0].hardSteps.map((s) => s.id)).toEqual(['anchor', 'competition'])
  })

  it('缺 evaluation 时按 supplement/low 兜底，不抛错', () => {
    const c = candidate('a', [step('anchor', 'hard')])
    const rows = buildCompareRows([c], {})
    expect(rows[0].verdict).toBe('supplement')
    expect(rows[0].confidence).toBe('low')
    expect(rows[0].coverage).toBe(0)
  })
})
