import { describe, it, expect } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import MapPanel from '@/components/MapPanel.vue'
import type { CandidateSite, Evidence, StepResult } from '@/domain/site/types'

function ev(extra: Partial<Evidence> = {}): Evidence {
  return {
    id: 'e1',
    stepId: 'competition',
    source: '高德 MCP',
    tool: 'maps_around_search',
    label: '证据',
    asOf: '2026-12-05T14:19:33.000Z',
    dataMode: 'realtime',
    proxy: false,
    payloadHash: 'h',
    ...extra,
  }
}

function step(id: CandidateSite['steps'][number]['id'], summary: string, evidence: Evidence[] = []): StepResult {
  return { id, label: summary, gate: 'hard', status: 'pass', summary, evidence }
}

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
  steps: [
    step('competition', '1,000 m 内同类门店 ≥20 家（阈值 12）', [ev()]),
    step('trade_area', '商场 3 个（密度代理）', [ev({ stepId: 'trade_area', proxy: true })]),
    step('access', '步行 800 m', [ev({ stepId: 'access' })]),
  ],
}

describe('地图面板图例', () => {
  it('无 JSAPI 配置时仍出图例，并逐项标来源 / 时间 / 模式 / 缺口', async () => {
    const wrapper = mount(MapPanel, {
      props: { candidates: [candidate], selectedId: null, verdicts: { c1: 'drop' } },
    })
    await flushPromises()
    const items = wrapper.findAll('.map-legend li')
    expect(items).toHaveLength(4)
    const text = wrapper.find('.map-legend').text()
    expect(text).toContain('高德 MCP')
    expect(text).toContain('实时')
    expect(text).toContain('无几何，未画')
    expect(text).toContain('代理圆 1 km')
    expect(wrapper.text()).toContain('坐标列表模式')
  })
})
