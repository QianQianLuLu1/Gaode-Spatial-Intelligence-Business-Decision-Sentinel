import { describe, expect, it } from 'vitest'
import { normalizeUnroutedInputs } from '@/services/task-store'

describe('normalizeUnroutedInputs', () => {
  it('按行清洗空白与重复项', () => {
    expect(normalizeUnroutedInputs(['  房东口头承诺可外摆 ', '', '物业要求夜间断电', '房东口头承诺可外摆'])).toEqual([
      '房东口头承诺可外摆',
      '物业要求夜间断电',
    ])
  })

  it('最多 5 条，第 6 条拒绝', () => {
    expect(normalizeUnroutedInputs(['1', '2', '3', '4', '5'])).toHaveLength(5)
    expect(() => normalizeUnroutedInputs(['1', '2', '3', '4', '5', '6'])).toThrow(/最多 5 条/)
  })

  it('单条 120 字通过，121 字拒绝', () => {
    expect(normalizeUnroutedInputs(['a'.repeat(120)])[0]).toHaveLength(120)
    expect(() => normalizeUnroutedInputs(['a'.repeat(121)])).toThrow(/不能超过 120 字/)
  })
})
