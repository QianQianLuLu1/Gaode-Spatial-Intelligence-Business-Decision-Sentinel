import { describe, expect, it, vi } from 'vitest'
import { detourRatio, fetchStraightDistance, parseStraightDistance } from '@/services/access'

describe('直线距离解析', () => {
  it('归一化响应（durations）与原始响应（results）都能解析', () => {
    expect(parseStraightDistance({ durations: [{ distance: '410', duration: '0' }] })).toEqual({
      distanceM: 410,
      durationS: 0,
    })
    expect(parseStraightDistance({ results: [{ distance: 512, duration: 60 }] })).toEqual({
      distanceM: 512,
      durationS: 60,
    })
  })

  it('跳过 0 / 负数 / 非数字，取第一条有效记录', () => {
    expect(parseStraightDistance({ durations: [{ distance: '0' }, { distance: 'abc' }, { distance: '321' }] })).toEqual({
      distanceM: 321,
      durationS: null,
    })
  })

  it('空、坏形状、无有效条目都返回 null，不伪造距离', () => {
    expect(parseStraightDistance(null)).toBeNull()
    expect(parseStraightDistance({})).toBeNull()
    expect(parseStraightDistance({ durations: [] })).toBeNull()
    expect(parseStraightDistance({ durations: 'bad' })).toBeNull()
    expect(parseStraightDistance({ durations: [{ distance: '-5' }] })).toBeNull()
  })
})

describe('绕行系数', () => {
  it('按步行/直线计算，保留两位小数', () => {
    expect(detourRatio(420, 410)).toBe(1.02)
    expect(detourRatio(900, 300)).toBe(3)
  })

  it('缺值或 0 距离时返回 null，避免除零', () => {
    expect(detourRatio(0, 410)).toBeNull()
    expect(detourRatio(410, 0)).toBeNull()
    expect(detourRatio(null, 410)).toBeNull()
    expect(detourRatio(410, null)).toBeNull()
  })
})

describe('取直线距离', () => {
  it('按 type=1 下发 origins/destination，成功返回距离', async () => {
    const fetcher = vi.fn(async () => ({ durations: [{ distance: '388' }] }))
    await expect(fetchStraightDistance([112.98, 28.19], [112.99, 28.2], fetcher)).resolves.toEqual({
      distanceM: 388,
      durationS: null,
    })
    expect(fetcher).toHaveBeenCalledWith({
      origins: '112.98,28.19',
      destination: '112.99,28.2',
      type: '1',
    })
  })

  it('无有效结果时抛错，交给调用方记缺口', async () => {
    const fetcher = vi.fn(async () => ({ durations: [] }))
    await expect(fetchStraightDistance([112.98, 28.19], [112.99, 28.2], fetcher)).rejects.toThrow('直线距离无有效结果')
  })
})
