import { countDataModes } from './evidence'
import { categoryLabel, cityLabel, dataModeLabel, pick, stepLabel, taskTypeLabel, verdictLabel } from './labels'
import { translate } from '@/i18n/translate'
import type { BatchOutcome, DataMode, LocaleLike, ReportModel, SiteEvaluation, SiteTask } from './types'

type Locale = 'zh' | 'en'
function loc(value: LocaleLike): Locale {
  return value === 'en' ? 'en' : 'zh'
}

export const REPORT_VERSION = 'mwp-0.1'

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
      evidenceIds: [],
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
        translate(locale, 'domain.report.override'),
      ],
      evidenceIds: [],
    },
    {
      title: translate(locale, 'domain.report.section5'),
      paragraphs:
        unroutedNotes.length > 0
          ? unroutedNotes.map((note) => translate(locale, 'domain.report.unrouted', { note }))
          : [translate(locale, 'domain.report.noUnrouted')],
      evidenceIds: [],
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

/** 硬门槛步骤的证据 id（P1-4 锚定索引）：只做定位，不参与判定。 */
function hardEvidenceIds(task: SiteTask): string[] {
  const ids: string[] = []
  for (const candidate of task.candidates) {
    for (const step of candidate.steps) {
      if (step.gate !== 'hard') continue
      for (const evidence of step.evidence) ids.push(evidence.id)
    }
  }
  return ids
}

/** 反向锚定：证据 id → 报告段落下标（找不到返回 -1）。 */
export function findSectionByEvidence(report: ReportModel, evidenceId: string): number {
  return report.sections.findIndex((section) => (section.evidenceIds ?? []).includes(evidenceId))
}
