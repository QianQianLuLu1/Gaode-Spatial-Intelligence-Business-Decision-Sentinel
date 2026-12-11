import type { DataMode } from '@/domain/site/types'
import { readMapConfig } from '@/map/config'
import { loadAmapKeys, type AmapKeys } from '@/services/keys'
import { record, recordModeDuration } from '@/telemetry'

/**
 * 能力五槽健康状态（L0 分层降级）。
 *
 * 设计约束（与 INV-1/INV-3 对齐）：
 * - 只描述「能力当前是否可用」，不产出任何结论，也不给域层提供输入；
 * - `realtime` 只在上游/JSAPI 真正成功后才写；未加载、未调用、失败一律 `unreachable`
 *   （`unreachable` 不带数据，界面不得据此显示假值）；
 * - `tileFallback` 是「离线矢量草图可用性」，用的是本地已有坐标（等价 cached 语义），
 *   **不代表上游成功**，因此永远不写 `realtime`；
 * - 订阅者拿到的是不可变快照，任何写入都整体替换，避免组件间共享可变对象。
 */
export const CAPABILITY_SLOTS = ['basemap', 'poi', 'loca', 'rest', 'tileFallback'] as const
export type CapabilitySlot = (typeof CAPABILITY_SLOTS)[number]

export const CAPABILITY_REASONS = [
  'OK',
  'NOT_CALLED',
  'NO_JSAPI_KEY',
  'NO_SECURITY_CODE',
  'NO_SERVICE_KEY',
  'LOAD_FAILED',
  'SECURITY_FAILED',
  'API_MISMATCH',
  /** Key 与平台不符：把 Web 服务 Key 填进了 JS API 位置（或反之）。与 SECURITY_FAILED 的修复动作不同，不能合并。 */
  'KEY_PLATFORM_MISMATCH',
  'UPSTREAM_UNREACHABLE',
  'WEBGL_UNAVAILABLE',
  'FILE_PROTOCOL',
  'SKETCH_READY',
  'NO_SKETCH_DATA',
  /** 服务端代理通道：Web 服务 Key 由服务端持有，本机不需要也不应配置。 */
  'PROXY_SAFE',
  /** 静态托管通道：Key 以明文进入浏览器，属该通道的固有代价（非故障）。 */
  'KEY_EXPOSED',
] as const
export type CapabilityReason = (typeof CAPABILITY_REASONS)[number]

export interface CapabilityState {
  mode: DataMode
  reason: CapabilityReason
  /** 最近一次状态写入时间（ISO）。 */
  at: string
}

export type CapabilitySnapshot = Record<CapabilitySlot, CapabilityState> & { updatedAt: string }

type Listener = (snapshot: CapabilitySnapshot) => void

const listeners = new Set<Listener>()

function nowIso(): string {
  return new Date().toISOString()
}

function stateOf(mode: DataMode, reason: CapabilityReason): CapabilityState {
  return { mode, reason, at: nowIso() }
}

function currentProtocol(): string {
  return typeof location === 'undefined' ? '' : String(location.protocol || '')
}

function jsapiSlotState(keys: AmapKeys, protocol: string): CapabilityState {
  if (protocol === 'file:') return stateOf('unreachable', 'FILE_PROTOCOL')
  if (keys.jsapiKey.length === 0) return stateOf('unreachable', 'NO_JSAPI_KEY')
  if (keys.securityJsCode.length === 0) return stateOf('unreachable', 'NO_SECURITY_CODE')
  /* 已配置但尚未加载：不预支 realtime。 */
  return stateOf('unreachable', 'NOT_CALLED')
}

/**
 * REST 槽初始态：代理通道由服务端持 Key，本机缺 Key 不是故障（PROXY_SAFE）；
 * 静态通道缺 Key 才是真的不可用。两种情况都不预支 realtime。
 */
function restSlotState(keys: AmapKeys, channel: 'proxy' | 'local'): CapabilityState {
  if (keys.webServiceKey.length > 0) return stateOf('unreachable', 'NOT_CALLED')
  if (channel === 'proxy') return stateOf('unreachable', 'PROXY_SAFE')
  return stateOf('unreachable', 'NO_SERVICE_KEY')
}

/** 通道安全口径：代理通道 Key 不进浏览器（PROXY_SAFE）；静态通道必然明文进浏览器（KEY_EXPOSED）。 */
export function channelReason(channel: 'proxy' | 'local'): CapabilityReason {
  return channel === 'proxy' ? 'PROXY_SAFE' : 'KEY_EXPOSED'
}

/** 五槽初始态：只读本机 Key、协议与通道，不触发任何网络。 */
export function applyEnvironment(
  keys: AmapKeys = loadAmapKeys(),
  protocol: string = currentProtocol(),
  channel: 'proxy' | 'local' = readMapConfig().channel,
): void {
  const jsapi = jsapiSlotState(keys, protocol)
  setSlots({
    basemap: jsapi,
    poi: jsapi,
    loca: jsapi,
    rest: restSlotState(keys, channel),
    /* 草图可用性由 MapPanel 依据「是否有可画坐标」写入；未知前不谎报可用。 */
    tileFallback: stateOf('unreachable', 'NO_SKETCH_DATA'),
  })
  emit()
}

