import { describe, expect, it } from 'vitest'
import { CompetitionInputError, countCompetitors, type CompetitionQuery } from '@/services/competition'

/** 造一页：count 条 POI，id 带前缀便于跨页/跨关键词去重。 */
function page(prefix: string, count: number, startAt = 0): { pois: Array<{ id: string; name: string; location: string }> } {
  return {
    pois: Array.from({ length: count }, (_, index) => ({
      id: `${prefix}-${startAt + index}`,
      name: `店 ${prefix}-${startAt + index}`,
      location: '112.98,28.19',
    })),
  }
}

const BASE: CompetitionQuery = {
  location: '112.98,28.19',
  keywords: ['咖啡'],
  radius: 1_000,
  pageSize: 25,
  maxPages: 5,
}

function replay(pages: Array<unknown | Error>): {
  fetch: (keyword: string, pageNum: number, pageSize: number) => Promise<unknown>
  calls: Array<[string, number, number]>
} {
  const calls: Array<[string, number, number]> = []
  return {
    calls,
    fetch: async (keyword, pageNum, pageSize) => {
      calls.push([keyword, pageNum, pageSize])
      const next = pages[pageNum - 1]
      if (next instanceof Error) throw next
      return next ?? page(keyword, 0)
    },
  }
}

describe('竞争密度分页计数', () => {
  it('三页穷尽时给精确值（25 + 25 + 7 = 57）', async () => {
    const gov = replay([page('a', 25), page('a', 25, 25), page('a', 7, 50)])
    const result = await countCompetitors(BASE, gov.fetch)
    expect(result.count).toBe(57)
    expect(result.truncated).toBe(false)
    expect(result.pages).toBe(3)
    expect(result.calls).toBe(3)
    expect(gov.calls.map(([, pageNum, size]) => [pageNum, size])).toEqual([
      [1, 25],
      [2, 25],
      [3, 25],
    ])
  })

  it('取满页数上限仍未穷尽：count 只作下界并标 truncated', async () => {
    const gov = replay([page('a', 25), page('a', 25, 25)])
    const result = await countCompetitors({ ...BASE, maxPages: 2 }, gov.fetch)
    expect(result.count).toBe(50)
    expect(result.truncated).toBe(true)
    expect(result.calls).toBe(2)
    expect(result.reason).toBeUndefined()
  })

  it('上游忽略分页、重复返回同一页时立即停，不把一页当无限家', async () => {
    const same = page('a', 25)
    const gov = replay([same, page('a', 25)])
    const result = await countCompetitors(BASE, gov.fetch)
    expect(result.count).toBe(25)
    expect(result.pages).toBe(2)
    expect(result.truncated).toBe(true)
    expect(result.reason).toContain('重复')
  })

  it('第二页失败时保留首页结果并按截断处理', async () => {
    const gov = replay([page('a', 25), new Error('上游超时')])
    const result = await countCompetitors(BASE, gov.fetch)
    expect(result.count).toBe(25)
    expect(result.truncated).toBe(true)
    expect(result.reason).toContain('上游超时')
    expect(result.calls).toBe(2)
  })

  it('多关键词按 uid 合并去重，不把同一家店算两次', async () => {
    const shared = page('shared', 10)
    const result = await countCompetitors(
      { ...BASE, keywords: ['咖啡', '茶饮'] },
      async () => shared,
    )
    expect(result.count).toBe(10)
    expect(result.pages).toBe(2)
    expect(result.keywords).toEqual(['咖啡', '茶饮'])
  })

  it('无 id 的条目逐条计数并回报 uidMissing，不误当同一家', async () => {
    const raw = {
      pois: Array.from({ length: 3 }, (_, index) => ({ name: `无名 ${index}`, location: '112.98,28.19' })),
    }
    const gov = replay([raw])
    const result = await countCompetitors(BASE, gov.fetch)
    expect(result.count).toBe(3)
    expect(result.uidMissing).toBe(3)
  })

  it('返回结构缺 pois 数组时按截断处理，不静默记 0 家', async () => {
    const gov = replay([{ ok: true }])
    const result = await countCompetitors(BASE, gov.fetch)
    expect(result.count).toBe(0)
    expect(result.truncated).toBe(true)
    expect(result.reason).toContain('pois')
  })

  it('空首页即穷尽，0 家是精确值', async () => {
    const gov = replay([page('a', 0)])
    const result = await countCompetitors(BASE, gov.fetch)
    expect(result.count).toBe(0)
    expect(result.truncated).toBe(false)
    expect(result.pages).toBe(1)
  })
})

describe('分类码口径与关键词兜底', () => {
  it('分类码与关键词同时下发（第 4 参数）', async () => {
    const calls: Array<string | undefined> = []
    const result = await countCompetitors({ ...BASE, types: '050500' }, async (_kw, pageNum, _size, types) => {
      calls.push(types)
      return pageNum === 1 ? page('t', 4) : page('t', 0)
    })
    expect(result.count).toBe(4)
    expect(result.fallback).toBeUndefined()
    expect(calls).toEqual(['050500'])
  })

  it('分类码无返回而关键词有结果：回退关键词口径并标 fallback', async () => {
    const seenTypes: Array<string | undefined> = []
    const result = await countCompetitors({ ...BASE, types: '050500' }, async (_kw, _pageNum, _size, types) => {
      seenTypes.push(types)
      /* 带分类码 → 空；纯关键词 → 12 家。 */
      return types ? page('none', 0) : page('kw', 12)
    })
    expect(result.count).toBe(12)
    expect(result.fallback).toBe('keywords-only')
    expect(seenTypes).toEqual(['050500', undefined])
  })

  it('两轮都空：0 家是精确值，不标 fallback', async () => {
    const result = await countCompetitors({ ...BASE, types: '050500' }, async () => page('none', 0))
    expect(result.count).toBe(0)
    expect(result.truncated).toBe(false)
    expect(result.fallback).toBeUndefined()
  })
})

describe('竞争计数入参校验', () => {  it('坐标非法直接抛错，不带病发请求', async () => {
    const gov = replay([])
    await expect(countCompetitors({ ...BASE, location: '长沙' }, gov.fetch)).rejects.toThrow(CompetitionInputError)
    expect(gov.calls).toHaveLength(0)
  })

  it('关键词为空集合 / 超长时抛错，避免「0 家假通过」', async () => {
    const gov = replay([])
    await expect(countCompetitors({ ...BASE, keywords: ['  '] }, gov.fetch)).rejects.toThrow(CompetitionInputError)
    await expect(
      countCompetitors({ ...BASE, keywords: ['咖啡'.repeat(30)] }, gov.fetch),
    ).rejects.toThrow(CompetitionInputError)
  })

  it('pageSize / maxPages 超出区间时抛错，不静默夹取', async () => {
    const gov = replay([])
    await expect(countCompetitors({ ...BASE, pageSize: 30 }, gov.fetch)).rejects.toThrow(CompetitionInputError)
    await expect(countCompetitors({ ...BASE, maxPages: 11 }, gov.fetch)).rejects.toThrow(CompetitionInputError)
    await expect(countCompetitors({ ...BASE, radius: 1.5 }, gov.fetch)).rejects.toThrow(CompetitionInputError)
  })
})
