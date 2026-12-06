import { evaluateSite } from './evaluate-site'
import type { SiteEvaluation, SiteTask } from './types'

/** 任务若声明了 asOf（演示任务），判定一律按该时刻；非法值回退实时，不产生 Invalid Date。 */
export function evaluationClock(task: SiteTask, now: Date = new Date()): Date {
  if (!task.asOf) return now
  const parsed = Date.parse(task.asOf)
  return Number.isFinite(parsed) ? new Date(parsed) : now
}

/** 工作台、任务列表、报告、演示页共用的判定入口：同一任务永远只有一套结论。 */
export function evaluateTask(task: SiteTask, now: Date = new Date()): Record<string, SiteEvaluation> {
  if (!Array.isArray(task.candidates) || task.candidates.length === 0) return {}
  const clock = evaluationClock(task, now)
  return Object.fromEntries(
    task.candidates.map((candidate) => [candidate.id, evaluateSite(candidate, clock)]),
  )
}
