import { describe, expect, it } from 'vitest'
import { DEMO_AS_OF } from '@/domain/site/constants'
import { evaluateSite } from '@/domain/site/evaluate-site'
import { demoTaskView, confidenceText, stepText } from '@/demo/site'

describe('演示判定适配层', () => {
  it('三候选判定固定为 go / supplement / drop，且与同刻 evaluateSite 一致', () => {
    const view = demoTaskView()
    expect(view.candidates.map((item) => item.candidate.id)).toEqual(['site-a', 'site-b', 'site-c'])
    expect(view.candidates.map((item) => item.evaluation.verdict)).toEqual(['go', 'supplement', 'drop'])

    for (const item of view.candidates) {
      expect(item.evaluation).toEqual(evaluateSite(item.candidate, new Date(DEMO_AS_OF)))
    }
  })

  it('演示时钟就是 DEMO_AS_OF，不跟真实日期漂移', () => {
    expect(DEMO_AS_OF).toBe('2026-12-03T17:25:57.226Z')
    expect(new Date(DEMO_AS_OF).toISOString()).toBe(DEMO_AS_OF)
  })

  it('详情字段来自 domain：C 铺卡竞争硬门槛，B 铺缺竞争证据', () => {
    const view = demoTaskView()
    const siteB = view.candidates.find((item) => item.candidate.id === 'site-b')
    const siteC = view.candidates.find((item) => item.candidate.id === 'site-c')
    expect(siteC?.evaluation.blockers).toEqual(['competition'])
    expect(siteB?.evaluation.missing).toEqual(['competition'])
    expect(stepText(['competition'])).toBe('竞争')
    expect(stepText([])).toBe('无')
    expect(confidenceText('high')).toBe('高')
  })
})
