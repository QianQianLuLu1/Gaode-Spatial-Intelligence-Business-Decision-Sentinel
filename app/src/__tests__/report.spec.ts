import { describe, expect, it } from 'vitest'
import { evaluateBatch } from '@/domain/site/batch'
import { evaluateSite } from '@/domain/site/evaluate-site'
import { demoTask } from '@/domain/site/fixtures'
import { buildReport } from '@/domain/site/report'

describe('buildReport', () => {
  it('固定六段且带版本与时间', () => {
    const task = demoTask()
    const evaluations = Object.fromEntries(
      task.candidates.map((candidate) => [candidate.id, evaluateSite(candidate, new Date('2026-12-05T00:00:00.000Z'))]),
    )
    const batch = evaluateBatch(
      task.candidates.map((candidate) => ({ candidate, evaluation: evaluations[candidate.id] })),
    )
    const report = buildReport(task, evaluations, batch, [], new Date('2026-12-05T08:00:00.000Z'))
    expect(report.sections).toHaveLength(6)
    expect(report.reportVersion).toBe('mwp-0.1')
    expect(report.generatedAt).toBe('2026-12-05T08:00:00.000Z')
    expect(report.demoWatermark).toBe(true)
    expect(report.dataModeSummary['frozen-sample']).toBeGreaterThan(0)
  })

  it('报告结论与判定一致', () => {
    const task = demoTask()
    const evaluations = Object.fromEntries(
      task.candidates.map((candidate) => [candidate.id, evaluateSite(candidate, new Date('2026-12-05T00:00:00.000Z'))]),
    )
    const batch = evaluateBatch(
      task.candidates.map((candidate) => ({ candidate, evaluation: evaluations[candidate.id] })),
    )
    const report = buildReport(task, evaluations, batch)
    expect(report.sections[1].paragraphs.join(' ')).toContain('可进入谈判')
    expect(report.sections[1].paragraphs.join(' ')).toContain('补证')
    expect(report.sections[1].paragraphs.join(' ')).toContain('放弃')
  })

  it('未纳输入进入第五段，且不改变结论段', () => {
    const task = demoTask()
    task.unroutedInputs = ['房东口头承诺可外摆', '物业要求 23:00 后断电']
    const evaluations = Object.fromEntries(
      task.candidates.map((candidate) => [candidate.id, evaluateSite(candidate, new Date('2026-12-05T00:00:00.000Z'))]),
    )
    const batch = evaluateBatch(
      task.candidates.map((candidate) => ({ candidate, evaluation: evaluations[candidate.id] })),
    )
    const baseline = buildReport(task, evaluations, batch, [], new Date('2026-12-05T08:00:00.000Z'))
    const report = buildReport(task, evaluations, batch, task.unroutedInputs, new Date('2026-12-05T08:00:00.000Z'))

    expect(report.sections[4].paragraphs).toHaveLength(2)
    expect(report.sections[4].paragraphs.join(' ')).toContain('客户补充（未进入自动路由，未参与判定）：房东口头承诺可外摆')
    expect(report.sections[4].paragraphs.join(' ')).toContain('物业要求 23:00 后断电')
    expect(report.sections[1].paragraphs).toEqual(baseline.sections[1].paragraphs)
    expect(report.sections[5].paragraphs).toEqual(baseline.sections[5].paragraphs)
  })
})
