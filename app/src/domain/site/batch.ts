import type { BatchOutcome, CandidateSite, SiteEvaluation } from './types'

export interface CandidateEvaluation {
  candidate: CandidateSite
  evaluation: SiteEvaluation
}

function portfolioScore(candidate: CandidateSite, evaluation: SiteEvaluation): number {
  const passed = candidate.steps.filter((step) => step.status === 'pass').length
  const warned = candidate.steps.filter((step) => step.status === 'warn').length
  const rentPenalty = candidate.rent === null ? 0 : Math.min(candidate.rent / 1_000, 20)
  return passed * 20 + warned * 8 + evaluation.coverage * 20 - rentPenalty
}

/**
 * 批次出口：不做「矮子里拔将军」。
 * 全放弃 → 整批不成立；全补证 → 补证清单；全低置信 → 暂停；全可开 → 组合优先级；其余逐点。
 */
export function evaluateBatch(items: CandidateEvaluation[]): BatchOutcome {
  if (items.length === 0) {
    return { kind: 'mixed', headline: '无候选点', detail: '至少添加一个候选点后再判定' }
  }

  const verdicts = items.map((item) => item.evaluation.verdict)

  if (verdicts.every((verdict) => verdict === 'drop')) {
    return {
      kind: 'batch_invalid',
      headline: '整批不成立',
      detail: '所有候选点都存在硬门槛不通过；不要从失败项里选「相对最好」，应换址重做。',
    }
  }

  if (verdicts.every((verdict) => verdict === 'supplement')) {
    const allLow = items.every((item) => item.evaluation.confidence === 'low')
    if (allLow) {
      return {
        kind: 'batch_insufficient',
        headline: '暂停判断',
        detail: '所有候选点置信度过低；先补数据，再做组合选择。',
      }
    }
    return {
      kind: 'batch_supplement',
      headline: '整批待补证',
      detail: '所有候选点都需要补证；按缺口清单逐项收集后再判。',
    }
  }

  if (verdicts.every((verdict) => verdict === 'go')) {
    const ranked = items
      .map(({ candidate, evaluation }) => ({
        id: candidate.id,
        name: candidate.name,
        score: Number(portfolioScore(candidate, evaluation).toFixed(1)),
      }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    return {
      kind: 'portfolio',
      headline: '全部可开，按组合优先级取舍',
      detail: `按硬门槛通过数、证据覆盖率与租金成本排序；首选「${ranked[0].name}」。`,
      ranked,
    }
  }

  return {
    kind: 'mixed',
    headline: '逐点处理',
    detail: '存在不同结论；按每个点的「开/补/弃」分别执行，不做整批捆绑。',
  }
}
