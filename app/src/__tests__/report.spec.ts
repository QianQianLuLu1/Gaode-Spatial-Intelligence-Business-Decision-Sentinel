import { describe, expect, it } from 'vitest'
import { evaluateBatch } from '@/domain/site/batch'
import { evaluateSite } from '@/domain/site/evaluate-site'
import { demoTask } from '@/domain/site/fixtures'
import { buildReport } from '@/domain/site/report'

describe('buildReport', () => {
  it('固定六段且带版本与时间', () => {
    const task = demoTask()
    const evaluations = Object.fromEntries(
      task.candidates.map((candidate) => [candidate.id, evaluateSite(candidate, new Date('2026-12-05T00:00:00.000Z'))]),
    )
    const batch = evaluateBatch(
      task.candidates.map((candidate) => ({ candidate, evaluation: evaluations[candidate.id] })),
    )
    const report = buildReport(task, evaluations, batch, [], new Date('2026-12-05T08:00:00.000Z'))
    expect(report.sections).toHaveLength(6)
    expect(report.reportVersion).toBe('mwp-0.2')
    expect(report.generatedAt).toBe('2026-12-05T08:00:00.000Z')
    expect(report.demoWatermark).toBe(true)
    expect(report.dataModeSummary['frozen-sample']).toBeGreaterThan(0)
  })

  it('报告结论与判定一致', () => {
    const task = demoTask()
    const evaluations = Object.fromEntries(
      task.candidates.map((candidate) => [candidate.id, evaluateSite(candidate, new Date('2026-12-05T00:00:00.000Z'))]),
    )
    const batch = evaluateBatch(
      task.candidates.map((candidate) => ({ candidate, evaluation: evaluations[candidate.id] })),
    )
    const report = buildReport(task, evaluations, batch)
    expect(report.sections[1].paragraphs.join(' ')).toContain('可进入谈判')
    expect(report.sections[1].paragraphs.join(' ')).toContain('补证')
    expect(report.sections[1].paragraphs.join(' ')).toContain('放弃')
  })

  it('未纳输入进入第五段，且不改变结论段', () => {
    const task = demoTask()
    task.unroutedInputs = ['房东口头承诺可外摆', '物业要求 23:00 后断电']
    const evaluations = Object.fromEntries(
      task.candidates.map((candidate) => [candidate.id, evaluateSite(candidate, new Date('2026-12-05T00:00:00.000Z'))]),
    )
    const batch = evaluateBatch(
      task.candidates.map((candidate) => ({ candidate, evaluation: evaluations[candidate.id] })),
    )
    const baseline = buildReport(task, evaluations, batch, [], new Date('2026-12-05T08:00:00.000Z'))
    const report = buildReport(task, evaluations, batch, task.unroutedInputs, new Date('2026-12-05T08:00:00.000Z'))

    expect(report.sections[4].paragraphs).toHaveLength(2)
    expect(report.sections[4].paragraphs.join(' ')).toContain('客户补充（未进入自动路由，未参与判定）：房东口头承诺可外摆')
    expect(report.sections[4].paragraphs.join(' ')).toContain('物业要求 23:00 后断电')
    expect(report.sections[1].paragraphs).toEqual(baseline.sections[1].paragraphs)
    expect(report.sections[5].paragraphs).toEqual(baseline.sections[5].paragraphs)
  })
})

describe('报告证据化（mwp-0.2）', () => {
  function build(task = demoTask()) {
    const evaluations = Object.fromEntries(
      task.candidates.map((candidate) => [candidate.id, evaluateSite(candidate, new Date('2026-12-05T00:00:00.000Z'))]),
    )
    const batch = evaluateBatch(
      task.candidates.map((candidate) => ({ candidate, evaluation: evaluations[candidate.id] })),
    )
    return buildReport(task, evaluations, batch, [], new Date('2026-12-05T08:00:00.000Z'))
  }

  it('结论段与门槛段带口径与时间戳，无证据的段落不伪造', () => {
    const report = build()
    const verdict = report.sections[1]
    expect(verdict.dataMode).toBe('frozen-sample')
    expect(verdict.asOf).toBeTruthy()
    /* 第五段（未纳输入）没有任何证据，不得凭空标实时。 */
    expect(report.sections[4].dataMode).toBeUndefined()
    expect(report.sections[4].asOf).toBeUndefined()
  })

  it('chip 优先显示 POI 名，且跳转仍指向证据 id', () => {
    const report = build()
    const chips = report.sections[2].chips ?? []
    expect(chips.length).toBeGreaterThan(0)
    expect(chips.map((chip) => chip.evidenceId)).toEqual(report.sections[2].evidenceIds?.slice(0, chips.length))
    const withPoi = chips.find((chip) => chip.poi)
    expect(withPoi?.label).toBeTruthy()
  })

  it('英文报告的 chip 不出现中文：回落 labelEn，不显示中文 POI 名', () => {
    const task = demoTask()
    const evaluations = Object.fromEntries(
      task.candidates.map((candidate) => [candidate.id, evaluateSite(candidate, new Date('2026-12-05T00:00:00.000Z'))]),
    )
    const batch = evaluateBatch(
      task.candidates.map((candidate) => ({ candidate, evaluation: evaluations[candidate.id] })),
    )
    const zh = buildReport(task, evaluations, batch, [], new Date('2026-12-05T08:00:00.000Z'), 'zh')
    const en = buildReport(task, evaluations, batch, [], new Date('2026-12-05T08:00:00.000Z'), 'en')
    const zhChips = zh.sections[2].chips ?? []
    const enChips = en.sections[2].chips ?? []

    /* 中文仍优先店名（现状不变），英文不得冒中文，锚点数量与顺序一致。 */
    expect(zhChips.some((chip) => chip.poi)).toBe(true)
    expect(enChips.map((chip) => chip.evidenceId)).toEqual(zhChips.map((chip) => chip.evidenceId))
    for (const chip of enChips) {
      expect(/[\u4e00-\u9fff]/.test(chip.label)).toBe(false)
      expect(chip.poi).toBeUndefined()
      expect(chip.labelEn).toBeTruthy()
    }
  })

  it('缺口段逐条写「不可达 + 原因 + 补证」', () => {
    const task = demoTask()
    const candidate = task.candidates[0]
    const access = candidate.steps.find((step) => step.id === 'access')
    if (!access) throw new Error('demo 候选缺 access 步骤')
    access.status = 'unknown'
    access.blocker = '未配置 Web 服务 Key'
    const report = build(task)
    const gap = report.sections[3].paragraphs.join(' ')
    expect(gap).toContain('数据不可达')
    expect(gap).toContain('未配置 Web 服务 Key')
    expect(gap).toContain('补证')
    expect(gap).toContain('步行入口')
    expect(gap).not.toContain('无不可达步骤')
  })

  it('无缺口时明确写「无不可达步骤」，不留空段', () => {
    const task = demoTask()
    for (const candidate of task.candidates) {
      for (const step of candidate.steps) {
        if (step.status === 'unknown') step.status = 'pass'
      }
    }
    const report = build(task)
    expect(report.sections[3].paragraphs.join(' ')).toContain('无不可达步骤')
  })
})
