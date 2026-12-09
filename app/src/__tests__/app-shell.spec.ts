import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import AppShell from '@/components/AppShell.vue'
import { resetAppModeForTest, useAppMode } from '@/composables/useAppMode'

const routeState = vi.hoisted(() => ({ name: 'tasks' as string }))

vi.mock('vue-router', () => ({ useRoute: () => routeState }))

const stubs = {
  RouterLink: { template: '<a><slot /></a>' },
  RouterView: true,
  ElConfigProvider: { template: '<div><slot /></div>' },
  ElRadioGroup: { template: '<div><slot /></div>' },
  ElRadioButton: { template: '<label><slot /></label>' },
}

function mountShell(name = 'tasks') {
  setActivePinia(createPinia())
  routeState.name = name
  return mount(AppShell, { global: { stubs } })
}

describe('app shell mode switch', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    history.replaceState(null, '', '/workbench/')
    resetAppModeForTest()
  })

  it('顶栏给出工作/演示分段控件，工作为当前态，切换不再跳页', () => {
    const wrapper = mountShell()
    const pills = wrapper.findAll('.mode-pill')
    expect(pills).toHaveLength(2)

    const work = wrapper.find('.mode-pill.active')
    expect(work.text()).toBe('工作')
    expect(work.attributes('aria-current')).toBe('page')

    const demo = pills[1]
    expect(demo.text()).toBe('演示')
    /* 统一入口：切换只改 URL 参数，不再有 demo.html 跨页链接，也不开新标签页。 */
    expect(demo.element.tagName).toBe('BUTTON')
    expect(demo.attributes('href')).toBeUndefined()
    expect(demo.attributes('target')).toBeUndefined()
  })

  it('点「演示」切到演示模式并把 mode 写回 URL', async () => {
    const wrapper = mountShell()
    await wrapper.findAll('.mode-pill')[1].trigger('click')

    expect(useAppMode().mode.value).toBe('demo')
    expect(location.search).toContain('mode=demo')
  })

  it('进入工作台或报告时顶栏仍在，模式切换不丢', () => {
    const wrapper = mountShell('workbench')
    expect(wrapper.findAll('.mode-pill')).toHaveLength(2)
    expect(wrapper.find('.mode-pill.active').text()).toBe('工作')
  })

  it('模式切换不依赖 window.open，避免弹窗拦截', () => {
    const open = vi.spyOn(window, 'open')
    mountShell()
    expect(open).not.toHaveBeenCalled()
  })
})
