import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import PlaceSuggest from '@/components/PlaceSuggest.vue'
import type { DiscoverFetcher } from '@/services/discover'
import { setLocale } from '@/i18n'
import { installViewMachine, resetViewMachineForTest } from '@/composables/viewMachine'

const TIPS = {
  tips: [
    { id: 'B001', name: '国金中心', district: '芙蓉区', address: '解放西路188号' },
    { id: 'B002', name: '国金中心停车场', district: '芙蓉区', address: '' },
  ],
}

function mountSuggest(fetcher: DiscoverFetcher, disabled = false) {
  return mount(PlaceSuggest, {
    props: { modelValue: '', city: '长沙', fetcher, disabled },
    attachTo: document.body,
  })
}

beforeEach(() => {
  setLocale('zh')
  vi.useFakeTimers()
  /* 下拉的 Esc 已改由机器的 dismisser 消化：必须装上唯一的 window 监听。 */
  resetViewMachineForTest()
  installViewMachine()
})

afterEach(() => {
  resetViewMachineForTest()
  vi.useRealTimers()
})

describe('输入提示组件', () => {
  it('输入两字后防抖 300ms 才请求，逐字输入只发一次', async () => {
    const fetcher = vi.fn<DiscoverFetcher>(async () => TIPS)
    const wrapper = mountSuggest(fetcher)
    const input = wrapper.find('input')

    await input.setValue('国')
    await vi.advanceTimersByTimeAsync(300)
    expect(fetcher).not.toHaveBeenCalled()

    await input.setValue('国金')
    await vi.advanceTimersByTimeAsync(100)
    await input.setValue('国金中')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()

    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher).toHaveBeenCalledWith('maps_input_tips', { keywords: '国金中', city: '长沙' })
    expect(wrapper.findAll('[role="option"]')).toHaveLength(2)
    expect(wrapper.find('[role="combobox"]').attributes('aria-expanded')).toBe('true')
    wrapper.unmount()
  })

  it('↑↓ 移动高亮，Enter 选中并把名称回填给父组件', async () => {
    const fetcher = vi.fn<DiscoverFetcher>(async () => TIPS)
    const wrapper = mountSuggest(fetcher)
    const input = wrapper.find('input')

    await input.setValue('国金')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'Enter' })

    const select = wrapper.emitted('select')
    expect(select).toHaveLength(1)
    expect((select?.[0][0] as { name: string }).name).toBe('国金中心停车场')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['国金中心停车场'])
    wrapper.unmount()
  })

  it('Esc 收起下拉，不选中任何条目', async () => {
    const fetcher = vi.fn<DiscoverFetcher>(async () => TIPS)
    const wrapper = mountSuggest(fetcher)
    const input = wrapper.find('input')

    await input.setValue('国金')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(wrapper.findAll('[role="option"]')).toHaveLength(2)

    await input.trigger('keydown', { key: 'Escape' })
    expect(wrapper.findAll('[role="option"]')).toHaveLength(0)
    expect(wrapper.emitted('select')).toBeUndefined()
    wrapper.unmount()
  })

  it('提示请求失败只收下拉，不抛错也不留残影', async () => {
    const fetcher = vi.fn<DiscoverFetcher>(async () => {
      throw new Error('HTTP 500')
    })
    const wrapper = mountSuggest(fetcher)
    const input = wrapper.find('input')

    await input.setValue('国金')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()

    expect(wrapper.findAll('[role="option"]')).toHaveLength(0)
    expect(wrapper.find('[role="combobox"]').attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('禁用时不请求，也不弹下拉', async () => {
    const fetcher = vi.fn<DiscoverFetcher>(async () => TIPS)
    const wrapper = mountSuggest(fetcher, true)
    const input = wrapper.find('input')

    expect(input.attributes('disabled')).toBeDefined()
    await input.setValue('国金')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(fetcher).not.toHaveBeenCalled()
    expect(wrapper.findAll('[role="option"]')).toHaveLength(0)
    wrapper.unmount()
  })
})
