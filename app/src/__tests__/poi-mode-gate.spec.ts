import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { writePoiSnapshot } from '@/services/task-snapshot'

const { searchPoiMock, callAmapToolMock } = vi.hoisted(() => ({
  searchPoiMock: vi.fn(),
  callAmapToolMock: vi.fn(),
}))

vi.mock('@/map/place-search', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/map/place-search')>()
  return { ...actual, searchPoi: searchPoiMock }
})

vi.mock('@/services/amap', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/amap')>()
  return { ...actual, callAmapTool: callAmapToolMock }
})

const PoiSearchPanel = (await import('@/components/PoiSearchPanel.vue')).default

const TASK_ID = 't1'

function mountPanel(dataSourceMode?: 'live' | 'demo') {
  return mount(PoiSearchPanel, { props: { taskId: TASK_ID, city: '长沙', dataSourceMode } })
}

function searchButton(wrapper: ReturnType<typeof mountPanel>) {
  return wrapper.findAll('button').find((node) => node.text().includes('检索') || node.text().includes('Search'))
}

beforeEach(() => {
  localStorage.clear()
  searchPoiMock.mockReset()
  callAmapToolMock.mockReset()
  writePoiSnapshot({ taskId: TASK_ID, keyword: '咖啡', city: '长沙', pageIndex: 1, pageSize: 20 })
})

describe('POI 检索面板的数据源门禁', () => {
  it('演示模式禁用检索并给出原因，不发起任何请求', async () => {
    const wrapper = mountPanel('demo')
    await flushPromises()
    expect(wrapper.text()).toContain('演示模式不发起实时检索')
    const button = searchButton(wrapper)
    expect(button).toBeDefined()
    expect(button?.attributes('disabled')).toBeDefined()
    await button?.trigger('click')
    expect(searchPoiMock).not.toHaveBeenCalled()
    /* 禁用不得清空已填关键词：用户切回实时后还要能直接检索。 */
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('咖啡')
  })

  it('实时模式正常检索，门禁提示不出现', async () => {
    searchPoiMock.mockResolvedValue({
      facts: [],
      count: 0,
      keyword: '咖啡',
      pageIndex: 1,
      pageSize: 20,
      capturedAt: '2026-12-09T02:00:00.000Z',
    })
    const wrapper = mountPanel('live')
    await flushPromises()
    expect(wrapper.text()).not.toContain('演示模式不发起实时检索')
    const button = searchButton(wrapper)
    expect(button?.attributes('disabled')).toBeUndefined()
    await button?.trigger('click')
    await flushPromises()
    expect(searchPoiMock).toHaveBeenCalledTimes(1)
  })

  it('未传模式时维持原行为（默认可用），不把门禁当默认', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    expect(wrapper.text()).not.toContain('演示模式不发起实时检索')
    expect(searchButton(wrapper)?.attributes('disabled')).toBeUndefined()
  })
})

describe('分类检索与提示选中', () => {
  it('点分类 Tab 同时设关键词与分类码，并直接检索第一页', async () => {
    searchPoiMock.mockResolvedValue({
      facts: [],
      count: 0,
      keyword: '咖啡',
      pageIndex: 1,
      pageSize: 20,
      capturedAt: '2026-12-09T02:00:00.000Z',
    })
    const wrapper = mountPanel('live')
    await flushPromises()
    const coffeeTab = wrapper.findAll('.poi-tab').find((node) => node.text() === '咖啡')
    await coffeeTab?.trigger('click')
    await flushPromises()

    expect(searchPoiMock).toHaveBeenCalledWith(
      expect.objectContaining({ keyword: '咖啡', typecode: '050500', pageIndex: 1 }),
      expect.anything(),
    )
  })

  it('演示模式切 Tab 只换关键词，不发检索', async () => {
    const wrapper = mountPanel('demo')
    await flushPromises()
    const mallTab = wrapper.findAll('.poi-tab').find((node) => node.text() === '商场')
    expect(mallTab?.attributes('disabled')).toBeDefined()
    await mallTab?.trigger('click')
    await flushPromises()
    expect(searchPoiMock).not.toHaveBeenCalled()
  })

  it('选中提示后取详情置顶，且与同 uid 列表项不重复', async () => {
    callAmapToolMock.mockResolvedValue({
      data: { pois: [{ id: 'B001', name: '国金中心', location: '112.97,28.19', type: '购物服务;商场' }] },
      fetchedAt: '2026-12-09T02:00:00.000Z',
    })
    searchPoiMock.mockResolvedValue({
      facts: [{ uid: 'B001', name: '国金中心', lngLat: [112.97, 28.19] }],
      count: 1,
      keyword: '国金中心',
      pageIndex: 1,
      pageSize: 20,
      capturedAt: '2026-12-09T02:00:00.000Z',
    })
    const wrapper = mountPanel('live')
    await flushPromises()
    await searchButton(wrapper)?.trigger('click')
    await flushPromises()

    const suggest = wrapper.findComponent({ name: 'PlaceSuggest' })
    suggest.vm.$emit('select', { id: 'B001', name: '国金中心', district: '', address: '', location: '' })
    await flushPromises()

    expect(callAmapToolMock).toHaveBeenCalledWith('maps_place_detail', { id: 'B001' })
    expect(wrapper.findAll('.poi-row')).toHaveLength(1)
  })
})
