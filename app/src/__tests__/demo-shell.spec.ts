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
    /* 静态部署口径：相对链接 index.html，serve.mjs 与 GitHub Pages 均可解析。 */
    expect(wrapper.find('.work-link').attributes('href')).toBe('index.html')
    expect(wrapper.find('h1').text()).toBe('演示标题')
  })

  it('渲染 8 个演示城市与 3 张候选卡，判定来自 domain 而非写死文案', async () => {
    const wrapper = mount(DemoApp, { global: { stubs } })
    await flushPromises()

    expect(wrapper.findAll('.city-list li')).toHaveLength(8)
    const cards = wrapper.findAll('.candidate-card')
    expect(cards).toHaveLength(3)
    expect(cards.map((card) => card.attributes('data-site'))).toEqual(['site-a', 'site-b', 'site-c'])
    expect(cards.map((card) => card.find('.verdict-chip').text())).toEqual([
      '可进入谈判',
      '补证',
      '放弃',
    ])
    expect(wrapper.text()).toContain('冻结样例')
  })
})
