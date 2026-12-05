import { describe, expect, it } from 'vitest'
import { validateCost } from '@/domain/site/cost'

describe('validateCost', () => {
  it('合法三字段通过', () => {
    const result = validateCost({ rent: 38_000, area: 45, leaseYears: 3 })
    expect(result.ok).toBe(true)
    expect(result.values).toEqual({ rent: 38_000, area: 45, leaseYears: 3 })
    expect(result.missing).toEqual([])
  })

  it('千分位字符串可归一化', () => {
    expect(validateCost({ rent: '38,000', area: '45', leaseYears: '3' }).values.rent).toBe(38_000)
  })

  it('缺失进入 missing 而非错误', () => {
    const result = validateCost({ rent: null, area: '', leaseYears: undefined })
    expect(result.ok).toBe(true)
    expect(result.missing).toEqual(['rent', 'area', 'leaseYears'])
  })

  it('边界值通过', () => {
    expect(validateCost({ rent: 0, area: 10, leaseYears: 1 }).ok).toBe(true)
    expect(validateCost({ rent: 200_000, area: 2_000, leaseYears: 10 }).ok).toBe(true)
  })

  it('越界与非法值报错', () => {
    expect(validateCost({ rent: 200_001, area: 50, leaseYears: 3 }).ok).toBe(false)
    expect(validateCost({ rent: 30_000, area: 9, leaseYears: 3 }).ok).toBe(false)
    expect(validateCost({ rent: 30_000, area: 2_001, leaseYears: 3 }).ok).toBe(false)
    expect(validateCost({ rent: 30_000, area: 50, leaseYears: 0 }).ok).toBe(false)
    expect(validateCost({ rent: 30_000, area: 50, leaseYears: 11 }).ok).toBe(false)
    expect(validateCost({ rent: 30_000, area: 50, leaseYears: 2.5 }).ok).toBe(false)
    expect(validateCost({ rent: Number.NaN, area: 50, leaseYears: 3 }).ok).toBe(false)
    expect(validateCost({ rent: -1, area: 50, leaseYears: 3 }).ok).toBe(false)
  })
})
