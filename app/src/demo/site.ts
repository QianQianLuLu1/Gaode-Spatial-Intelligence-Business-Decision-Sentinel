import { DEMO_AS_OF, STEP_LABEL } from '@/domain/site/constants'
import { demoTask } from '@/domain/site/fixtures'
import { evaluateTask } from '@/domain/site/task-clock'
import type { CandidateSite, Confidence, SiteEvaluation, SiteTask, StepId, Verdict } from '@/domain/site/types'

/** 演示判定固定时钟：与 fixtures 的 frozen-sample 对齐，避免 7 天新鲜度规则让结论随日期漂移。 */
export const DEMO_NOW = new Date(DEMO_AS_OF)

export interface DemoCandidateView {
  candidate: CandidateSite
  evaluation: SiteEvaluation
}

export interface DemoTaskView {
  task: SiteTask
  candidates: DemoCandidateView[]
  verdicts: Record<string, Verdict>
}

export function demoTaskView(): DemoTaskView {
  const task = demoTask()
  if (!Array.isArray(task.candidates) || task.candidates.length === 0) {
    throw new Error('演示任务没有候选')
  }

  const evaluations = evaluateTask(task)
  const candidates = task.candidates.map((candidate) => ({
    candidate,
    evaluation: evaluations[candidate.id],
  }))
  const verdicts: Record<string, Verdict> = {}
  for (const item of candidates) verdicts[item.candidate.id] = item.evaluation.verdict

  return { task, candidates, verdicts }
}

export function confidenceText(confidence: Confidence): string {
  if (confidence === 'high') return '高'
  if (confidence === 'medium') return '中'
  return '低'
}

export function stepText(ids: StepId[]): string {
  return ids.length ? ids.map((id) => STEP_LABEL[id] ?? id).join('、') : '无'
}
