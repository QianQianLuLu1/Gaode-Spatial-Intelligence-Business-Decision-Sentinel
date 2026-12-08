import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useTaskStore } from '@/stores/task'
import WorkbenchView from '@/views/WorkbenchView.vue'
import ReportView from '@/views/ReportView.vue'

const push = vi.hoisted(() => vi.fn())
const message = vi.hoisted(() => ({
  warning: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))

/* 视图层已引入 useRoute（?evidence= 双向锚点）；mock 保留真实模块其余导出，只固定 push 与空路由态。 */
vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRouter: () => ({ push }), useRoute: () => ({ query: {}, hash: '' }) }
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
}

function seed() {
  setActivePinia(createPinia())
  const store = useTaskStore()
  store.load()
  return store
}

describe('workbench flow', () => {
  beforeEach(() => {
    push.mockClear()
    message.warning.mockClear()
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
    store.dataMode = 'demo'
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
