import { describe, expect, it } from 'vitest'
import { evaluateBatch } from '@/domain/site/batch'
import { evaluateSite } from '@/domain/site/evaluate-site'
import { demoTask } from '@/domain/site/fixtures'
import { routeTask } from '@/domain/site/route-task'
import type { CandidateSite, SiteEvaluation } from '@/domain/site/types'

const NOW = new Date('2026-12-05T00:00:00.000Z')

function candidate(id: string, rent: number): CandidateSite {
  return {
    id,
    name: id,
    address: '长沙',
    lngLat: [112.98, 28.19],
    rent,
    area: 50,
    leaseYears: 3,
    mallName: '',
    floor: '',
    entrance: '',
    steps: routeTask('street_new'),
  }
}

function forceVerdict(candidateSite: CandidateSite, verdict: 'go' | 'supplement' | 'drop'): SiteEvaluation {
  if (verdict === 'drop') candidateSite.steps[0].status = 'fail'
  if (verdict === 'go') {
    for (const step of candidateSite.steps.filter((item) => item.gate === 'hard')) step.status = 'pass'
  }
  const result = evaluateSite(candidateSite, NOW)
  return result
}

describe('evaluateBatch', () => {
  it('演示数据为混合结论', () => {
    const task = demoTask()
    const items = task.candidates.map((candidateSite) => ({
      candidate: candidateSite,
      evaluation: evaluateSite(candidateSite, NOW),
    }))
    const batch = evaluateBatch(items)
    expect(batch.kind).toBe('mixed')
  })

  it('全部放弃时整批不成立', () => {
    const items = ['a', 'b'].map((id) => {
      const c = candidate(id, 20_000)
      return { candidate: c, evaluation: forceVerdict(c, 'drop') }
    })
    expect(evaluateBatch(items).kind).toBe('batch_invalid')
  })

  it('全部补证且全部低置信时暂停', () => {
    const items = ['a', 'b'].map((id) => {
      const c = candidate(id, 20_000)
      return { candidate: c, evaluation: forceVerdict(c, 'supplement') }
    })
    expect(evaluateBatch(items).kind).toBe('batch_insufficient')
  })

  it('全部可开时按租金与证据排序', () => {
    const template = demoTask().candidates[0]
    const lowRent = structuredClone(template)
    lowRent.id = 'low'
    lowRent.name = '低租金'
    lowRent.rent = 10_000
    const highRent = structuredClone(template)
    highRent.id = 'high'
    highRent.name = '高租金'
    highRent.rent = 50_000
    const items = [highRent, lowRent].map((c) => ({
      candidate: c,
      evaluation: evaluateSite(c, NOW),
    }))
    expect(items.every((item) => item.evaluation.verdict === 'go')).toBe(true)
    const batch = evaluateBatch(items)
    expect(batch.kind).toBe('portfolio')
    expect(batch.ranked?.[0].name).toBe('低租金')
  })

  it('空候选不生成结论', () => {
    expect(evaluateBatch([]).kind).toBe('mixed')
  })
})
