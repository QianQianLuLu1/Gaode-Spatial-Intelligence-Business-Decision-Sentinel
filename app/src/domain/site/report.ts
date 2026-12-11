import { countDataModes } from './evidence'
import { categoryLabel, cityLabel, dataModeLabel, pick, stepLabel, taskTypeLabel, verdictLabel } from './labels'
import { translate } from '@/i18n/translate'
import type {
  BatchOutcome,
  DataMode,
  Evidence,
  LocaleLike,
  ReportChip,
  ReportModel,
  SiteEvaluation,
  SiteTask,
} from './types'

type Locale = 'zh' | 'en'
function loc(value: LocaleLike): Locale {
  return value === 'en' ? 'en' : 'zh'
}

/** 报告版本：每段带数据模式/时间戳与缺口补证后升版，旧 PDF 才能与新版区分归档。 */
export const REPORT_VERSION = 'mwp-0.2'

/** 「弱档优先」的展示顺序：同段混多档时按最弱的一档标，避免把冻结样例说成实时。 */
const MODE_ORDER: readonly DataMode[] = ['frozen-sample', 'unreachable', 'cached', 'realtime']

/** 单段数据口径：证据里最弱的一档 + 最新取数时刻（无证据则缺省，界面显示「未附带证据」）。 */
function sectionFacts(evidence: Evidence[]): { dataMode?: DataMode; asOf?: string | null } {
  if (evidence.length === 0) return {}
  const modes = new Set(evidence.map((item) => item.dataMode))
  const dataMode = MODE_ORDER.find((mode) => modes.has(mode))
  let asOf: string | null = null
  for (const item of evidence) {
    if (!item.asOf) continue
    const time = new Date(item.asOf).getTime()
    if (!Number.isFinite(time)) continue
    if (asOf === null || time > new Date(asOf).getTime()) asOf = item.asOf
  }
  return { ...(dataMode ? { dataMode } : {}), asOf }
}

/**
 * 证据 chip：中文界面优先显示 POI 名（用户认得店名，不认 ev-xxx 编号），
 * 英文界面回落到证据自己的 `labelEn` —— 店名属第三方专有名词，须保留源语言，
 * 不能机翻，也不能让英文界面里冒出中文。跳转目标始终是证据 id。
 */
function chipsOf(evidence: Evidence[], locale: Locale, max = 8): ReportChip[] {
  const chips: ReportChip[] = []
  for (const item of evidence) {
    if (chips.length >= max) break
    const poi = item.pois?.[0]?.name
    const label = pick(item.label, item.labelEn, locale)
    chips.push({
      label,
      ...(item.labelEn ? { labelEn: item.labelEn } : {}),
      evidenceId: item.id,
      ...(poi && locale !== 'en' ? { poi } : {}),
    })
  }
  return chips
}

function nextActions(task: SiteTask, evaluations: Record<string, SiteEvaluation>, locale: Locale): string[] {
  const actions: string[] = []
  for (const candidate of task.candidates) {
    const ev = evaluations[candidate.id]
    if (!ev) continue
    const name = pick(candidate.name, candidate.nameEn, locale)
    if (ev.verdict === 'go') {
      actions.push(translate(locale, 'domain.report.actionGo', { name, count: ev.conditions.length }))
    } else if (ev.verdict === 'supplement') {
      const steps =
        ev.missing.length > 0
          ? ev.missing.map((id) => stepLabel(id, locale)).join(translate(locale, 'domain.listSeparator'))
          : translate(locale, 'domain.report.actionSupplementFallback')
      actions.push(translate(locale, 'domain.report.actionSupplement', { name, steps }))
    } else {
      actions.push(translate(locale, 'domain.report.actionDrop', { name }))
    }
  }
  return actions
}

