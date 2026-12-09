import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DiscoverInputError,
  discoverCandidates,
  parseTips,
  suggestPlaces,
  type DiscoverFetcher,
} from '@/services/discover'

beforeEach(() => {
  vi.clearAllMocks()
})

const TIPS = {
  tips: [
    { id: 'B001', name: '国金中心', district: '芙蓉区', address: '解放西路188号', location: '112.97,28.19' },
    { id: '', name: '五一广场', district: '芙蓉区', address: '', location: '' },
    { name: '   ', id: 'B003' },
    { id: 'B004', name: '黄兴路步行街' },
  ],
}

const TEXT_POIS = {
  pois: [
    { id: 'B001', name: '国金中心', type: '购物服务;商场', location: '112.97,28.19' },
    { id: 'B010', name: '国金中心停车场', type: '交通设施服务;停车场', location: '112.971,28.191' },
  ],
}

describe('输入提示归一化', () => {
  it('丢弃无名字提示，保留空 id 与空坐标但不伪造', () => {
    const tips = parseTips(TIPS, 5)
    expect(tips).toHaveLength(3)
    expect(tips[1]).toMatchObject({ id: '', name: '五一广场', location: '' })
  })

  it('提示条数按 limit 收敛', () => {
    expect(parseTips(TIPS, 2)).toHaveLength(2)
    expect(parseTips({ tips: [] })).toEqual([])
    expect(parseTips(null)).toEqual([])
    expect(parseTips({ tips: 'bad' })).toEqual([])
  })

  it('不足两字不发请求，直接返回空列表', async () => {
    const fetcher = vi.fn<DiscoverFetcher>()
    await expect(suggestPlaces(' 星 ', '长沙', fetcher)).resolves.toEqual([])
    expect(fetcher).not.toHaveBeenCalled()
  })
})

describe('候选发现闭环', () => {
  it('提示与检索都通时，给出提示与事实不标降级', async () => {
    const fetcher = vi.fn<DiscoverFetcher>(async (tool) =>
      tool === 'maps_input_tips' ? TIPS : TEXT_POIS,
    )
    const result = await discoverCandidates({ address: '国金中心', city: '长沙', category: 'coffee' }, fetcher)
    expect(result.tips.map((tip) => tip.name)).toEqual(['国金中心', '五一广场', '黄兴路步行街'])
    expect(result.facts.map((fact) => fact.name)).toEqual(['国金中心', '国金中心停车场'])
    expect(result.degraded).toBeUndefined()
    expect(result.notes).toEqual([])
    /* 检索带品类分类码：商圈名里带「咖啡」字样的干扰点要靠分类码滤掉。 */
    expect(fetcher).toHaveBeenCalledWith(
      'maps_text_search',
      expect.objectContaining({ keywords: '国金中心', city: '长沙', types: '050500' }),
    )
  })

  it('提示失败不阻断检索，只标降级并带原因', async () => {
    const fetcher = vi.fn<DiscoverFetcher>(async (tool, args) => {
      if (tool === 'maps_input_tips') throw new Error('HTTP 500')
      expect(args).toMatchObject({ keywords: '国金中心' })
      return TEXT_POIS
    })
    const result = await discoverCandidates({ address: '国金中心', city: '长沙', category: 'tea' }, fetcher)
    expect(result.facts).toHaveLength(2)
    expect(result.degraded).toBe('inputtips')
    expect(result.notes.join('')).toContain('HTTP 500')
  })

  it('提示空结果与检索失败分别留痕，检索失败标 text-search', async () => {
    const empty = vi.fn<DiscoverFetcher>(async (tool) => {
      if (tool === 'maps_input_tips') return { tips: [] }
      throw new Error('网络不可达')
    })
    const result = await discoverCandidates({ address: '国金中心', city: '长沙', category: 'tea' }, empty)
    expect(result.tips).toEqual([])
    expect(result.facts).toEqual([])
    expect(result.degraded).toBe('inputtips')
    expect(result.notes).toEqual([
      '输入提示无结果，已直接按关键字检索',
      '关键字检索不可用：网络不可达',
    ])
  })

  it('检索失败且提示也失败时，只保留第一个降级原因', async () => {
    const both = vi.fn<DiscoverFetcher>(async () => {
      throw new Error('boom')
    })
    const result = await discoverCandidates({ address: '国金中心', city: '长沙', category: 'coffee' }, both)
    expect(result.degraded).toBe('inputtips')
    expect(result.notes).toHaveLength(2)
  })

  it('地址为空或超长直接拒绝，不发任何请求', async () => {
    const fetcher = vi.fn<DiscoverFetcher>()
    await expect(
      discoverCandidates({ address: '   ', city: '长沙', category: 'coffee' }, fetcher),
    ).rejects.toMatchObject({ field: 'address' })
    await expect(
      discoverCandidates({ address: 'x'.repeat(61), city: '长沙', category: 'coffee' }, fetcher),
    ).rejects.toBeInstanceOf(DiscoverInputError)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('城市必填，limit 收敛到 1–10', async () => {
    const fetcher = vi.fn<DiscoverFetcher>(async (tool, args) => {
      if (tool === 'maps_input_tips') {
        expect(args).toMatchObject({ keywords: '国金中心', city: '长沙' })
        return { tips: Array.from({ length: 12 }, (_, i) => ({ id: `B${i}`, name: `点${i}` })) }
      }
      expect(args).toMatchObject({ page_size: 10 })
      return TEXT_POIS
    })
    await expect(
      discoverCandidates({ address: '国金中心', city: '', category: 'coffee' }, fetcher),
    ).rejects.toMatchObject({ field: 'city' })
    const result = await discoverCandidates(
      { address: '国金中心', city: '长沙', category: 'coffee', limit: 99 },
      fetcher,
    )
    expect(result.tips).toHaveLength(10)
  })
})
