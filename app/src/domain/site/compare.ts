import type {
  CandidateSite,
  Confidence,
  SiteEvaluation,
  StepResult,
  Verdict,
} from './types'

/**
 * 多候选对比行：只取客观测量值（POI 数量、覆盖度、代理比、成本），
 * 不合成总分——分数不能覆盖硬门槛，对比视图只呈现差异，不替代判定。
 */
export interface CompareRow {
  id: string
  name: string
  nameEn?: string
  verdict: Verdict
  confidence: Confidence
  /** 硬门槛直接证据覆盖率（0–1，来自 evaluateSite）。 */
  coverage: number
  /** 代理证据占比（0–1，来自 evaluateSite）。 */
  proxyRatio: number
  /** 1,000 m 内同类门店数（competition 证据 POI 数，与判定 count 同源）；无 POI 摘要为 null。 */
  competitorCount: number | null
  /** 1,000 m 内商场数（trade_area 证据 POI 数）；无 POI 摘要为 null。 */
  mallCount: number | null
  rent: number | null
  area: number | null
  leaseYears: number | null
  /** 硬门槛步骤状态点（并排展示用）。 */
  hardSteps: Array<Pick<StepResult, 'id' | 'label' | 'labelEn' | 'status'>>
}

/** 从某步骤的证据里取 POI 数量：与 poiCount 同源（pois.length），无摘要返回 null，不补 0。 */
function poiCountOf(candidate: CandidateSite, stepId: StepResult['id']): number | null {
  const step = candidate.steps.find((item) => item.id === stepId)
  if (!step) return null
  for (const evidence of step.evidence) {
    if (evidence.pois && evidence.pois.length > 0) return evidence.pois.length
  }
  return null
}

export function buildCompareRows(
  candidates: CandidateSite[],
  evaluations: Record<string, SiteEvaluation>,
): CompareRow[] {
  return candidates.map((candidate) => {
    const evaluation = evaluations[candidate.id]
    return {
      id: candidate.id,
      name: candidate.name,
      nameEn: candidate.nameEn,
      verdict: evaluation?.verdict ?? 'supplement',
      confidence: evaluation?.confidence ?? 'low',
      coverage: evaluation?.coverage ?? 0,
      proxyRatio: evaluation?.proxyRatio ?? 0,
      competitorCount: poiCountOf(candidate, 'competition'),
      mallCount: poiCountOf(candidate, 'trade_area'),
      rent: candidate.rent,
      area: candidate.area,
      leaseYears: candidate.leaseYears,
      hardSteps: candidate.steps
        .filter((step) => step.gate === 'hard')
        .map((step) => ({ id: step.id, label: step.label, labelEn: step.labelEn, status: step.status })),
    }
  })
}
