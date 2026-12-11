import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useTaskStore } from '@/stores/task'
import { installViewMachine, resetViewMachineForTest } from '@/composables/viewMachine'
import WorkbenchView from '@/views/WorkbenchView.vue'
/* WorkbenchView 用 defineAsyncComponent 懒加载地图与证据抽屉；测试里提前把模块拉进缓存，
   避免用例结束后环境已拆除、异步 chunk 才落地造成未处理拒绝。 */
import '@/components/MapPanel.vue'
import '@/components/EvidenceDrawer.vue'

const message = vi.hoisted(() => ({ warning: vi.fn(), success: vi.fn(), error: vi.fn() }))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRouter: () => ({ push: vi.fn() }), useRoute: () => ({ query: {}, hash: '' }) }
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
  MapPanel: true,
  BudgetBar: true,
  EvidenceDrawer: true,
  TradeMixChart: true,
  PoiSearchPanel: true,
}

function seed() {
  setActivePinia(createPinia())
  const store = useTaskStore()
  store.load()
  return store
}

function mountView(id: string) {
  return mount(WorkbenchView, {
    props: { id },
    global: { stubs },
    attachTo: document.body,
  })
}

/* 采集按钮固定在 head-actions 第 3 位（证据 / 归档 / 采集 / 报告）；按位置取，
   因为四态文案会变，按文案找会在 success/error 态失去锚点。 */
function collectButton(wrapper: ReturnType<typeof mountView>) {
  return wrapper.findAll('.head-actions button')[2]
}

beforeEach(() => {
  /* 视图状态机是模块级单例 + 唯一的 window Esc 监听：必须每个用例重置再装，
     否则上一个用例留下的栈条目会让 Esc 少退一格。 */
  resetViewMachineForTest()
  installViewMachine()
  message.warning.mockClear()
  message.success.mockClear()
  message.error.mockClear()
})

afterEach(() => {
  resetViewMachineForTest()
})

describe('采集按钮四态', () => {
  it('loading 显示真实请求进度「采集中 3/18」', async () => {
    const store = seed()
    const task = store.tasks[0]
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    vi.spyOn(store, 'collect').mockImplementation(async (_taskId, _candidateId, onProgress) => {
      onProgress?.({ calls: 3, budget: 18 })
      await gate
      return { steps: task.candidates[0].steps, calls: 12, notes: [], budgetExceeded: false }
    })
    const wrapper = mountView(task.id)
    await flushPromises()

    await collectButton(wrapper).trigger('click')
    expect(collectButton(wrapper).text()).toContain('采集中 3/18')

    release()
    await flushPromises()
    expect(collectButton(wrapper).text()).toContain('已完成 12 次')
    wrapper.unmount()
  })

  it('失败落到「上游不可达 · 重试」，成本与候选不被清空', async () => {
    const store = seed()
    const task = store.tasks[0]
    const before = { ...task.candidates[0] }
    vi.spyOn(store, 'collect').mockRejectedValue(new Error('网络不可达（服务未启动或已断网）'))
    const wrapper = mountView(task.id)
    await flushPromises()

    await collectButton(wrapper).trigger('click')
    await flushPromises()

    expect(collectButton(wrapper).text()).toContain('上游不可达 · 重试')
    expect(message.error).toHaveBeenCalled()
    expect(store.tasks[0].candidates[0].rent).toBe(before.rent)
    expect(store.tasks[0].candidates[0].name).toBe(before.name)
    wrapper.unmount()
  })
})

describe('抽屉焦点管理', () => {
  it('ESC 关闭后焦点回到触发按钮，不掉回页面顶部', async () => {
    const store = seed()
    const task = store.tasks[0]
    const wrapper = mountView(task.id)
    await flushPromises()

    const trigger = wrapper.findAll('button').find((node) => node.text().includes('查看证据'))
    expect(trigger).toBeDefined()
    ;(trigger?.element as HTMLElement).focus()
    await trigger?.trigger('click')
    await flushPromises()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(document.activeElement).toBe(trigger?.element)
    wrapper.unmount()
  })
})
