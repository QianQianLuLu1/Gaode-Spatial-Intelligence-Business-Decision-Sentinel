import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import EvidenceDrawer from '@/components/EvidenceDrawer.vue'
import type { CandidateSite, Evidence, StepResult } from '@/domain/site/types'

const candidate: CandidateSite = {
  id: 'c1',
  name: '五一广场 A 铺',
  address: '长沙市芙蓉区',
  lngLat: [112.98, 28.19],
  rent: 30_000,
  area: 50,
  leaseYears: 3,
  mallName: '',
  floor: '',
  entrance: '',
  steps: [],
}

function stepWith(evidence: Evidence[]): StepResult {
  return { id: 'competition', label: '竞争', gate: 'hard', status: 'fail', summary: '同类门店 57 家', evidence }
}

const evidence: Evidence = {
  id: 'c1-competition-3',
  stepId: 'competition',
  source: '高德',
  tool: 'maps_around_search',
  label: '咖啡门店 57',
  asOf: '2026-12-09T02:32:00.000Z',
  dataMode: 'realtime',
  proxy: false,
  payloadHash: 'h-12345678',
  pois: [
    {
      name: 'Manner 咖啡',
      type: '餐饮服务;咖啡厅',
      lngLat: [112.98, 28.19],
      uid: 'B001',
      typecode: '050500',
      tag: ['咖啡', '连锁'],
      rating: 4.6,
      cost: 28,
      tel: '0731-88888888',
      address: '五一大道 1 号',
    },
    { name: '瑞幸咖啡', type: '餐饮服务;咖啡厅', lngLat: [112.981, 28.191], uid: 'B002', distanceM: 90 },
  ],
}

function mountWith(step: StepResult) {
  return mount(EvidenceDrawer, {
    props: { mode: 'split', candidate, step, breadcrumb: ['长沙', '五一广场 A 铺', '竞争'] },
  })
}

describe('证据抽屉：单条 POI 下钻', () => {
  it('证据带点位时给出可展开的点位清单', () => {
    const wrapper = mountWith(stepWith([evidence]))
    expect(wrapper.text()).toContain('2 个点位')
    expect(wrapper.text()).toContain('Manner 咖啡')
    expect(wrapper.text()).toContain('★ 4.6')
    expect(wrapper.text()).toContain('90 m')
  })

  it('展开后逐字段展示分类码 / 标签 / 评分 / 人均 / 电话 / 地址', async () => {
    const wrapper = mountWith(stepWith([evidence]))
    const opens = wrapper.findAll('.poi-fact')
    expect(opens).toHaveLength(2)
    /* 两层 details 现在都受控（:open）；这里不传 expanded，默认全收起。
       内容仍随折叠态渲染，所以 textContent 断言不受影响——这正是不能给内容加 v-if 的原因。 */
    const firstRow = opens[0]
    const text = firstRow.text()
    expect(text).toContain('分类码')
    expect(text).toContain('050500')
    expect(text).toContain('标签')
    expect(text).toContain('咖啡 · 连锁')
    expect(text).toContain('评分')
    expect(text).toContain('4.6')
    expect(text).toContain('人均（元）')
    expect(text).toContain('28')
    expect(text).toContain('电话')
    expect(text).toContain('0731-88888888')
    expect(text).toContain('地址')
  })

  it('没有值的字段不出现占位符，避免把「上游没给」写成「—」', () => {
    const wrapper = mountWith(stepWith([evidence]))
    const sparse = wrapper.findAll('.poi-fact')[1].text()
    expect(sparse).not.toContain('评分')
    expect(sparse).not.toContain('人均（元）')
    expect(sparse).not.toContain('电话')
    expect(sparse).not.toContain('分类码')
    expect(sparse).not.toContain('—')
  })

  it('无点位的证据不出现点位清单，维持原证据行', () => {
    const wrapper = mountWith(stepWith([{ ...evidence, pois: undefined }]))
    expect(wrapper.text()).not.toContain('个点位')
    expect(wrapper.text()).toContain('咖啡门店 57')
  })
})
