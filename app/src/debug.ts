import { currentLocale } from '@/i18n'
import { translate } from '@/i18n/translate'
import {
  getCapabilitySnapshot,
  resetCapabilities,
  type CapabilitySnapshot,
  type CapabilitySlot,
} from '@/map/capabilities'

/**
 * 主链路调试入口（仅在 URL 带 `?ma_debug` / `?ge_debug` 时挂载）。
 *
 * 硬约束：调试对象**只输出状态与原因码**，绝不输出 Key、安全密钥、
 * 完整请求头或上游原始响应；能力矩阵的序列化因此只能来自 capabilities 模块。
 */
export interface GeEvent {
  name: string
  at: string
  detail?: Record<string, string | number | boolean>
}

interface MaDebugApi {
  capabilities: () => CapabilitySnapshot
  describe: () => Array<{ slot: CapabilitySlot; mode: string; reason: string; at: string }>
  reset: () => CapabilitySnapshot
}

interface GeDebugApi {
  events: () => GeEvent[]
  record: (name: string, detail?: GeEvent['detail']) => void
  clear: () => void
  markMapInstance: (id: string) => void
  mapInstances: () => string[]
}

const MAX_EVENTS = 200
const events: GeEvent[] = []
const instances: string[] = []

function describe(snapshot: CapabilitySnapshot): Array<{ slot: CapabilitySlot; mode: string; reason: string; at: string }> {
  const locale = currentLocale()
  return (Object.keys(snapshot) as Array<keyof CapabilitySnapshot>)
    .filter((key): key is CapabilitySlot => key !== 'updatedAt')
    .map((slot) => ({
      slot,
      mode: translate(locale, `domain.dataMode.${snapshot[slot].mode}`) || snapshot[slot].mode,
      reason: translate(locale, `capability.reason.${snapshot[slot].reason}`),
      at: snapshot[slot].at,
    }))
}

export function recordGeEvent(name: string, detail?: GeEvent['detail']): void {
  events.push({ name, at: new Date().toISOString(), ...(detail ? { detail } : {}) })
  if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS)
}

/** 建图实例计数：用于验收「切换抽屉/图层不重建地图」这条不变量。 */
export function markMapInstance(id: string): void {
  instances.push(id)
  if (instances.length > 20) instances.splice(0, instances.length - 20)
  recordGeEvent('map-instance', { id, total: instances.length })
}

export function initDebugPanels(search: string = typeof location === 'undefined' ? '' : location.search): void {
  if (typeof window === 'undefined') return
  const params = new URLSearchParams(search)
  const target = window as unknown as Record<string, unknown>

  if (params.has('ma_debug')) {
    const api: MaDebugApi = {
      capabilities: () => getCapabilitySnapshot(),
      describe: () => describe(getCapabilitySnapshot()),
      reset: () => {
        resetCapabilities()
        return getCapabilitySnapshot()
      },
    }
    target.__MA = api
    recordGeEvent('debug-ma-on')
  }

  if (params.has('ge_debug')) {
    const api: GeDebugApi = {
      events: () => events.slice(),
      record: (name, detail) => recordGeEvent(name, detail),
      clear: () => events.splice(0, events.length),
      markMapInstance: (id) => markMapInstance(id),
      mapInstances: () => instances.slice(),
    }
    target.__GE = api
    recordGeEvent('debug-ge-on')
  }
}
