import { CONFIDENCE_RULES } from './constants'
import { evidenceCoverage, newestAsOf, proxyRatio } from './evidence'
import { joinSteps, pick } from './labels'
import { translate } from '@/i18n/translate'
import type { CandidateSite, Confidence, SiteEvaluation, StepId } from './types'

function confidenceOf(candidate: CandidateSite, now: Date): {
  confidence: Confidence
  coverage: number
  proxy: number
} {
  const coverage = evidenceCoverage(candidate.steps)
  const proxy = proxyRatio(candidate.steps)
  const newest = newestAsOf(candidate.steps)
  const fresh = newest
    ? now.getTime() - Date.parse(newest) <= CONFIDENCE_RULES.freshnessDays * 86_400_000
    : false
  const misses = [
    coverage < CONFIDENCE_RULES.minCoverage,
    proxy > CONFIDENCE_RULES.maxProxyRatio,
    !fresh,
    /* 计数未穷尽时 count 只是下界：不能拿它当「达标/不达标」的精确依据。 */
    candidate.steps.some((step) => step.gate === 'hard' && step.truncated === true),
  ].filter(Boolean).length
  const confidence: Confidence = misses === 0 ? 'high' : misses === 1 ? 'medium' : 'low'
  return { confidence, coverage, proxy }
}

/**
 * 单点判定，严格按序短路：
 * 硬门槛 fail → drop；硬门槛 unknown → supplement；成本缺失 → supplement；
 * 低置信 → supplement；其余 go（warn 写入 conditions）。
 */
export function evaluateSite(candidate: CandidateSite, now: Date = new Date()): SiteEvaluation {
  const hardSteps = candidate.steps.filter((step) => step.gate === 'hard')
  const blockers = hardSteps.filter((step) => step.status === 'fail').map((step) => step.id)
  const unknownHard = hardSteps.filter((step) => step.status === 'unknown').map((step) => step.id)
  const costMissing =
    candidate.rent === null || candidate.area === null || candidate.leaseYears === null

  const { confidence, coverage, proxy } = confidenceOf(candidate, now)
  const missing: StepId[] = [...unknownHard]
  if (costMissing) missing.push('cost')

  const conditions: string[] = []
  const conditionsEn: string[] = []
  for (const step of candidate.steps) {
    if (step.status === 'warn') {
      conditions.push(
        translate('zh', 'domain.evaluate.condition', {
          step: pick(step.label, step.labelEn, 'zh'),
        }),
      )
      conditionsEn.push(
        translate('en', 'domain.evaluate.condition', {
          step: pick(step.label, step.labelEn, 'en'),
        }),
      )
    }
  }
  if (confidence === 'medium') {
    conditions.push(translate('zh', 'domain.evaluate.mediumConfidence'))
    conditionsEn.push(translate('en', 'domain.evaluate.mediumConfidence'))
  }

  if (blockers.length > 0) {
    return {
      verdict: 'drop',
      confidence,
      coverage,
      proxyRatio: proxy,
      blockers,
      missing,
      conditions,
      conditionsEn,
      headline: translate('zh', 'domain.evaluate.dropHeadline', { steps: joinSteps(blockers, 'zh') }),
      headlineEn: translate('en', 'domain.evaluate.dropHeadline', { steps: joinSteps(blockers, 'en') }),
    }
  }

  if (missing.length > 0) {
    return {
      verdict: 'supplement',
      confidence,
      coverage,
      proxyRatio: proxy,
      blockers: [],
      missing,
      conditions,
      conditionsEn,
      headline: translate('zh', 'domain.evaluate.supplementGaps', { count: missing.length }),
      headlineEn: translate('en', 'domain.evaluate.supplementGaps', { count: missing.length }),
    }
  }

  if (confidence === 'low') {
    return {
      verdict: 'supplement',
      confidence,
      coverage,
      proxyRatio: proxy,
      blockers: [],
      missing: [],
      conditions: [...conditions, translate('zh', 'domain.evaluate.lowConfidence')],
      conditionsEn: [...conditionsEn, translate('en', 'domain.evaluate.lowConfidence')],
      headline: translate('zh', 'domain.evaluate.supplementLow'),
      headlineEn: translate('en', 'domain.evaluate.supplementLow'),
    }
  }

  return {
    verdict: 'go',
    confidence,
    coverage,
    proxyRatio: proxy,
    blockers: [],
    missing: [],
    conditions,
    conditionsEn,
    headline: translate('zh', conditions.length > 0 ? 'domain.evaluate.goConditions' : 'domain.evaluate.go'),
    headlineEn: translate('en', conditionsEn.length > 0 ? 'domain.evaluate.goConditions' : 'domain.evaluate.go'),
  }
}
