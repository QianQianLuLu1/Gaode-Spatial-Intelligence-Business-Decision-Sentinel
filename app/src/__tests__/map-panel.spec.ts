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
    const items = wrapper.findAll('.map-legend li[data-kind]')
    /* 图例固定六层：候选、商圈、竞争、可达、应急驾车、热力图；应急与热力无证据时如实记缺口。
       末尾另有一行 `legend-note`（代理指标口径），不是图层项，故按 data-kind 过滤。 */
    expect(items).toHaveLength(6)
    expect(wrapper.findAll('.map-legend .legend-note')).toHaveLength(1)
    const text = wrapper.find('.map-legend').text()
    expect(text).toContain('高德 MCP')
    expect(text).toContain('实时')
    expect(text).toContain('无几何，未画')
    expect(text).toContain('代理圆 1 km')
    expect(text).toContain('应急驾车线')
    /* 热力图例：无 POI 摘要时如实显示 0 点与缺口，不补数据。 */
    expect(text).toContain('热力图（0 点）')
    expect(wrapper.text()).toContain('坐标列表模式')
  })

  it('图例行可点并发出图层聚焦；说明行不可点', async () => {
    const wrapper = mount(MapPanel, {
      props: { candidates: [candidate], selectedId: null, verdicts: { c1: 'drop' } },
    })
    await flushPromises()
    const row = wrapper.find('.map-legend li[data-kind="competition"]')
    expect(row.classes()).toContain('clickable')
    expect(row.attributes('tabindex')).toBe('0')
    await row.trigger('click')
    expect(wrapper.emitted('focus-layer')).toEqual([['poi']])
    const note = wrapper.find('.map-legend .legend-note')
    expect(note.classes()).not.toContain('clickable')
    expect(note.attributes('role')).toBeUndefined()
  })
})