let snapshot: CapabilitySnapshot = {
  basemap: stateOf('unreachable', 'NO_JSAPI_KEY'),
  poi: stateOf('unreachable', 'NO_JSAPI_KEY'),
  loca: stateOf('unreachable', 'NO_JSAPI_KEY'),
  rest: stateOf('unreachable', 'NO_SERVICE_KEY'),
  tileFallback: stateOf('unreachable', 'NO_SKETCH_DATA'),
  updatedAt: nowIso(),
}

function setSlots(partial: Partial<Record<CapabilitySlot, CapabilityState>>): void {
  snapshot = { ...snapshot, ...partial, updatedAt: nowIso() }
}

function emit(): void {
  for (const listener of listeners) {
    try {
      listener(snapshot)
    } catch {
      /* 单个订阅者异常不得影响其余订阅者与地图主链路。 */
    }
  }
}

export function getCapabilitySnapshot(): CapabilitySnapshot {
  return snapshot
}

export function getSlot(slot: CapabilitySlot): CapabilityState {
  return snapshot[slot]
}

export function subscribeCapabilities(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** 单个槽写入；mode/reason 由调用方按事实给出，不在这里做“兜底美化”。 */
export function setCapability(slot: CapabilitySlot, mode: DataMode, reason: CapabilityReason): void {
  setSlots({ [slot]: stateOf(mode, reason) })
  emit()
  /* 埋点走唯一 choke point：141 处 dataMode 读写不必逐个插桩。 */
  record('sentinel.data.mode', { slot, mode, reason })
  /* S0 基线：四态驻留时长。结算的是「当前任务所处数据态」，取 rest 槽作代表——
     它是唯一由浏览器直调 REST 决定、且直接决定报告可不可信的槽。
     时长按「最弱档」口径不成立（各槽独立），故只取代表槽，不合成跨槽结论。 */
  if (slot === 'rest') recordModeDuration(mode)
}

/** JSAPI 加载并建图成功：底图、POI、LOCA 三槽共用同一次加载结果。 */
export function markJsapiReady(locaReady: boolean): void {
  setSlots({
    basemap: stateOf('realtime', 'OK'),
    poi: stateOf('realtime', 'OK'),
    loca: locaReady ? stateOf('realtime', 'OK') : stateOf('unreachable', 'LOAD_FAILED'),
  })
  emit()
}

/**
 * JSAPI 或建图失败：按错误文本归类原因码，全部落 `unreachable`。
 * 不重试、不伪造、不写 realtime —— 草图模式由调用方接管。
 *
 * 分类顺序有意义，**平台不匹配必须先于安全密钥判断**：
 * 旧正则 `/SCODE|SECURITY|USERKEY_PLAT/i` 把 `USERKEY_PLAT_NOMATCH` 一并吞进
 * `SECURITY_FAILED`，于是「把 Web 服务 Key 填进了 JS API 位置」这个最常见的失败
 * 会显示成「安全密钥错误」——用户会去重配安全密钥，而真正要换的是 Key 平台。
 * 两种原因码对应的修复动作完全不同，不能合并。
 */
export function markJsapiFailed(message: string): void {
  const text = message || ''
  const reason: CapabilityReason = /USERKEY_PLAT|INVALID_USER_KEY/i.test(text)
    ? 'KEY_PLATFORM_MISMATCH'
    : /SCODE|SECURITY/i.test(text)
      ? 'SECURITY_FAILED'
      : /WEBGL|WebGL|context/i.test(text)
        ? 'WEBGL_UNAVAILABLE'
        : 'LOAD_FAILED'
  setSlots({
    basemap: stateOf('unreachable', reason),
    poi: stateOf('unreachable', reason),
    loca: stateOf('unreachable', reason),
  })
  emit()
}

export function markLocaUnavailable(reason: CapabilityReason = 'LOAD_FAILED'): void {
  setCapability('loca', 'unreachable', reason)
}

export function markRestSuccess(): void {
  setCapability('rest', 'realtime', 'OK')
}

export function markRestFailure(reason: CapabilityReason = 'UPSTREAM_UNREACHABLE'): void {
  setCapability('rest', 'unreachable', reason)
}

/** 离线草图：有可画坐标 → cached（本地已有数据，带采集时间语义）；无坐标 → unreachable。 */
export function markSketch(hasCoordinates: boolean): void {
  setCapability(
    'tileFallback',
    hasCoordinates ? 'cached' : 'unreachable',
    hasCoordinates ? 'SKETCH_READY' : 'NO_SKETCH_DATA',
  )
}

/** 清 Key / 改 Key 后重算五槽（不触发网络）。 */
export function resetCapabilities(): void {
  applyEnvironment()
}

export function isCapabilityReason(value: unknown): value is CapabilityReason {
  return typeof value === 'string' && (CAPABILITY_REASONS as readonly string[]).includes(value)
}
