import { describe, expect, it } from 'vitest'
import { demoTask } from '@/domain/site/fixtures'
import { evaluateSite } from '@/domain/site/evaluate-site'
import { evaluateBatch } from '@/domain/site/batch'
import { buildReport } from '@/domain/site/report'
import { validateCost } from '@/domain/site/cost'
import { DEMO_NOW } from '@/demo/site'
import { pick, stepLabel } from '@/domain/site/labels'

const CJK = /[\u4e00-\u9fff]/

function evaluationsOf(task: ReturnType<typeof demoTask>) {
  return Object.fromEntries(
    task.candidates.map((candidate) => [candidate.id, evaluateSite(candidate, DEMO_NOW)]),
  )
}

describe('bilingual domain data', () => {
  it('演示任务三候选的英文名、地址、步骤摘要与证据标签齐全', () => {
    const task = demoTask()
    expect(task.nameEn).toBeTruthy()
    for (const candidate of task.candidates) {
      expect(candidate.nameEn).toBeTruthy()
      expect(candidate.addressEn).toBeTruthy()
      for (const step of candidate.steps) {
        expect(step.labelEn).toBeTruthy()
        expect(step.summaryEn).toBeTruthy()
        for (const ev of step.evidence) {
          expect(ev.labelEn).toBeTruthy()
          expect(ev.sourceEn).toBeTruthy()
          expect(ev.noteEn).toBeTruthy()
        }
      }
    }
  })

  it('英文判定 headline / conditions 无中文', () => {
    const ev = evaluateSite(demoTask().candidates[2], DEMO_NOW)
    expect(ev.verdict).toBe('drop')
    expect(ev.headlineEn).toBe('Drop: Competition failed')
    expect(ev.headlineEn && CJK.test(ev.headlineEn)).toBe(false)
    expect((ev.conditionsEn ?? []).some((item) => CJK.test(item))).toBe(false)
  })

  it('英文报告六段无中文，标题与中文版一一对应', () => {
    const task = demoTask()
    const evaluations = evaluationsOf(task)
    const batch = evaluateBatch(
      task.candidates.map((candidate) => ({ candidate, evaluation: evaluations[candidate.id] })),
    )
    const zhReport = buildReport(task, evaluations, batch, [], DEMO_NOW, 'zh')
    const enReport = buildReport(task, evaluations, batch, [], DEMO_NOW, 'en')

    expect(enReport.locale).toBe('en')
    expect(enReport.sections).toHaveLength(6)
    expect(zhReport.sections).toHaveLength(6)
    expect(enReport.sections[0].title).toBe('1. Task and candidates')
    expect(enReport.sections.map((section) => section.title)).toEqual([
      '1. Task and candidates',
      '2. Verdicts for the three candidates',
      '3. Hard-gate basis',
      '4. Evidence gaps, disagreements and overrides',
      '5. Inputs outside the automated route',
      '6. Next actions',
    ])
    for (const section of enReport.sections) {
      for (const paragraph of section.paragraphs) {
        expect(CJK.test(`${section.title}${paragraph}`), paragraph).toBe(false)
      }
    }
  })

  it('中文报告保留原有章节与判定措辞', () => {
    const task = demoTask()
    const evaluations = evaluationsOf(task)
    const batch = evaluateBatch(
      task.candidates.map((candidate) => ({ candidate, evaluation: evaluations[candidate.id] })),
    )
    const report = buildReport(task, evaluations, batch, [], DEMO_NOW, 'zh')
    expect(report.sections[0].title).toBe('一、任务与候选')
    expect(report.sections[1].paragraphs[0]).toContain('置信度 high')
    expect(report.sections[3].title).toBe('四、缺证、分歧与 override')
    expect(report.sections[5].paragraphs[0]).toBe(batch.detail)
  })

  it('旧任务缺英文字段时按字段回退中文，不出现空串', () => {
    const task = demoTask()
    const legacy = {
      ...task,
      nameEn: undefined,
      candidates: task.candidates.map((candidate) => ({
        ...candidate,
        nameEn: undefined,
        addressEn: undefined,
        steps: candidate.steps.map((step) => ({
          ...step,
          labelEn: undefined,
          summaryEn: undefined,
          evidence: step.evidence.map((ev) => ({ ...ev, labelEn: undefined, sourceEn: undefined })),
        })),
      })),
    }
    expect(pick(legacy.name, legacy.nameEn, 'en')).toBe(task.name)
    expect(pick(legacy.candidates[0].name, legacy.candidates[0].nameEn, 'en')).toBe(task.candidates[0].name)
    expect(stepLabel('competition', 'en')).toBe('Competition')
  })

  it('成本校验英文错误可读，中文输出不变', () => {
    const en = validateCost({ rent: -1, area: 'abc', leaseYears: 1.5 }, 'en')
    const zh = validateCost({ rent: -1, area: 'abc', leaseYears: 1.5 }, 'zh')
    expect(en.errors.map((item) => item.message)).toEqual([
      'Rent must be between 0 and 200000 CNY/month',
      'Area must be a number',
      'Lease term must be an integer',
    ])
    expect(zh.errors.map((item) => item.message)).toEqual([
      '租金需在 0–200000 元/月',
      '面积必须是数字',
      '租期必须是整数',
    ])
  })

  it('英文批次结论与排序候选名同语言', () => {
    const task = demoTask()
    const evaluations = evaluationsOf(task)
    const batch = evaluateBatch(
      task.candidates.map((candidate) => ({ candidate, evaluation: evaluations[candidate.id] })),
    )
    expect(batch.kind).toBe('mixed')
    expect(batch.headlineEn).toBe('Handle site by site')
    expect(batch.detailEn).toBe("Verdicts differ. Execute each site's proceed/supplement/drop separately; no batch bundling.")
    expect(batch.detailEn && CJK.test(batch.detailEn)).toBe(false)
  })
})
