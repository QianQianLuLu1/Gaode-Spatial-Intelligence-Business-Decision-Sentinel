import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SourceBadge from '@/components/SourceBadge.vue'
import { formatShortTime } from '@/lib/time'
import { setLocale } from '@/i18n'

describe('证据时间格式', () => {
  it('把 ISO 时间格式化为 MM-DD HH:mm', () => {
    const local = new Date(2026, 11, 9, 10, 32, 5)
    expect(formatShortTime(local.toISOString())).toBe('12-09 10:32')
  })

  it('空值 / 不可解析返回 null，不伪造当前时间', () => {
    expect(formatShortTime(null)).toBeNull()
    expect(formatShortTime('')).toBeNull()
    expect(formatShortTime('not-a-date')).toBeNull()
  })
})

describe('SourceBadge 统一来源徽标', () => {
  beforeEach(() => setLocale('zh'))

  const asOf = new Date(2026, 11, 9, 10, 32).toISOString()

  it('实时：模式 / 来源 / 时间三段齐全，且是 role=status 整体语义', () => {
    const wrapper = mount(SourceBadge, { props: { mode: 'realtime', asOf } })
    expect(wrapper.text()).toBe('实时 · 高德 · 12-09 10:32')
    expect(wrapper.attributes('role')).toBe('status')
    expect(wrapper.attributes('aria-atomic')).toBe('true')
    expect(wrapper.classes()).toContain('mode-realtime')
  })

  it('四种数据模式各自出形状类，冻结样例不复用实时样式', () => {
    const modes = ['realtime', 'cached', 'frozen-sample', 'unreachable'] as const
    const tones = ['mode-realtime', 'mode-cached', 'mode-frozen', 'mode-unreachable']
    modes.forEach((mode, index) => {
      const wrapper = mount(SourceBadge, { props: { mode } })
      expect(wrapper.classes()).toContain(tones[index])
    })
  })

  it('代理指标显式标注，不与直接观测混排', () => {
    const wrapper = mount(SourceBadge, { props: { mode: 'realtime', asOf, viaProxy: true } })
    expect(wrapper.text()).toContain('代理')
  })

  it('不可达时展示截断原因，title 保留全文', () => {
    const reason = '未配置高德 Web 服务 Key（设置页可填），当前无法发起周边检索'
    const wrapper = mount(SourceBadge, { props: { mode: 'unreachable', reason } })
    expect(wrapper.text()).toContain('不可达')
    expect(wrapper.text()).toContain('…')
    expect(wrapper.attributes('title')).toContain(reason)
  })

  it('非不可达模式不展示原因，避免把上游噪音当结论', () => {
    const wrapper = mount(SourceBadge, { props: { mode: 'realtime', reason: 'ignored' } })
    expect(wrapper.text()).not.toContain('ignored')
  })

  it('模式缺失与时间缺失都给出明确文案，不吞成空串', () => {
    const wrapper = mount(SourceBadge, { props: { mode: null, asOf: null } })
    expect(wrapper.text()).toContain('模式未知')
    expect(wrapper.text()).toContain('时间未知')
    expect(wrapper.classes()).toContain('mode-unknown')
  })
})
