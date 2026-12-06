import { describe, expect, it } from 'vitest'
import { DEMO_AS_OF } from '@/domain/site/constants'
import { demoTask, normalizeDemoClock } from '@/domain/site/fixtures'
import { evaluateTask, evaluationClock } from '@/domain/site/task-clock'
import { demoTaskView } from '@/demo/site'

describe('跨视图结论硬校验', () => {
  it('演示视图与工作台 evaluateTask 对三候选给出同一结论', () => {
    const view = demoTaskView()
    const workbench = evaluateTask(demoTask())
    expect(view.candidates.map((item) => item.evaluation.verdict)).toEqual(['go', 'supplement', 'drop'])
    expect(view.verdicts).toEqual(Object.fromEntries(
      Object.entries(workbench).map(([id, evaluation]) => [id, evaluation.verdict]),
    ))
  })

  it('演示任务的判定时钟固定为 DEMO_AS_OF', () => {
    expect(evaluationClock(demoTask()).toISOString()).toBe(DEMO_AS_OF)
  })

  it('模拟 2026-12-20：任务 asOf 覆盖实时 now，三档结论不漂移', () => {
    const future = evaluateTask(demoTask(), new Date('2026-12-20T00:00:00.000Z'))
    expect(['site-a', 'site-b', 'site-c'].map((id) => future[id].verdict)).toEqual([
      'go',
      'supplement',
      'drop',
    ])
  })

  it('真实任务不冻结；asOf 非法时回退传入的 now', () => {
    const real = { ...demoTask(), id: 'user-task', asOf: undefined }
    const now = new Date('2026-12-20T00:00:00.000Z')
    expect(evaluationClock(real, now).toISOString()).toBe(now.toISOString())
    expect(normalizeDemoClock(real).asOf).toBeUndefined()

    const legacy = { ...demoTask(), asOf: undefined }
    expect(normalizeDemoClock(legacy).asOf).toBe(DEMO_AS_OF)

    const broken = { ...demoTask(), asOf: 'not-a-date' }
    expect(evaluationClock(broken, now).toISOString()).toBe(now.toISOString())
  })
})
