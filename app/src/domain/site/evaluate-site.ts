import { CONFIDENCE_RULES, STEP_LABEL } from './constants'
import { evidenceCoverage, newestAsOf, proxyRatio } from './evidence'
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
  for (const step of candidate.steps) {
    if (step.status === 'warn') conditions.push(`${step.label}为有条件通过`)
  }
  if (confidence === 'medium') conditions.push('置信度为中，报告需列明补证项')

  if (blockers.length > 0) {
    return {
      verdict: 'drop',
      confidence,
      coverage,
      proxyRatio: proxy,
      blockers,
      missing,
      conditions,
      headline: `放弃：${blockers.map((id) => STEP_LABEL[id]).join('、')}不通过`,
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
      headline: `补证后再判：${missing.length} 项缺口`,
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
      conditions: [...conditions, '置信度过低，先补数据再判断'],
      headline: '补证后再判：置信度过低',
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
    headline: conditions.length > 0 ? '可进入谈判（附条件）' : '可进入谈判',
  }
}
