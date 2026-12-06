import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const demo = vi.hoisted(() => ({
  data: {
    world: { type: 'FeatureCollection', features: [] },
    cities: Array.from({ length: 8 }, (_, i) => ({
      id: `c${i}`,
      zh: `城${i}`,
      en: `City${i}`,
      country: '演示',
      lat: 20 + i,
      lon: 100 + i,
      region: '亚洲',
    })),
    exhibition: { title: '演示标题', subtitle: '演示副标题' },
  },
}))

vi.mock('@/demo/data', () => ({ loadDemoData: vi.fn(async () => demo.data) }))
vi.mock('@/demo/globe/GlobeStage.vue', () => ({
  default: { template: '<div id="globe-status">地球已加载</div>' },
}))

import DemoApp from '@/demo/DemoApp.vue'

const stubs = { GlobeStage: { template: '<div id="globe-status">地球已加载</div>' } }

describe('demo shell', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('顶栏给工作模式回链，演示为当前态', async () => {
    const wrapper = mount(DemoApp, { global: { stubs } })
    await flushPromises()

    expect(wrapper.find('.demo-shell').exists()).toBe(true)
    expect(wrapper.find('.mode-tag').text()).toBe('演示')
    expect(wrapper.find('.work-link').attributes('href')).toBe('/')
    expect(wrapper.find('h1').text()).toBe('演示标题')
  })

  it('渲染 8 个演示城市，不写死判定数字', async () => {
    const wrapper = mount(DemoApp, { global: { stubs } })
    await flushPromises()

    expect(wrapper.findAll('.city-list li')).toHaveLength(8)
    expect(wrapper.text()).not.toContain('可进入谈判')
    expect(wrapper.text()).not.toContain('建议放弃')
  })
})
