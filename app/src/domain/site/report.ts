import { CATEGORY_LABEL, CITY_LABEL, DATA_MODE_LABEL, STEP_LABEL, TASK_TYPE_LABEL, VERDICT_LABEL } from './constants'
import { countDataModes } from './evidence'
import type { BatchOutcome, DataMode, ReportModel, SiteEvaluation, SiteTask } from './types'

export const REPORT_VERSION = 'mwp-0.1'

function nextActions(task: SiteTask, evaluations: Record<string, SiteEvaluation>): string[] {
  const actions: string[] = []
  for (const candidate of task.candidates) {
    const ev = evaluations[candidate.id]
    if (!ev) continue
    if (ev.verdict === 'go') {
      actions.push(`${candidate.name}：进入租金/合同谈判，保留 ${ev.conditions.length} 项附加条件`)
    } else if (ev.verdict === 'supplement') {
      actions.push(`${candidate.name}：补齐 ${ev.missing.map((id) => STEP_LABEL[id]).join('、') || '置信度证据'}`)
    } else {
      actions.push(`${candidate.name}：放弃，换址重做`)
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
): ReportModel {
  const allSteps = task.candidates.flatMap((candidate) => candidate.steps)
  const counts = countDataModes(allSteps)
  const demoWatermark = counts['frozen-sample'] > 0

  const modeText = (Object.keys(counts) as DataMode[])
    .filter((mode) => counts[mode] > 0)
    .map((mode) => `${DATA_MODE_LABEL[mode]} ${counts[mode]}`)
    .join(' · ') || '无证据'

  const sections = [
    {
      title: '一、任务与候选',
      paragraphs: [
        `任务：${task.name}；品牌：${task.brand || '未填写'}；城市：${CITY_LABEL[task.city]}；品类：${CATEGORY_LABEL[task.category]}；类型：${TASK_TYPE_LABEL[task.taskType]}。`,
        `候选：${task.candidates.map((candidate) => `${candidate.name}（${candidate.address}）`).join('；')}。`,
        `证据数据模式：${modeText}。`,
      ],
    },
    {
      title: '二、三候选结论',
      paragraphs: task.candidates.map((candidate) => {
        const ev = evaluations[candidate.id]
        if (!ev) return `${candidate.name}：尚未判定。`
        return `${candidate.name}：${VERDICT_LABEL[ev.verdict]}；置信度 ${ev.confidence}；${ev.headline}。`
      }),
    },
    {
      title: '三、硬门槛依据',
      paragraphs: task.candidates.flatMap((candidate) =>
        candidate.steps
          .filter((step) => step.gate === 'hard')
          .map(
            (step) =>
              `${candidate.name} · ${step.label}：${step.summary}（证据 ${step.evidence.length} 条）`,
          ),
      ),
    },
    {
      title: '四、缺证、分歧与 override',
      paragraphs: [
        ...task.candidates.flatMap((candidate) => {
          const ev = evaluations[candidate.id]
          if (!ev) return []
          const parts: string[] = []
          if (ev.missing.length > 0) parts.push(`缺口：${ev.missing.map((id) => STEP_LABEL[id]).join('、')}`)
          if (ev.conditions.length > 0) parts.push(`附加条件：${ev.conditions.join('；')}`)
          return parts.length > 0 ? [`${candidate.name}：${parts.join('；')}`] : []
        }),
        '本报告未使用人工 override；如后续 override，必须在此段写明原因与责任人。',
      ],
    },
    {
      title: '五、未纳入链路的输入',
      paragraphs:
        unroutedNotes.length > 0
          ? unroutedNotes.map((note) => `客户补充（未进入自动路由，未参与判定）：${note}`)
          : ['无。所有已填写的输入均已进入路由或成本校验；未填写项按 unknown 处理。'],
    },
    {
      title: '六、下一步动作',
      paragraphs: [batch.detail, ...nextActions(task, evaluations)],
    },
  ]

  return {
    reportVersion: REPORT_VERSION,
    generatedAt: now.toISOString(),
    taskName: task.name,
    cityLabel: CITY_LABEL[task.city],
    categoryLabel: CATEGORY_LABEL[task.category],
    taskTypeLabel: TASK_TYPE_LABEL[task.taskType],
    dataModeSummary: counts,
    sections,
    demoWatermark,
  }
}
