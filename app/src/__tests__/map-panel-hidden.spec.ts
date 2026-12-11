import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { CandidateSite } from '@/domain/site/types'

/**
 * 0×0 尺寸守门（回归用例）。
 *
 * 报告面板/窄屏把地图容器压成 0×0 时，若继续建 AMap.Map + Loca，投影会按 0 视口
 * 算出 NaN 并抛 `Invalid Object: Pixel(NaN, NaN)`。这里锁两件事：
 *   1) 容器 0×0 时不申请建图（等首次可见再建）；
 *   2) 图例等 DOM 仍然照常输出，用户不会看到空白块。
 * jsdom 没有布局，挂载容器天然是 0×0，正好是这条路径。
 */

const acquireMap = vi.fn()

vi.mock('@/map/config', () => ({
  readMapConfig: () => ({
    enabled: true,
    version: '2.0',
    key: 'test-key',
    securityJsCode: 'test-code',
    serviceHost: null,
    styleProxy: null,
    offline: false,
    channel: 'local',
  }),
}))

vi.mock('@/map/runtime', () => ({
  acquireMap: (...args: unknown[]) => acquireMap(...args),
  releaseMap: vi.fn(),
  resumeMap: vi.fn(),
  pauseMap: vi.fn(),
  setCamera: vi.fn(),
}))

const { default: MapPanel } = await import('@/components/MapPanel.vue')

const candidate: CandidateSite = {
  id: 'c1',
  name: '测试铺',
  address: '长沙',
  lngLat: [112.98, 28.19],
  rent: 10000,
  area: 50,
  leaseYears: 3,
  mallName: '',
  floor: '',
  entrance: '',
  steps: [],
}

describe('地图面板 0×0 守门', () => {
  beforeEach(() => acquireMap.mockClear())

  it('容器 0×0 时不建图，图例照常渲染', async () => {
    const wrapper = mount(MapPanel, {
      props: { candidates: [candidate], selectedId: null, verdicts: { c1: 'drop' } },
    })
    await flushPromises()
    expect(acquireMap).not.toHaveBeenCalled()
    expect(wrapper.find('.map-legend').exists()).toBe(true)
  })
})
