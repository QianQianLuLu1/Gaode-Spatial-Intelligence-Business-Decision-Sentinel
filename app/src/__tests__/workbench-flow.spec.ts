import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useTaskStore } from '@/stores/task'
import { installViewMachine, resetViewMachineForTest } from '@/composables/viewMachine'
import WorkbenchView from '@/views/WorkbenchView.vue'
import ReportView from '@/views/ReportView.vue'
/* 同 interaction-states：提前把 defineAsyncComponent 的目标模块拉进缓存，
   避免用例结束后环境已拆除、异步 chunk 才落地造成未处理拒绝。 */
import '@/components/MapPanel.vue'
import '@/components/EvidenceDrawer.vue'

const push = vi.hoisted(() => vi.fn())
/* 深链测试要能改 query：路由状态抽成可变对象，默认空路由保持其余用例不变。 */
const routeState = vi.hoisted(() => ({
  query: {} as Record<string, unknown>,
  hash: '',
}))
const message = vi.hoisted(() => ({
  warning: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))

/* 视图层已引入 useRoute（?evidence= 双向锚点）；mock 保留真实模块其余导出，只固定 push 与路由态。 */
vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRouter: () => ({ push }), useRoute: () => routeState }
})
vi.mock('element-plus', async (importOriginal) => {
  const actual = await importOriginal<typeof import('element-plus')>()
  return { ...actual, ElMessage: message }
})

const stubs = {
  RouterLink: { template: '<a><slot /></a>' },
  ElButton: { template: '<button type="button" v-bind="$attrs"><slot /></button>' },
  ElDialog: { template: '<div><slot /><slot name="footer" /></div>' },
  ElInput: { template: '<input />' },
  /* MapPanel 是 defineAsyncComponent：保留 prop 声明才能断言深链传值。 */
  MapPanel: { name: 'MapPanel', props: ['layers', 'pitch', 'focus'], template: '<div class="map-stub" />' },
  BudgetBar: true,
  EvidenceDrawer: true,
}

function seed() {
  setActivePinia(createPinia())
  const store = useTaskStore()
  store.load()
  return store
}

/* 视图状态机是模块级单例：每个用例前必须重置，否则选择 / 面板 / 栈会跨用例串味，
   默认选中与深链选中的断言会读到上一个用例的残留。 */
beforeEach(() => {
  resetViewMachineForTest()
  installViewMachine()
})

afterEach(() => {
  resetViewMachineForTest()
})

