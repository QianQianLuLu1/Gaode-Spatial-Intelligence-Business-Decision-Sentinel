import { computed, onScopeDispose, ref, type ComputedRef } from 'vue'
import { dominantMode, newestAsOf } from '@/domain/site/evidence'
import { getCapabilitySnapshot, subscribeCapabilities, type CapabilitySlot } from '@/map/capabilities'
import type { DataMode, StepResult } from '@/domain/site/types'

/**
 * 四态派生：把「任务级证据口径」与「能力级健康」合成界面可用的单一数据态。
 *
 * 为什么不读 `viewMachine.dataMode`：该字段在生产代码中从未被写入（只有测试写），
 * 默认值恒为 `unreachable`。`StatusBar.vue` 的 X-02 注释已经说明后果——
 * 渲染它等于把「不可达」当成状态显示。这里改从真实观测派生。
 *
 * 两条来源的分工：
 * - **任务级**（`dominantMode`）：这份报告/候选的证据到底是什么口径，按最弱档优先。
 *   这是「会不会误导决策」的那一维。
 * - **能力级**（capabilities 五槽）：此刻高德通道能不能用。这是「现在能不能刷新」的那一维。
 *
 * 二者不合成「最弱档」——它们回答不同问题，合成会掩盖「数据是样例但通道其实正常」
 * 这种真实组合。调用方按需取用。
 */
export interface DerivedDataMode {
  /** 任务级口径：无有效证据时为 null（界面显示「模式未知」，不谎报实时）。 */
  taskMode: DataMode | null
  /** 任务级最新取数时刻（ISO），无证据时为 null。 */
  taskAsOf: string | null
  /** 能力级口径：取 rest 槽——唯一由浏览器直调 REST 决定、且直接决定报告可不可信的槽。 */
  channelMode: DataMode
  /** 能力级原因码，用于 unreachable 时给可操作文案。 */
  channelReason: string
}

export function deriveDataMode(steps: StepResult[]): DerivedDataMode {
  const rest = getCapabilitySnapshot().rest
  return {
    taskMode: dominantMode(steps),
    taskAsOf: newestAsOf(steps),
    channelMode: rest.mode,
    channelReason: rest.reason,
  }
}

/** 指定槽位的能力态，供需要区分 basemap / poi / loca 的场景使用。 */
export function channelStateOf(slot: CapabilitySlot): { mode: DataMode; reason: string; at: string } {
  const state = getCapabilitySnapshot()[slot]
  return { mode: state.mode, reason: state.reason, at: state.at }
}

/**
 * 响应式订阅五槽快照。
 *
 * `capabilities.ts` 是模块级快照 + 订阅回调，不是 Vue 响应式源；这里在订阅回调里
 * 把快照写进一个 `ref`，组件就能像读普通响应式状态一样读它。
 * `onScopeDispose` 保证组件卸载时退订——KeepAlive 的 onDeactivated 不会卸载组件，
 * 所以这里不能只在 unmount 时清理；订阅本身无副作用残留，由 scope 统一回收即可。
 */
export function useChannelState(slot: CapabilitySlot = 'rest'): ComputedRef<{ mode: DataMode; reason: string; at: string }> {
  const snapshot = ref(getCapabilitySnapshot())
  const stop = subscribeCapabilities((next) => {
    snapshot.value = next
  })
  onScopeDispose(stop)
  return computed(() => {
    const state = snapshot.value[slot]
    return { mode: state.mode, reason: state.reason, at: state.at }
  })
}
