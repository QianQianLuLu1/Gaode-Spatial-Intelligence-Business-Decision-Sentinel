import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const routeState = vi.hoisted(() => ({ name: 'tasks' as string }))

vi.mock('vue-router', () => ({ useRoute: () => routeState }))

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

import AppShell from '@/components/AppShell.vue'
import TopBar from '@/components/TopBar.vue'
import ModeSwitch from '@/components/ModeSwitch.vue'
import DemoApp from '@/demo/DemoApp.vue'
import { resetAppModeForTest } from '@/composables/useAppMode'
import { dispatch, resetViewMachineForTest } from '@/composables/viewMachine'
import { useTaskStore } from '@/stores/task'

/* 设置对话框在 jsdom 里没有可用的 showModal：换成只暴露 open() 的记录桩。 */
const openSettings = vi.fn()
const SettingsStub = defineComponent({
  name: 'SettingsDialog',
  setup(_, { expose }) {
    expose({ open: openSettings, close: vi.fn() })
    return () => h('div', { class: 'settings-stub' })
  },
})

const stubs = {
  RouterLink: { template: '<a><slot /></a>' },
  RouterView: true,
  ElConfigProvider: { template: '<div><slot /></div>' },
  ElRadioGroup: { template: '<div><slot /></div>' },
  ElRadioButton: { template: '<label><slot /></label>' },
  SettingsDialog: SettingsStub,
  GlobeStage: { template: '<div id="globe-status">地球已加载</div>' },
}

/** 顶栏根节点下的直接子元素签名：元素集与顺序必须恒定。 */
function childSignature(wrapper: ReturnType<typeof mount>): string[] {
  const bar = wrapper.find('header.topbar')
  return Array.from(bar.element.children).map((el) => `${el.tagName.toLowerCase()}.${el.className}`)
}

/* 顶栏监听 window 事件：不卸载会跨用例累积，这里统一收掉。 */
const mounted: Array<ReturnType<typeof mount>> = []

function mountTracked(component: Parameters<typeof mount>[0], options?: Parameters<typeof mount>[1]) {
  const wrapper = mount(component, options)
  mounted.push(wrapper)
  return wrapper
}

afterEach(() => {
  while (mounted.length) mounted.pop()?.unmount()
})

describe('顶部任务栏唯一形态', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    history.replaceState(null, '', '/workbench/')
    routeState.name = 'tasks'
    resetAppModeForTest()
    resetViewMachineForTest()
  })

  it('顶栏只有一种形态：元素集与顺序固定，没有 compact / inert / 隐藏分支', () => {
    const wrapper = mountTracked(TopBar, { global: { stubs } })
    const bar = wrapper.find('header.topbar')

    expect(bar.exists()).toBe(true)
    expect(bar.classes()).toEqual(['topbar', 'no-print'])
    expect(bar.attributes('inert')).toBeUndefined()
    expect(wrapper.html()).not.toContain('is-compact')
    expect(wrapper.html()).not.toContain('visibility')

    expect(childSignature(wrapper)).toEqual([
      'div.brand',
      'button.hud-back',
      'div.topbar-tools',
      'div.settings-stub',
    ])
  })

  it('相机切到 3d / 上帝视角不改变顶栏任何渲染', async () => {
    const wrapper = mountTracked(TopBar, { global: { stubs } })
    const before = wrapper.html()

    dispatch({ type: 'camera/set', camera: '3d', source: 'map', reason: 'test' })
    await nextTick()
    expect(wrapper.html()).toBe(before)

    dispatch({ type: 'route/enter', route: 'demo' })
    dispatch({ type: 'camera/set', camera: 'god', source: 'stage', reason: 'test' })
    await nextTick()
    expect(wrapper.html()).toBe(before)
  })

  it('数据源切到演示数据不改变顶栏任何渲染', async () => {
    const wrapper = mountTracked(AppShell, { global: { stubs } })
    const before = wrapper.find('header.topbar').html()

    useTaskStore().dataSourceMode = 'demo'
    await nextTick()

    expect(wrapper.find('header.topbar').html()).toBe(before)
    /* 演示数据的提示改由内容区承担，不再挂顶栏。 */
    expect(wrapper.find('.work-controls .demo-stripe').exists()).toBe(true)
  })

  it('工作台与演示模式渲染的是同一个顶栏组件、同一份结构', () => {
    const work = mountTracked(AppShell, { global: { stubs } })
    const demoApp = mountTracked(DemoApp, { global: { stubs } })

    expect(work.findComponent(TopBar).exists()).toBe(true)
    expect(demoApp.findComponent(TopBar).exists()).toBe(true)
    expect(childSignature(demoApp)).toEqual(childSignature(work))
  })

  it('子视图请求打开设置时，顶栏持有的对话框响应；卸载后不再响应', async () => {
    const wrapper = mountTracked(TopBar, { global: { stubs } })
    window.dispatchEvent(new CustomEvent('sentinel:open-settings'))
    await nextTick()
    expect(openSettings).toHaveBeenCalledTimes(1)

    wrapper.unmount()
    window.dispatchEvent(new CustomEvent('sentinel:open-settings'))
    await nextTick()
    expect(openSettings).toHaveBeenCalledTimes(1)
  })
})

describe('模式切换控件的禁用态', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    history.replaceState(null, '', '/workbench/?mode=demo')
    resetAppModeForTest()
  })

  it('离线禁用时两枚药丸仍恒定渲染，只是不可点', async () => {
    const wrapper = mount(ModeSwitch, { props: { disabled: true } })
    const pills = wrapper.findAll('.mode-pill')

    expect(pills).toHaveLength(2)
    expect(pills.every((pill) => pill.attributes('disabled') !== undefined)).toBe(true)

    await pills[0].trigger('click')
    expect(wrapper.find('.mode-pill.active').text()).toBe('演示')
  })

  it('未禁用时点击照常切模式', async () => {
    const wrapper = mount(ModeSwitch)
    await wrapper.findAll('.mode-pill')[0].trigger('click')
    expect(wrapper.find('.mode-pill.active').text()).toBe('工作')
  })
})
