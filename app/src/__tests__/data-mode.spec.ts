import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import DataModeBadge from '@/components/DataModeBadge.vue'
import DataModeBanner from '@/components/DataModeBanner.vue'
import { applyEnvironment } from '@/map/capabilities'
import { EMPTY_KEYS } from '@/services/keys'
import { deriveDataMode } from '@/composables/dataMode'
import type { DataMode, StepResult } from '@/domain/site/types'

beforeEach(() => {
  localStorage.clear()
  applyEnvironment(EMPTY_KEYS, 'https:')
})

/* ── 派生层：不读 viewMachine.dataMode ─────────────────────────── */

/**
 * 夹具必须过 `isValidEvidence`：它要求 source/tool/asOf/dataMode/proxy/payloadHash
 * 六项齐全，缺一项该证据就被剔除——dominantMode 会因此返回 null。
 */
function step(mode: DataMode, asOf = '2026-12-03T17:25:57.226Z'): StepResult {
  return {
    id: 'geo',
    label: '地理编码',
    status: 'ok',
    evidence: [
      {
        id: `ev-${mode}-${asOf}`,
        label: '证据',
        source: 'amap',
        tool: 'maps_geo',
        asOf,
        dataMode: mode,
        proxy: false,
        payloadHash: 'h-00000000',
      },
    ],
  } as unknown as StepResult
}

describe('四态派生', () => {
  it('任务级取最弱档：混合口径时冻结样例优先，绝不说成实时', () => {
    const derived = deriveDataMode([step('realtime'), step('frozen-sample')])
    expect(derived.taskMode).toBe('frozen-sample')
  })

  it('无有效证据时 taskMode 为 null，不谎报实时', () => {
    const derived = deriveDataMode([])
    expect(derived.taskMode).toBeNull()
    expect(derived.taskAsOf).toBeNull()
  })

  it('任务级最新取数时刻取所有证据里的最新一条', () => {
    const derived = deriveDataMode([
      step('realtime', '2026-12-01T00:00:00.000Z'),
      step('realtime', '2026-12-05T00:00:00.000Z'),
    ])
    expect(derived.taskAsOf).toBe('2026-12-05T00:00:00.000Z')
  })

  it('能力级取 rest 槽，携带原因码供横幅给可操作文案', () => {
    const derived = deriveDataMode([])
    expect(derived.channelMode).toBe('unreachable')
    expect(derived.channelReason).toBe('NO_SERVICE_KEY')
  })
})

/* ── DataModeBadge ─────────────────────────────────────────────── */

describe('DataModeBadge', () => {
  it('四态各有独立形状编码，颜色不是唯一区分', () => {
    const tones = (['realtime', 'cached', 'frozen-sample', 'unreachable'] as DataMode[]).map((mode) => {
      const wrapper = mount(DataModeBadge, { props: { mode } })
      const el = wrapper.find('.dm-badge')
      expect(el.classes()).toContain(`mode-${mode === 'frozen-sample' ? 'frozen' : mode}`)
      /* 形状节点必须存在：色觉障碍用户靠它区分。 */
      expect(wrapper.find('.shape').exists()).toBe(true)
      return el.classes().join(' ')
    })
    expect(new Set(tones).size).toBe(4)
  })

  it('模式未知时不套用任何已知态的类', () => {
    const wrapper = mount(DataModeBadge, { props: { mode: null } })
    expect(wrapper.find('.dm-badge').classes()).toContain('mode-unknown')
  })

  it('传入采集时间时常显，不折叠', () => {
    const wrapper = mount(DataModeBadge, {
      props: { mode: 'frozen-sample', asOf: '2026-12-03T17:25:57.226Z' },
    })
    expect(wrapper.find('.time').exists()).toBe(true)
    expect(wrapper.find('.time').text().length).toBeGreaterThan(0)
  })

  it('作为 status 区域播报整句，屏幕阅读器不只读数字', () => {
    const wrapper = mount(DataModeBadge, { props: { mode: 'realtime' } })
    const el = wrapper.find('.dm-badge')
    expect(el.attributes('role')).toBe('status')
    expect(el.attributes('aria-atomic')).toBe('true')
  })
})