describe('workbench flow', () => {
  beforeEach(() => {
    push.mockClear()
    message.warning.mockClear()
    routeState.query = {}
    routeState.hash = ''
  })

  it('展示三候选并可切换，默认选中 A（可谈）', async () => {
    const store = seed()
    const task = store.tasks[0]
    const wrapper = mount(WorkbenchView, {
      props: { id: task.id },
      global: { stubs },
    })
    await flushPromises()

    expect(wrapper.findAll('.candidate-tab')).toHaveLength(3)
    expect(wrapper.find('.candidate-tab.active').text()).toContain(task.candidates[0].name)
    expect(wrapper.find('.verdict').text()).toContain('可进入谈判')

    await wrapper.findAll('.candidate-tab')[1].trigger('click')
    expect(wrapper.find('.candidate-tab.active').text()).toContain(task.candidates[1].name)
    expect(wrapper.find('.verdict').text()).toContain('补证')
  })

  it('点击步骤轨更新步骤详情与证据按钮', async () => {
    const store = seed()
    const task = store.tasks[0]
    const wrapper = mount(WorkbenchView, {
      props: { id: task.id },
      global: { stubs },
    })
    await flushPromises()

    const railSteps = wrapper.findAll('.rail-step')
    expect(railSteps.length).toBeGreaterThan(0)
    await railSteps[railSteps.length - 1].trigger('click')
    const selected = store.tasks[0].candidates[0].steps.at(-1)
    expect(wrapper.find('.step-card h4').text()).toContain(selected?.label ?? '')
  })

  it('演示模式点击采集不发起请求', async () => {
    const store = seed()
    store.dataSourceMode = 'demo'
    const task = store.tasks[0]
    const collect = vi.spyOn(store, 'collect')
    const wrapper = mount(WorkbenchView, {
      props: { id: task.id },
      global: { stubs },
    })
    await flushPromises()

    const button = wrapper.findAll('button').find((item) => item.text().includes('采集当前候选'))
    await button?.trigger('click')
    expect(collect).not.toHaveBeenCalled()
    expect(message.warning).toHaveBeenCalled()
  })

  it('深链 ?candidate=&layer=&pitch= 直接摆到指定候选、单层与俯仰', async () => {
    const store = seed()
    const task = store.tasks[0]
    routeState.query = { candidate: task.candidates[1].id, layer: 'heat', pitch: '45' }
    const wrapper = mount(WorkbenchView, {
      props: { id: task.id },
      global: { stubs },
    })
    await flushPromises()

    expect(wrapper.find('.candidate-tab.active').text()).toContain(task.candidates[1].name)
    const map = wrapper.findComponent({ name: 'MapPanel' })
    expect(map.props('layers')).toEqual({ poi: false, heat: true, prism: false, path: false })
    expect(map.props('pitch')).toBe(45)
  })

  it('深链非法参数一律忽略：回到默认候选与默认图层', async () => {
    const store = seed()
    const task = store.tasks[0]
    routeState.query = { candidate: 'no-such-candidate', layer: 'volcano', pitch: '999' }
    const wrapper = mount(WorkbenchView, {
      props: { id: task.id },
      global: { stubs },
    })
    await flushPromises()

    expect(wrapper.find('.candidate-tab.active').text()).toContain(task.candidates[0].name)
    const map = wrapper.findComponent({ name: 'MapPanel' })
    expect(map.props('layers')).toBeNull()
    expect(map.props('pitch')).toBeNull()
  })

  it('≥1280px 证据栏常驻，<1280px 默认滑出（收起）', async () => {
    const store = seed()
    const task = store.tasks[0]
    const originalMatch = window.matchMedia
    const stubMatch = (matches: boolean) => {
      window.matchMedia = ((query: string) => ({
        matches,
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      })) as unknown as typeof window.matchMedia
    }

    try {
      stubMatch(true)
      const wide = mount(WorkbenchView, { props: { id: task.id }, global: { stubs } })
      await flushPromises()
      expect(wide.findAllComponents({ name: 'EvidenceDrawer' })).toHaveLength(1)
      wide.unmount()

      stubMatch(false)
      const narrow = mount(WorkbenchView, { props: { id: task.id }, global: { stubs } })
      await flushPromises()
      expect(narrow.findAllComponents({ name: 'EvidenceDrawer' })).toHaveLength(0)
      narrow.unmount()
    } finally {
      window.matchMedia = originalMatch
    }
  })

  it('报告是工作台面板：顶栏打开渲染 6 段并让位候选页签，Esc 关闭', async () => {
    const store = seed()
    const task = store.tasks[0]
    const wrapper = mount(WorkbenchView, { props: { id: task.id }, global: { stubs } })
    await flushPromises()

    expect(wrapper.findAll('.report-section')).toHaveLength(0)
    expect(wrapper.findAll('.candidate-tab')).toHaveLength(3)

    const reportButton = wrapper.findAll('.head-actions button').at(-1)!
    await reportButton.trigger('click')
    await flushPromises()
    await flushPromises()

    expect(wrapper.findAll('.report-section')).toHaveLength(6)
    expect(wrapper.find('.watermark').exists()).toBe(true)
    expect(wrapper.findAll('.candidate-tab')).toHaveLength(0)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(wrapper.findAll('.report-section')).toHaveLength(0)
    expect(wrapper.findAll('.candidate-tab')).toHaveLength(3)
    wrapper.unmount()
  })

  it('旧书签 ?panel=report 直接落到报告面板', async () => {
    const store = seed()
    const task = store.tasks[0]
    routeState.query = { panel: 'report' }
    const wrapper = mount(WorkbenchView, { props: { id: task.id }, global: { stubs } })
    await flushPromises()
    await flushPromises()

    expect(wrapper.findAll('.report-section')).toHaveLength(6)
    wrapper.unmount()
  })
})

describe('report view', () => {
  it('渲染 6 段固定报告并带演示水印', async () => {
    const store = seed()
    const task = store.tasks[0]
    const wrapper = mount(ReportView, {
      props: { id: task.id },
      global: { stubs },
    })
    await flushPromises()

    expect(wrapper.findAll('.report-section')).toHaveLength(6)
    expect(wrapper.find('.watermark').text()).toContain('演示数据')
    expect(wrapper.text()).toContain(task.name)
  })
})
