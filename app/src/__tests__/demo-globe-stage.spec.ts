import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import GlobeStage from '@/demo/globe/GlobeStage.vue'

const world = { type: 'FeatureCollection' as const, features: [] }
const cities = [{ id: 'c1', zh: '长沙', en: 'Changsha', country: '中国', lat: 28.2, lon: 112.9 }]

describe('globe stage fallback', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('WebGL 不可用时进入 unsupported，给出可读替代路径而不是抛异常', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const wrapper = mount(GlobeStage, { props: { world, cities } })
    await new Promise((resolve) => setTimeout(resolve, 20))

    const status = wrapper.find('#globe-status')
    expect(status.attributes('data-status')).toBe('unsupported')
    expect(status.text()).toContain('不支持 WebGL')
  })
})
