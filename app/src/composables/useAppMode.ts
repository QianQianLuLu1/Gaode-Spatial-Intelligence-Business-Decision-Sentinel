import { ref, type Ref } from 'vue'
import { recordModeSwitch } from '@/telemetry'

/**
 * 统一入口的模式状态：选址工作台（work）与演示模式（demo）共用同一个页面与 URL。
 *
 * 模式只由 URL 的 `mode` 查询参数决定，切换时写回 URL，因此刷新后仍停留在当前模式。
 * 默认工作台：只有显式 `mode=demo` 才进演示，其余（缺省、空串、任意非法值）一律工作台。
 */
export type AppMode = 'work' | 'demo'

const PARAM = 'mode'

function readFromUrl(): AppMode {
  /* location 不可用（SSR、裁剪过的测试环境）时按默认模式走，不抛错。 */
  if (typeof location === 'undefined') return 'work'
  try {
    return new URLSearchParams(location.search).get(PARAM) === 'demo' ? 'demo' : 'work'
  } catch {
    return 'work'
  }
}

function writeToUrl(next: AppMode): void {
  if (typeof location === 'undefined' || typeof history === 'undefined') return
  try {
    const url = new URL(location.href)
    /* 工作台是默认模式，不留参数：裸入口与显式 ?mode=work 落到同一份 URL。 */
    if (next === 'demo') url.searchParams.set(PARAM, 'demo')
    else url.searchParams.delete(PARAM)
    /* replaceState 不产生历史记录；hash 与其余查询参数原样保留，工作台深链不丢。 */
    history.replaceState(history.state, '', url.toString())
  } catch {
    /* 跨域或沙箱下 replaceState 可能被拒：模式切换仍然生效，只是 URL 不同步。 */
  }
}

/* 模块级单例：两个模式的顶栏共享同一份状态，切换不需要事件总线。 */
const mode: Ref<AppMode> = ref(readFromUrl())

export function useAppMode(): { mode: Ref<AppMode>; setMode: (next: AppMode) => void } {
  function setMode(next: AppMode): void {
    /* 运行时兜底：非 'demo' 一律按工作台处理，防御 as 强转传进来的非法值。 */
    const target: AppMode = next === 'demo' ? 'demo' : 'work'
    if (mode.value === target) return
    /* S0 基线：模式切换次数与方向。`unexpected` 恒为 false——「以为会回工作台却没回」
       是用户主观预期，无法在切换发生的那一刻判定；该口径由验收时的手动走查给出，
       这里不伪造。埋点失败不得阻断切换（record 内部已 try/catch）。 */
    recordModeSwitch(mode.value, target, false)
    mode.value = target
    writeToUrl(target)
  }

  return { mode, setMode }
}

/** 仅供测试重置模块级单例，避免用例之间互相污染。 */
export function resetAppModeForTest(): void {
  mode.value = readFromUrl()
}