/* ── DataModeBanner ────────────────────────────────────────────── */

describe('DataModeBanner', () => {
  it('冻结样例强制显示原始采集时间与「不作为决策依据」', () => {
    const wrapper = mount(DataModeBanner, {
      props: { mode: 'frozen-sample', asOf: '2026-12-03T17:25:57.226Z' },
    })
    const text = wrapper.text()
    expect(text).toContain('演示数据')
    expect(text).toContain('不作为当前观测或决策依据')
    /* formatShortTime 按本地时区渲染 `MM-DD HH:mm`，跨时区跑测试时日期会变，
       因此断言格式而不是具体日期——格式漂移才是真正要防的回归。 */
    expect(text).toMatch(/\d{2}-\d{2} \d{2}:\d{2}/)
  })

  it('冻结样例的采集时间不折叠：移动端同样常显', () => {
    const wrapper = mount(DataModeBanner, {
      props: { mode: 'frozen-sample', asOf: '2026-12-03T17:25:57.226Z' },
    })
    /* 不使用 <details>/v-if 之类会把时间收起的结构。 */
    expect(wrapper.find('details').exists()).toBe(false)
    expect(wrapper.find('.text').text()).toMatch(/\d{2}-\d{2} \d{2}:\d{2}/)
  })

  it('冻结样例不提供任何动作按钮：只能浏览，不能导出或刷新成实时', () => {
    const wrapper = mount(DataModeBanner, {
      props: { mode: 'frozen-sample', asOf: '2026-12-03T17:25:57.226Z' },
    })
    expect(wrapper.findAll('button')).toHaveLength(0)
  })

  it('不可达时按原因给三选一动作，而不是一律「去设置」', () => {
    const missing = mount(DataModeBanner, { props: { mode: 'unreachable', reason: 'NO_SERVICE_KEY' } })
    expect(missing.text()).toContain('去设置填密钥')
    expect(missing.text()).not.toContain('查看该填哪类 Key')

    const platform = mount(DataModeBanner, {
      props: { mode: 'unreachable', reason: 'KEY_PLATFORM_MISMATCH' },
    })
    expect(platform.text()).toContain('查看该填哪类 Key')
    /* 平台不匹配必须给出「该填哪类 Key」的具体说明，否则用户会盲目重填。 */
    expect(platform.text()).toContain('Web 端（JS API）Key')
    expect(platform.text()).toContain('不能互换')
  })

  it('不可达文案不出现错误码原文，也不出现 undefined/null/Error:', () => {
    const wrapper = mount(DataModeBanner, {
      props: { mode: 'unreachable', reason: 'UPSTREAM_UNREACHABLE' },
    })
    const text = wrapper.text()
    expect(text).not.toContain('UPSTREAM_UNREACHABLE')
    expect(text).not.toMatch(/undefined|null|Error:/)
  })

  it('不可达时不携带任何数据：横幅只有文案与动作', () => {
    const wrapper = mount(DataModeBanner, { props: { mode: 'unreachable', reason: 'UPSTREAM_UNREACHABLE' } })
    expect(wrapper.text()).toContain('未取得任何数据')
    expect(wrapper.findAll('button').length).toBeGreaterThan(0)
  })

  it('动作按钮派发对应事件，供宿主接住', async () => {
    const wrapper = mount(DataModeBanner, { props: { mode: 'unreachable', reason: 'NO_JSAPI_KEY' } })
    await wrapper.findAll('button')[0].trigger('click')
    expect(wrapper.emitted('open-settings')).toBeTruthy()
  })

  it('实时态说明数据来自高德实时检索并带采集时刻', () => {
    const wrapper = mount(DataModeBanner, {
      props: { mode: 'realtime', asOf: '2026-12-10T08:00:00.000Z' },
    })
    expect(wrapper.text()).toContain('高德实时检索')
    expect(wrapper.findAll('button')).toHaveLength(0)
  })
})
