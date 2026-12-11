import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { resetAppModeForTest } from '@/composables/useAppMode'
import { installViewMachine, resetViewMachineForTest } from '@/composables/viewMachine'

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
import { isOfflineProtocol } from '@/demo/offline'

const stubs = { GlobeStage: { template: '<div id="globe-status">地球已加载</div>' } }

describe('demo shell', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    /* 演示模式由 URL 参数决定：统一入口下只有 ?mode=demo 才会渲染本组件。 */
    history.replaceState(null, '', '/workbench/?mode=demo')
    resetAppModeForTest()
    /* site 级选中与相机态都在视图状态机里：模块单例必须每个用例重置。 */
    resetViewMachineForTest()
    installViewMachine()
  })

  afterEach(() => {
    resetViewMachineForTest()
  })

  it('顶栏给工作/演示分段控件，演示为当前态，不再有跨页回链', async () => {
    const wrapper = mount(DemoApp, { global: { stubs } })
    await flushPromises()

    expect(wrapper.find('.demo-shell').exists()).toBe(true)
    expect(wrapper.find('.mode-tag').text()).toBe('演示')
    /* 统一入口：不再有 index.html 回链，切换只改 URL 参数。 */
    expect(wrapper.find('.work-link').exists()).toBe(false)
    const pills = wrapper.findAll('.mode-pill')
    expect(pills).toHaveLength(2)
    expect(wrapper.find('.mode-pill.active').text()).toBe('演示')
    expect(pills[0].element.tagName).toBe('BUTTON')
    expect(pills[0].attributes('href')).toBeUndefined()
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

describe('离线包判定', () => {
  it('只认 file: 协议，其余（含缺省）都不算离线', () => {
    expect(isOfflineProtocol('file:')).toBe(true)
    expect(isOfflineProtocol('http:')).toBe(false)
    expect(isOfflineProtocol('https:')).toBe(false)
    expect(isOfflineProtocol(undefined)).toBe(false)
    expect(isOfflineProtocol('')).toBe(false)
  })
})
