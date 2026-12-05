import { describe, expect, it } from 'vitest'
import {
  evidenceCoverage,
  hashPayload,
  isValidEvidence,
  newestAsOf,
  proxyRatio,
} from '@/domain/site/evidence'
import { demoTask } from '@/domain/site/fixtures'
import type { Evidence } from '@/domain/site/types'

function valid(): Evidence {
  return {
    id: 'e1',
    stepId: 'anchor',
    source: '高德',
    tool: 'maps_geo',
    label: '坐标',
    asOf: '2026-12-03T00:00:00.000Z',
    dataMode: 'realtime',
    proxy: false,
    payloadHash: 'h-00000000',
  }
}

describe('evidence', () => {
  it('哈希与键顺序无关且稳定', () => {
    expect(hashPayload({ b: 2, a: 1 })).toBe(hashPayload({ a: 1, b: 2 }))
    expect(hashPayload('abc')).toMatch(/^h-[0-9a-f]{8}$/)
  })

  it('缺字段或非法数据模式不通过', () => {
    expect(isValidEvidence(valid())).toBe(true)
    expect(isValidEvidence({ ...valid(), source: '' })).toBe(false)
    expect(isValidEvidence({ ...valid(), asOf: null })).toBe(false)
    expect(isValidEvidence({ ...valid(), dataMode: 'guess' as never })).toBe(false)
    expect(isValidEvidence({ ...valid(), proxy: 'no' as never })).toBe(false)
  })

  it('覆盖率只算带直接证据的硬门槛', () => {
    const task = demoTask()
    expect(evidenceCoverage(task.candidates[0].steps)).toBe(1)
    expect(evidenceCoverage(task.candidates[1].steps)).toBeCloseTo(0.8)
  })

  it('代理比与最新时间可计算', () => {
    const task = demoTask()
    expect(proxyRatio(task.candidates[0].steps)).toBeCloseTo(1 / 7)
    expect(newestAsOf(task.candidates[0].steps)).toBe('2026-12-03T17:25:57.226Z')
  })
})
