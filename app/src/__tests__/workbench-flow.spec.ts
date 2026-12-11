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

/**
 * 节点是否被 `v-show` 隐藏（含祖先）。
 *
 * 自 030f621 起，证据抽屉与报告面板都是「隐藏 + inert，不是卸载」（GC-6）：
 * `v-show` 只加内联 `display:none`，节点仍在 DOM 里。而 `findAll` 底层是
 * `querySelectorAll`，**只数节点、不看可见性**，隐藏子树照样命中。
 *
 * 所以「在不在」必须看内联 style，不能按节点数——否则「未打开时 0 个」
 * 这类断言在 v-show 下永远拿不到 0。
 *
 * 为什么不用 VTU 的 `isVisible()`：它走 `getComputedStyle`，而 jsdom 不解析
 * Vue 运行时写入的内联 `display`，实测对 `display:none` 的节点仍返回 true。
 * 这里直接读内联样式，结果与实现一致。
 *
 * 必须向上查祖先：`v-show` 写在组件根元素上（如 `.report-page`），
 * 子节点 `.report-section` 自身没有 style，只看自己会全部漏判。
 */
function isHidden(node: { element: Element }): boolean {
  let current: Element | null = node.element
  while (current) {
    const style = current.getAttribute('style') ?? ''
    if (style.includes('display: none')) return true
    current = current.parentElement
  }
  return false
}

/** 可见节点数（排除被 v-show 隐藏的子树）。 */
function visibleCount(
  wrapper: { findAll: (selector: string) => Array<{ element: Element }> },
  selector: string,
): number {
  return wrapper.findAll(selector).filter((node) => !isHidden(node)).length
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

  /* 断言按可见性而非节点数：抽屉自 030f621 起是单实例 v-show（隐藏不卸载），
     节点数恒为 1，只有可见性能区分宽屏常驻与窄屏收起。 */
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
      const wideDrawers = wide.findAllComponents({ name: 'EvidenceDrawer' })
      expect(wideDrawers).toHaveLength(1)
      expect(isHidden(wideDrawers[0])).toBe(false)
      wide.unmount()

      stubMatch(false)
      const narrow = mount(WorkbenchView, { props: { id: task.id }, global: { stubs } })
      await flushPromises()
      /* 窄屏：实例仍在（不卸载），但必须隐藏且不可交互。 */
      const narrowDrawers = narrow.findAllComponents({ name: 'EvidenceDrawer' })
      expect(narrowDrawers).toHaveLength(1)
      expect(isHidden(narrowDrawers[0])).toBe(true)
      /* 隐藏不等于不可交互：inert 要单独钉住。 */
      expect(narrowDrawers[0].attributes('inert')).toBeDefined()
      narrow.unmount()
    } finally {
      window.matchMedia = originalMatch
    }
  })

  /* 报告是工作台面板（v-show + inert），不是独立路由页：节点恒在，只有可见性在变。
     因此断言全部按 visibleCount 而非节点数——否则「未打开时 0 个」在 v-show 下拿不到 0。 */
  it('报告是工作台面板：顶栏打开渲染 6 段并让位候选页签，Esc 关闭', async () => {
    const store = seed()
    const task = store.tasks[0]
    const wrapper = mount(WorkbenchView, { props: { id: task.id }, global: { stubs } })
    await flushPromises()

    expect(visibleCount(wrapper, '.report-section')).toBe(0)
    expect(visibleCount(wrapper, '.candidate-tab')).toBe(3)
    /* 报告未打开：节点在但不可交互（isVisible 不识别 inert，需单独断言）。 */
    expect(wrapper.find('.report-page').attributes('inert')).toBeDefined()

    const reportButton = wrapper.findAll('.head-actions button').at(-1)!
    await reportButton.trigger('click')
    await flushPromises()
    await flushPromises()

    expect(visibleCount(wrapper, '.report-section')).toBe(6)
    expect(wrapper.find('.watermark').exists()).toBe(true)
    expect(visibleCount(wrapper, '.candidate-tab')).toBe(0)
    /* 报告打开后候选页签让位：不可交互。 */
    expect(wrapper.find('.candidate-tabs').attributes('inert')).toBeDefined()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(visibleCount(wrapper, '.report-section')).toBe(0)
    expect(visibleCount(wrapper, '.candidate-tab')).toBe(3)
    /* 关闭后不可交互性必须恢复，否则会残留「看不见但能 Tab 进去」的页签。 */
    expect(wrapper.find('.candidate-tabs').attributes('inert')).toBeUndefined()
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
