import { describe, it, expect } from 'vitest'
import { calibrate, validateSamples, type CalibrationSample } from '@/domain/site/calibration'

describe('阈值回测：样本校验', () => {
  it('接受 0 与 20 边界值、两类受控品类，并标记触顶', () => {
    const { samples, errors } = validateSamples([
      { shop: '空铺', category: 'coffee', count: 0 },
      { shop: '触顶铺', category: 'tea', count: 20, capped: true },
    ])
    expect(errors).toEqual([])
    expect(samples).toHaveLength(2)
    expect(samples[1].count).toBe(20)
  })

  it('拒绝越界 / 非整数 / 非法品类 / 空店名，并给出行号', () => {
    const { errors } = validateSamples([
      { shop: '越界', category: 'coffee', count: 21 },
      { shop: '负数', category: 'coffee', count: -1 },
      { shop: '小数', category: 'coffee', count: 1.5 },
      { shop: '品类错', category: 'bakery', count: 5 },
      { shop: '', category: 'tea', count: 5 },
      { shop: 'ok', category: 'tea', count: 5 },
    ])
    expect(errors).toHaveLength(5)
    expect(errors[0]).toContain('#1')
    expect(errors[3]).toContain('bakery')
  })
})

describe('阈值回测：敏感性表', () => {
  const samples: CalibrationSample[] = [
    { shop: 'a', category: 'coffee', count: 3 },
    { shop: 'b', category: 'coffee', count: 8 },
    { shop: 'c', category: 'coffee', count: 12 },
  ]

  it('逐阈值给出 pass / fail，翻转点落在样本计数上', () => {
    const result = calibrate(samples)
    expect(result.sampleSize).toBe(3)
    expect(result.flips).toEqual([3, 8, 12])
    const row12 = result.rows.find((row) => row.threshold === 12)
    expect(row12).toMatchObject({ threshold: 12, pass: 3, fail: 0 })
    const row7 = result.rows.find((row) => row.threshold === 7)
    expect(row7).toMatchObject({ threshold: 7, pass: 1, fail: 2 })
  })

  it('全部触顶样本无区分度，不给建议区间', () => {
    const result = calibrate([
      { shop: 'a', category: 'coffee', count: 20, capped: true },
      { shop: 'b', category: 'coffee', count: 20, capped: true },
    ])
    expect(result.cappedCount).toBe(2)
    expect(result.recommended).toBeNull()
    expect(result.verdict).toContain('无区分度')
  })

  it('空样本返回 no-samples，不崩、不编造区间', () => {
    const result = calibrate([])
    expect(result.sampleSize).toBe(0)
    expect(result.rows).toEqual([])
    expect(result.recommended).toBeNull()
    expect(result.verdict).toBe('no-samples')
  })

  it('fail 比例落到 30%–60% 时给出建议区间', () => {
    const result = calibrate([
      { shop: 'a', category: 'coffee', count: 4 },
      { shop: 'b', category: 'coffee', count: 6 },
      { shop: 'c', category: 'coffee', count: 10 },
      { shop: 'd', category: 'coffee', count: 14 },
    ])
    expect(result.recommended).not.toBeNull()
    expect(result.recommended!.min).toBeGreaterThanOrEqual(6)
    expect(result.recommended!.max).toBeLessThanOrEqual(13)
    expect(result.verdict).toContain('建议')
  })
})