export function buildReport(
  task: SiteTask,
  evaluations: Record<string, SiteEvaluation>,
  batch: BatchOutcome,
  unroutedNotes: string[] = [],
  now: Date = new Date(),
  localeInput: LocaleLike = 'zh',
): ReportModel {
  const locale = loc(localeInput)
  const allSteps = task.candidates.flatMap((candidate) => candidate.steps)
  const counts = countDataModes(allSteps)
  const demoWatermark = counts['frozen-sample'] > 0

  const modeText =
    (Object.keys(counts) as DataMode[])
      .filter((mode) => counts[mode] > 0)
      .map((mode) => `${dataModeLabel(mode, locale)} ${counts[mode]}`)
      .join(' · ') || translate(locale, 'domain.report.noEvidence')

  const sections = [
    {
      title: translate(locale, 'domain.report.section1'),
      paragraphs: [
        translate(locale, 'domain.report.taskLine', {
          name: pick(task.name, task.nameEn, locale),
          brand: task.brand || translate(locale, 'domain.report.brandEmpty'),
          city: cityLabel(task.city, locale),
          category: categoryLabel(task.category, locale),
          type: taskTypeLabel(task.taskType, locale),
        }),
        translate(locale, 'domain.report.candidatesLine', {
          items: task.candidates
            .map((candidate) =>
              translate(locale, 'domain.report.candidateItem', {
                name: pick(candidate.name, candidate.nameEn, locale),
                address: pick(candidate.address, candidate.addressEn, locale),
              }),
            )
            .join(translate(locale, 'domain.semicolon')),
        }),
        translate(locale, 'domain.report.modeLine', { modes: modeText }),
      ],
      evidenceIds: [] as string[],
      ...sectionFacts([]),
    },
    {
      title: translate(locale, 'domain.report.section2'),
      paragraphs: task.candidates.map((candidate) => {
        const ev = evaluations[candidate.id]
        const name = pick(candidate.name, candidate.nameEn, locale)
        if (!ev) return translate(locale, 'domain.report.pending', { name })
        return translate(locale, 'domain.report.verdictLine', {
          name,
          verdict: verdictLabel(ev.verdict, locale),
          confidence: locale === 'en' ? translate('en', `domain.confidence.${ev.confidence}`) : ev.confidence,
          headline: pick(ev.headline, ev.headlineEn, locale),
        })
      }),
      evidenceIds: hardEvidenceIds(task),
      ...sectionFacts(hardEvidence(task)),
      chips: chipsOf(hardEvidence(task), locale),
    },
    {
      title: translate(locale, 'domain.report.section3'),
      paragraphs: task.candidates.flatMap((candidate) =>
        candidate.steps
          .filter((step) => step.gate === 'hard')
          .map((step) =>
            translate(locale, 'domain.report.gateLine', {
              name: pick(candidate.name, candidate.nameEn, locale),
              step: pick(step.label, step.labelEn, locale),
              summary: pick(step.summary, step.summaryEn, locale),
              count: step.evidence.length,
            }),
          ),
      ),
      evidenceIds: hardEvidenceIds(task),
      ...sectionFacts(hardEvidence(task)),
      chips: chipsOf(hardEvidence(task), locale),
    },
    {
      title: translate(locale, 'domain.report.section4'),
      paragraphs: [
        ...task.candidates.flatMap((candidate) => {
          const ev = evaluations[candidate.id]
          if (!ev) return []
          const parts: string[] = []
          if (ev.missing.length > 0) {
            parts.push(
              translate(locale, 'domain.report.missing', {
                steps: ev.missing.map((id) => stepLabel(id, locale)).join(translate(locale, 'domain.listSeparator')),
              }),
            )
          }
          const conditions = pickList(ev.conditions, ev.conditionsEn, locale)
          if (conditions.length > 0) {
            parts.push(
              translate(locale, 'domain.report.conditions', {
                conditions: conditions.join(translate(locale, 'domain.semicolon')),
              }),
            )
          }
          return parts.length > 0
            ? [`${pick(candidate.name, candidate.nameEn, locale)}${translate(locale, 'domain.colon')}${parts.join(translate(locale, 'domain.semicolon'))}`]
            : []
        }),
        ...gapLines(task, locale),
        translate(locale, 'domain.report.override'),
      ],
      evidenceIds: [] as string[],
      ...sectionFacts([]),
      /* 缺口段：每个 unknown 步骤单独一行「不可达 + 原因 + 补证」，让报告本身能指导下一轮采集。 */
      chips: [],
    },
    {
      title: translate(locale, 'domain.report.section5'),
      paragraphs:
        unroutedNotes.length > 0
          ? unroutedNotes.map((note) => translate(locale, 'domain.report.unrouted', { note }))
          : [translate(locale, 'domain.report.noUnrouted')],
      evidenceIds: [],
      ...sectionFacts([]),
    },
    {
      title: translate(locale, 'domain.report.section6'),
      paragraphs: [pick(batch.detail, batch.detailEn, locale), ...nextActions(task, evaluations, locale)],
      evidenceIds: [],
    },
  ]

  return {
    reportVersion: REPORT_VERSION,
    generatedAt: now.toISOString(),
    locale,
    taskName: pick(task.name, task.nameEn, locale),
    cityLabel: cityLabel(task.city, locale),
    categoryLabel: categoryLabel(task.category, locale),
    taskTypeLabel: taskTypeLabel(task.taskType, locale),
    dataModeSummary: counts,
    sections,
    demoWatermark,
  }
}

function pickList(zh: string[], en: string[] | undefined, locale: Locale): string[] {
  if (locale === 'en' && en && en.length > 0) return en
  return zh
}

function hardEvidence(task: SiteTask): Evidence[] {
  const list: Evidence[] = []
  for (const candidate of task.candidates) {
    for (const step of candidate.steps) {
      if (step.gate !== 'hard') continue
      list.push(...step.evidence)
    }
  }
  return list
}

/** 硬门槛步骤的证据 id（P1-4 锚定索引）：只做定位，不参与判定。 */
function hardEvidenceIds(task: SiteTask): string[] {
  return hardEvidence(task).map((evidence) => evidence.id)
}

/**
 * 缺口行：状态为 unknown 的步骤逐条写「不可达 + 原因 + 补证方法」。
 * 原因取自 blocker（最具体），没有 blocker 时退回该步摘要；补证方法按步骤固定，
 * 因为这一步失败时几乎总是同一类数据没拿到（例如锚点失败＝地址没解析出来）。
 */
function gapLines(task: SiteTask, locale: Locale): string[] {
  const lines: string[] = []
  for (const candidate of task.candidates) {
    for (const step of candidate.steps) {
      if (step.status !== 'unknown') continue
      lines.push(
        translate(locale, 'domain.report.gapLine', {
          name: pick(candidate.name, candidate.nameEn, locale),
          step: pick(step.label, step.labelEn, locale),
          reason: pick(step.blocker ?? step.summary, step.blockerEn ?? step.summaryEn, locale),
          hint: translate(locale, `domain.report.gapHint.${step.id}`),
        }),
      )
    }
  }
  return lines.length > 0 ? lines : [translate(locale, 'domain.report.noGap')]
}

/** 反向锚定：证据 id → 报告段落下标（找不到返回 -1）。 */
export function findSectionByEvidence(report: ReportModel, evidenceId: string): number {
  return report.sections.findIndex((section) => (section.evidenceIds ?? []).includes(evidenceId))
}
