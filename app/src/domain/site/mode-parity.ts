import { evaluateBatch } from './batch'
import { evaluateTask } from './task-clock'
import type { SiteTask } from './types'

/**
 * 两模式一致性指纹（P1-4）：同一任务快照分别在工作台与 `/demo` 各跑一次 `app/src/domain/site`，
 * 比较硬门槛通过/失败、推荐候选与评分的深度相等。
 *
 * 只读取域层输出，绝不反向修改判定；指纹里不含时间与文案，避免语言/时钟造成假漂移。
 */
export interface ParityFingerprint {
  /** 快照指纹：候选 id + 步骤 id/状态 + 证据 id，用来区分「快照不同」与「结论漂移」。 */
  snapshot: string
  /** 硬门槛：`候选|步骤|状态`，排序后逐项比较。 */
  hardGates: string[]
  /** 排序后的评分：`候选|分数`。 */
  ranked: string[]
  /** 每条候选的判定：`候选|verdict`。 */
  verdicts: string[]
}

export type ParityState = 'match' | 'drift' | 'snapshot-differs' | 'unavailable'

export interface ParityResult {
  state: ParityState
  diffs: string[]
  workbench: ParityFingerprint | null
  demo: ParityFingerprint | null
}

export function fingerprint(task: SiteTask): ParityFingerprint {
  const evaluations = evaluateTask(task)
  const ranked = evaluateBatch(
    task.candidates.map((candidate) => ({ candidate, evaluation: evaluations[candidate.id] })),
  ).ranked ?? []

  const snapshot = task.candidates
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((candidate) => {
      const steps = candidate.steps
        .slice()
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((step) => `${step.id}:${step.status}:${step.evidence.map((e) => e.id).sort().join(',')}`)
        .join('/')
      return `${candidate.id}[${steps}]`
    })
    .join('||')

  const hardGates = task.candidates
    .flatMap((candidate) =>
      candidate.steps.filter((step) => step.gate === 'hard').map((step) => `${candidate.id}|${step.id}|${step.status}`),
    )
    .sort()

  const verdicts = task.candidates.map((candidate) => `${candidate.id}|${evaluations[candidate.id]?.verdict ?? 'none'}`).sort()

  return {
    snapshot,
    hardGates,
    ranked: ranked.map((item) => `${item.id}|${item.score}`).sort(),
    verdicts,
  }
}

/** 逐项比较两份指纹；快照不同时优先报「快照不同」，避免把人为改动误报成结论漂移。 */
export function compareParity(workbench: SiteTask | null, demo: SiteTask | null): ParityResult {
  if (!workbench || !demo) {
    return { state: 'unavailable', diffs: [], workbench: null, demo: null }
  }
  const a = fingerprint(workbench)
  const b = fingerprint(demo)
  if (a.snapshot !== b.snapshot) {
    return { state: 'snapshot-differs', diffs: ['snapshot'], workbench: a, demo: b }
  }
  const diffs: string[] = []
  for (const key of ['hardGates', 'ranked', 'verdicts'] as const) {
    const left = a[key].join(';')
    const right = b[key].join(';')
    if (left !== right) diffs.push(key)
  }
  return { state: diffs.length ? 'drift' : 'match', diffs, workbench: a, demo: b }
}
