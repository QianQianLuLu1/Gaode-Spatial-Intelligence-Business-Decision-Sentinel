import type { BatchOutcome, CandidateSite, SiteEvaluation } from './types'
import { pick } from './labels'
import { translate } from '@/i18n/translate'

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
    return {
      kind: 'mixed',
      headline: translate('zh', 'domain.batch.noCandidates'),
      headlineEn: translate('en', 'domain.batch.noCandidates'),
      detail: translate('zh', 'domain.batch.noCandidatesDetail'),
      detailEn: translate('en', 'domain.batch.noCandidatesDetail'),
    }
  }

  const verdicts = items.map((item) => item.evaluation.verdict)

  if (verdicts.every((verdict) => verdict === 'drop')) {
    return {
      kind: 'batch_invalid',
      headline: translate('zh', 'domain.batch.invalid'),
      headlineEn: translate('en', 'domain.batch.invalid'),
      detail: translate('zh', 'domain.batch.invalidDetail'),
      detailEn: translate('en', 'domain.batch.invalidDetail'),
    }
  }

  if (verdicts.every((verdict) => verdict === 'supplement')) {
    const allLow = items.every((item) => item.evaluation.confidence === 'low')
    if (allLow) {
      return {
        kind: 'batch_insufficient',
        headline: translate('zh', 'domain.batch.pause'),
        headlineEn: translate('en', 'domain.batch.pause'),
        detail: translate('zh', 'domain.batch.pauseDetail'),
        detailEn: translate('en', 'domain.batch.pauseDetail'),
      }
    }
    return {
      kind: 'batch_supplement',
      headline: translate('zh', 'domain.batch.supplement'),
      headlineEn: translate('en', 'domain.batch.supplement'),
      detail: translate('zh', 'domain.batch.supplementDetail'),
      detailEn: translate('en', 'domain.batch.supplementDetail'),
    }
  }

  if (verdicts.every((verdict) => verdict === 'go')) {
    const ranked = items
      .map(({ candidate, evaluation }) => ({
        id: candidate.id,
        name: candidate.name,
        nameEn: pick(candidate.name, candidate.nameEn, 'en'),
        score: Number(portfolioScore(candidate, evaluation).toFixed(1)),
      }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    return {
      kind: 'portfolio',
      headline: translate('zh', 'domain.batch.portfolio'),
      headlineEn: translate('en', 'domain.batch.portfolio'),
      detail: translate('zh', 'domain.batch.portfolioDetail', { name: ranked[0].name }),
      detailEn: translate('en', 'domain.batch.portfolioDetail', {
        name: pick(ranked[0].name, ranked[0].nameEn, 'en'),
      }),
      ranked,
    }
  }

  return {
    kind: 'mixed',
    headline: translate('zh', 'domain.batch.mixed'),
    headlineEn: translate('en', 'domain.batch.mixed'),
    detail: translate('zh', 'domain.batch.mixedDetail'),
    detailEn: translate('en', 'domain.batch.mixedDetail'),
  }
}
