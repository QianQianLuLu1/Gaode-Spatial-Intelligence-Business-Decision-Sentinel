import { describe, expect, it } from 'vitest'
import { demoTask } from '@/domain/site/fixtures'
import { compareParity, fingerprint } from '@/domain/site/mode-parity'
import { buildReport, findSectionByEvidence } from '@/domain/site/report'
import { evaluateBatch } from '@/domain/site/batch'
import { evaluateTask } from '@/domain/site/task-clock'
import type { SiteTask } from '@/domain/site/types'

function clone(task: SiteTask): SiteTask {
  return JSON.parse(JSON.stringify(task)) as SiteTask
}

describe('两模式一致性指纹（P1-4）', () => {
  it('同一快照两次求值指纹完全相等', () => {
    const task = demoTask()
    expect(fingerprint(task)).toEqual(fingerprint(clone(task)))
  })

  it('同一快照的硬门槛/评分/判定逐项可比，且 compareParity 判为 match', () => {
    const task = demoTask()
    const result = compareParity(task, clone(task))
    expect(result.state).toBe('match')
    expect(result.diffs).toEqual([])
    expect(result.workbench?.hardGates.length).toBeGreaterThan(0)
    /* ranked 只在「全部 go」的组合情景下才有内容，演示任务含 supplement，故此处只校验形态。 */
    expect(Array.isArray(result.workbench?.ranked)).toBe(true)
  })

  it('快照被改动时报 snapshot-differs，而不是把改动误报成结论漂移', () => {
    const task = demoTask()
    const edited = clone(task)
    edited.candidates[0].steps[0].status = edited.candidates[0].steps[0].status === 'pass' ? 'fail' : 'pass'
    const result = compareParity(task, edited)
    expect(result.state).toBe('snapshot-differs')
  })

  it('缺任一快照时如实报 unavailable，不伪造一致', () => {
    expect(compareParity(null, demoTask()).state).toBe('unavailable')
    expect(compareParity(demoTask(), null).state).toBe('unavailable')
    expect(compareParity(null, null).state).toBe('unavailable')
  })

  it('指纹只读域层输出：不因语言或时钟改变', () => {
    const task = demoTask()
    const later = new Date('2026-12-29T00:00:00.000Z')
    /* 任务 asOf 冻结时，跨时钟求值仍应一致（evaluationClock 优先 asOf）。 */
    const evaluations = evaluateTask(task, later)
    const ranked = evaluateBatch(task.candidates.map((candidate) => ({ candidate, evaluation: evaluations[candidate.id] }))).ranked ?? []
    expect(fingerprint(task).ranked).toEqual(
      ranked.map((item) => `${item.id}|${item.score}`).sort(),
    )
  })
})

describe('报告锚点（P1-4）', () => {
  it('六段报告都带 evidenceIds，且只有硬门槛段挂证据', () => {
    const task = demoTask()
    const evaluations = evaluateTask(task)
    const batch = evaluateBatch(task.candidates.map((candidate) => ({ candidate, evaluation: evaluations[candidate.id] })))
    const report = buildReport(task, evaluations, batch, [], new Date('2026-12-05T14:19:33.000Z'), 'zh')
    expect(report.sections).toHaveLength(6)
    for (const section of report.sections) expect(Array.isArray(section.evidenceIds)).toBe(true)
    const hardIds = task.candidates
      .flatMap((candidate) => candidate.steps.filter((step) => step.gate === 'hard'))
      .flatMap((step) => step.evidence.map((evidence) => evidence.id))
    expect(report.sections[1].evidenceIds).toEqual(hardIds)
    expect(report.sections[2].evidenceIds).toEqual(hardIds)
    expect(report.sections[0].evidenceIds).toEqual([])
  })

  it('证据 id 能反查到段落；未知 id 返回 -1（不猜段落）', () => {
    const task = demoTask()
    const evaluations = evaluateTask(task)
    const batch = evaluateBatch(task.candidates.map((candidate) => ({ candidate, evaluation: evaluations[candidate.id] })))
    const report = buildReport(task, evaluations, batch, [], new Date('2026-12-05T14:19:33.000Z'), 'zh')
    const first = report.sections[1].evidenceIds?.[0] ?? ''
    expect(first).not.toBe('')
    expect(findSectionByEvidence(report, first)).toBeGreaterThanOrEqual(0)
    expect(findSectionByEvidence(report, 'no-such-evidence')).toBe(-1)
  })
})
