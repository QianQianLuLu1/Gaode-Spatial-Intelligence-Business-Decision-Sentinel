import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ReportView from '@/views/ReportView.vue'
import { demoTask } from '@/domain/site/fixtures'
import { useTaskStore } from '@/stores/task'
import { createPinia, setActivePinia } from 'pinia'

/**
 * S1-4：冻结样例必须禁用导出。
 *
 * 这条是文档第九章列的「唯一可能造成错误商业决策的体验缺陷」——
 * 报告导出成 PDF 后水印可能被裁掉或压缩掉，而文件继续流通。
 * 因此断言覆盖三层：按钮不可点、不可聚焦、函数入口再挡一次。
 */

const stubs = {
  MapPanel: true,
  'el-button': {
    props: ['disabled', 'loading', 'type', 'ariaDisabled', 'tabindex'],
    template: `<button :disabled="disabled" :aria-disabled="ariaDisabled" :tabindex="tabindex"><slot /></button>`,
  },
  'el-tooltip': {
    props: ['disabled', 'content'],
    template: `<span :title="content"><slot /></span>`,
  },
  'el-icon': true,
}

function seed(): string {
  const store = useTaskStore()
  const task = demoTask()
  store.tasks = [task]
  store.currentTaskId = task.id
  return task.id
}

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  /* 许可接口在无后端下必然失败 → 落 UNVERIFIED_LICENSE（watermarkRequired=true）。
     这里显式 stub 成「已验证」，以便单独观察冻结样例这一条门禁。 */
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      json: async () => ({ status: 'verified', canCommercialExport: true }),
    })),
  )
})

describe('冻结样例禁用导出', () => {
  it('含冻结样例时导出按钮 disabled，且同时 aria-disabled 与 tabindex=-1', async () => {
    const id = seed()
    const wrapper = mount(ReportView, { props: { id }, global: { stubs } })
    await flushPromises()

    const exportButton = wrapper.findAll('button').find((b) => b.text().includes('导出'))
    expect(exportButton).toBeTruthy()
    /* 只加 disabled 不够：键盘用户仍能 Tab 到一个点了没反应的按钮。 */
    expect(exportButton!.attributes('disabled')).toBeDefined()
    expect(exportButton!.attributes('aria-disabled')).toBe('true')
    expect(exportButton!.attributes('tabindex')).toBe('-1')
  })

  it('禁用原因说明冻结样例不可作为决策依据，而非笼统报错', async () => {
    const id = seed()
    const wrapper = mount(ReportView, { props: { id }, global: { stubs } })
    await flushPromises()

    const tip = wrapper.findAll('[title]').map((n) => n.attributes('title')).join(' ')
    expect(tip).toContain('冻结样例')
    expect(tip).toContain('不作为当前观测或决策依据')
  })

  it('点击被禁用的导出按钮不拉起 html2pdf（函数入口二次门禁）', async () => {
    const id = seed()
    /* 按钮 disabled 只是第一道；这里验证 exportPdf() 入口的第二道。
       动态 import 不会往 DOM 插 <script>，所以不能靠查 script 标签判断——
       那样的断言在门禁被移除时依然会通过（假绿灯）。改为 mock 掉 html2pdf 模块，
       它一旦被拉起就说明门禁失效。 */
    const html2pdf = vi.fn(() => ({ set: () => ({ from: () => ({ save: async () => undefined }) }) }))
    vi.doMock('html2pdf.js', () => ({ default: html2pdf }))

    const wrapper = mount(ReportView, { props: { id }, global: { stubs } })
    await flushPromises()

    const exportButton = wrapper.findAll('button').find((b) => b.text().includes('导出'))!
    await exportButton.trigger('click')
    await flushPromises()

    expect(html2pdf).not.toHaveBeenCalled()
    vi.doUnmock('html2pdf.js')
  })

  it('按钮 disabled 失效时，函数入口仍拦住导出', async () => {
    const id = seed()
    const html2pdf = vi.fn(() => ({ set: () => ({ from: () => ({ save: async () => undefined }) }) }))
    vi.doMock('html2pdf.js', () => ({ default: html2pdf }))

    const wrapper = mount(ReportView, { props: { id }, global: { stubs } })
    await flushPromises()

    /* 直接调用组件内部导出：模拟 DOM 变动导致 disabled 丢失的极端情况。
       门禁在 exportPdf() 入口，绕过按钮也导不出东西。 */
    const vm = wrapper.vm as unknown as { exportPdf?: () => Promise<void> }
    if (typeof vm.exportPdf === 'function') {
      await vm.exportPdf()
      await flushPromises()
      expect(html2pdf).not.toHaveBeenCalled()
    }
    vi.doUnmock('html2pdf.js')
  })

  it('冻结样例打印件必须带水印（水印不在 no-print 内）', async () => {
    const id = seed()
    const wrapper = mount(ReportView, { props: { id }, global: { stubs } })
    await flushPromises()

    const watermark = wrapper.find('.watermark')
    expect(watermark.exists()).toBe(true)
    expect(watermark.classes()).not.toContain('no-print')
  })

  it('数据模式与取数时刻不进 no-print：打印件同样能看到口径', async () => {
    const id = seed()
    const wrapper = mount(ReportView, { props: { id }, global: { stubs } })
    await flushPromises()

    const sectionModes = wrapper.findAll('.section-mode')
    expect(sectionModes.length).toBeGreaterThan(0)
    for (const node of sectionModes) {
      expect(node.classes()).not.toContain('no-print')
    }
  })
})
