import { describe, it, expect } from 'vitest'
import { ACCESS, CATEGORY_SCOPE, COMPETITION, TRADE_AREA } from '@/domain/site/constants'

/**
 * 口径常量单测：把「魔法数字」钉成契约。
 * 这些数值直接决定 pass/fail 翻转，改动必须先改这里并重跑阈值回测。
 */
describe('竞争 / 商圈 / 可达口径常量', () => {
  it('竞争：1,000 m 半径、分页上限、咖啡阈值高于茶饮', () => {
    expect(COMPETITION.radius).toBe(1_000)
    expect(COMPETITION.pageCap).toBe(20)
    expect(COMPETITION.pageSize).toBe(25)
    expect(COMPETITION.maxPages).toBe(5)
    expect(COMPETITION.thresholds.coffee).toBe(12)
    expect(COMPETITION.thresholds.tea).toBe(10)
    expect(COMPETITION.thresholds.coffee).toBeGreaterThan(COMPETITION.thresholds.tea)
  })

  it('竞争关键词按品类分列，且不允许空集合', () => {
    for (const category of CATEGORY_SCOPE) {
      expect(COMPETITION.keywords[category].length).toBeGreaterThan(0)
      for (const keyword of COMPETITION.keywords[category]) expect(keyword.trim()).not.toBe('')
    }
  })

  it('竞争阈值覆盖全部受控品类，不出现 undefined', () => {
    for (const category of CATEGORY_SCOPE) {
      expect(Number.isFinite(COMPETITION.thresholds[category])).toBe(true)
      expect(COMPETITION.thresholds[category]).toBeGreaterThan(0)
    }
  })

  it('商圈：1,000 m 代理圆，显式标记 proxy', () => {
    expect(TRADE_AREA.radius).toBe(1_000)
    expect(TRADE_AREA.proxy).toBe(true)
  })

  it('可达：地铁站检索半径 800 m', () => {
    expect(ACCESS.hubRadius).toBe(800)
  })
})
