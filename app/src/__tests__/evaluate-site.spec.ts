import { describe, expect, it } from 'vitest'
import { demoTask } from '@/domain/site/fixtures'
import { evaluateSite } from '@/domain/site/evaluate-site'
import { routeTask } from '@/domain/site/route-task'
import type { CandidateSite } from '@/domain/site/types'

const NOW = new Date('2026-12-05T00:00:00.000Z')

function baseCandidate(): CandidateSite {
  return {
    id: 't',
    name: '测试点',
    address: '长沙',
    lngLat: [112.98, 28.19],
    rent: 30_000,
    area: 50,
    leaseYears: 3,
    mallName: '',
    floor: '',
    entrance: '',
    steps: routeTask('street_new'),
  }
}

describe('evaluateSite', () => {
  it('演示数据：A 可开、B 补证、C 放弃', () => {
    const task = demoTask()
    const a = evaluateSite(task.candidates[0], NOW)
    const b = evaluateSite(task.candidates[1], NOW)
    const c = evaluateSite(task.candidates[2], NOW)
    expect(a.verdict).toBe('go')
    expect(a.confidence).toBe('high')
    expect(b.verdict).toBe('supplement')
    expect(b.missing).toContain('competition')
    expect(c.verdict).toBe('drop')
    expect(c.blockers).toContain('competition')
  })

  it('任一硬门槛 fail 时放弃优先于补证', () => {
    const candidate = baseCandidate()
    candidate.steps[0].status = 'fail'
    candidate.steps[1].status = 'unknown'
    const result = evaluateSite(candidate, NOW)
    expect(result.verdict).toBe('drop')
    expect(result.blockers).toEqual(['anchor'])
  })

  it('硬门槛 unknown 时补证', () => {
    const candidate = baseCandidate()
    candidate.steps[0].status = 'pass'
    candidate.steps[2].status = 'unknown'
    const result = evaluateSite(candidate, NOW)
    expect(result.verdict).toBe('supplement')
    expect(result.missing).toContain('competition')
  })

  it('成本缺失时补证，不输出确定结论', () => {
    const candidate = baseCandidate()
    for (const step of candidate.steps.filter((item) => item.gate === 'hard')) step.status = 'pass'
    candidate.rent = null
    const result = evaluateSite(candidate, NOW)
    expect(result.verdict).toBe('supplement')
    expect(result.missing).toContain('cost')
  })

  it('证据覆盖不足时降为补证', () => {
    const candidate = baseCandidate()
    for (const step of candidate.steps.filter((item) => item.gate === 'hard')) step.status = 'pass'
    const result = evaluateSite(candidate, NOW)
    expect(result.coverage).toBe(0)
    expect(result.confidence).toBe('low')
    expect(result.verdict).toBe('supplement')
  })

  it('计数未穷尽（truncated）按降置信处理，不当作精确达标', () => {
    const task = demoTask()
    const candidate = task.candidates[0]
    const competition = candidate.steps.find((step) => step.id === 'competition')
    expect(competition).toBeDefined()
    if (competition) competition.truncated = true
    const result = evaluateSite(candidate, NOW)
    expect(result.confidence).toBe('medium')
    expect(result.verdict).toBe('go')
    expect(result.conditions.join('')).toContain('置信')
  })
})
