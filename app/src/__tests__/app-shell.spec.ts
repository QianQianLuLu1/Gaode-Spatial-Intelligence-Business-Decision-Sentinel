import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import AppShell from '@/components/AppShell.vue'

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
  })

  it('顶栏同时给出“工作”当前态与新标签页“演示”入口', () => {
    const wrapper = mountShell()
    const pills = wrapper.findAll('.mode-pill')
    expect(pills).toHaveLength(2)

    const work = wrapper.find('.mode-pill.active')
    expect(work.text()).toBe('工作')
    expect(work.attributes('aria-current')).toBe('page')

    const demo = wrapper.find('a.mode-pill')
    expect(demo.text()).toBe('演示')
    /* 静态部署口径：相对链接 demo.html，serve.mjs 与 GitHub Pages 均可解析。 */
    expect(demo.attributes('href')).toBe('demo.html')
    expect(demo.attributes('target')).toBe('_blank')
    expect(demo.attributes('rel')).toContain('noopener')
  })

  it('进入工作台或报告时顶栏仍在，模式切换不丢', () => {
    const wrapper = mountShell('workbench')
    expect(wrapper.findAll('.mode-pill')).toHaveLength(2)
    expect(wrapper.find('.mode-pill.active').text()).toBe('工作')
  })

  it('演示入口不依赖 window.open，避免弹窗拦截', () => {
    const open = vi.spyOn(window, 'open')
    mountShell()
    expect(open).not.toHaveBeenCalled()
  })
})
