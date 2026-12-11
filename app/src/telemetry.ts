/**
 * 埋点与指标采集（T-P0-06）。
 *
 * 采集六族事件：`sentinel.runtime.change` / `sentinel.data.mode` /
 * `sentinel.camera.enter` / `sentinel.camera.exit` / `sentinel.perf.search` /
 * `sentinel.perf.longframe` / `sentinel.layer.context` / `sentinel.error`。
 *
 * S0 基线补齐的五项（文档第六章「埋点四态/步数/耗时」）：
 * `sentinel.perf.first-interactive`（首屏可交互）/ `sentinel.task.steps`（任务步数）/
 * `sentinel.mode.switch`（模式切换与非预期返回）/ `sentinel.data.mode.duration`（四态持续时长）/
 * `sentinel.perf.report`（报告生成耗时）。
 *
 * 硬约束：
 * 1. **绝不抛错、绝不阻塞主链路**：所有出口包 try/catch。
 * 2. **默认纯内存**：网络 sink 默认关闭且无 endpoint。启用需显式 configureSink。
 * 3. **离线零外联**：`file:` 协议与 offline 态下 sink 被硬禁用，
 *    否则会打破 work/check-offline-demo.mjs 对「0 HTTP/HTTPS 外联」的断言。
 * 4. **X-05 密钥零泄漏**：detail 字段名命中凭证形态时整字段丢弃；
 *    本模块不读写 localStorage，与 `sentinel.locale` / `sentinel.amap-keys.v1`
 *    这两个持久化键分属不同命名空间（事件名是瞬时内存值，永不落盘）。
 */

export type TelemetryDetail = Record<string, string | number | boolean>

export interface TelemetryEvent {
  name: string
  at: string
  detail?: TelemetryDetail
}

export interface TelemetrySinkConfig {
  endpoint: string
  enabled: boolean
}

export type SearchEntry = 'placesearch' | 'suggest' | 'rest'
export type LayerContextKind = 'amap-map' | 'webgl-renderer' | 'loca-layer'
export type LayerContextOp = 'create' | 'dispose'

const MAX_EVENTS = 500
const MAX_BATCH = 50
const LONG_FRAME_MS = 50
const FLUSH_INTERVAL_MS = 2_000

/** 凭证形态字段名：命中即整字段丢弃，绝不外发。精确匹配以免误伤 `keyword` 这类正常字段。 */
const SECRET_FIELD_RE =
  /^(key|jsapiKey|securityJsCode|webServiceKey|secret|token|jscode|scode|credential|password|authorization)$/i

const events: TelemetryEvent[] = []
const pending: TelemetryEvent[] = []
const layerContext = new Map<LayerContextKind, number>()
const sink: TelemetrySinkConfig = { endpoint: '', enabled: false }

let flushTimer: ReturnType<typeof setTimeout> | null = null
let stopLongFrame: (() => void) | null = null
let lastRuntime = 'none'

function scrub(detail: TelemetryDetail | undefined): TelemetryDetail | undefined {
  if (!detail) return undefined
  const out: TelemetryDetail = {}
  for (const [field, value] of Object.entries(detail)) {
    if (SECRET_FIELD_RE.test(field)) continue
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      out[field] = value
    }
  }
  return out
}

/** 记录一条事件。永不抛错。 */
export function record(name: string, detail?: TelemetryDetail): void {
  try {
    const event: TelemetryEvent = { name, at: new Date().toISOString() }
    const safe = scrub(detail)
    if (safe && Object.keys(safe).length > 0) event.detail = safe
    events.push(event)
    if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS)
    if (sinkBlocked()) {
      pending.length = 0
      return
    }
    pending.push(event)
    if (pending.length > MAX_EVENTS) pending.splice(0, pending.length - MAX_EVENTS)
    scheduleFlush()
  } catch {
    /* 埋点自身故障不得影响主链路。 */
  }
}

export function readEvents(): TelemetryEvent[] {
  return events.slice()
}

export function clearEvents(): void {
  events.length = 0
  pending.length = 0
}

export function configureSink(config: Partial<TelemetrySinkConfig>): void {
  if (typeof config.endpoint === 'string') sink.endpoint = config.endpoint.trim()
  if (typeof config.enabled === 'boolean') sink.enabled = config.enabled
}

export function getSinkConfig(): Readonly<TelemetrySinkConfig> {
  return { ...sink }
}

/**
 * sink 硬门禁：任一命中即绝不外发。
 * `file:` 与 offline 两条是保护 work/check-offline-demo.mjs 零外联断言的关键。
 */
export function sinkBlocked(): boolean {
  try {
    if (!sink.enabled || sink.endpoint.length === 0) return true
    if (typeof location === 'undefined') return true
    if (location.protocol === 'file:') return true
    if (isOffline()) return true
    return false
  } catch {
    return true
  }
}

function isOffline(): boolean {
  if (typeof location === 'undefined') return false
  if (location.protocol === 'file:') return true
  try {
    if (new URLSearchParams(location.search).has('offline')) return true
  } catch {
    /* search 不可解析时按非离线处理。 */
  }
  if (typeof window === 'undefined') return false
  const injected = (window as unknown as { __GE_AMAP_JSAPI__?: { offline?: boolean } }).__GE_AMAP_JSAPI__
  return injected?.offline === true
}

function scheduleFlush(): void {
  if (flushTimer !== null) return
  flushTimer = setTimeout(() => {
    flushTimer = null
    flush()
  }, FLUSH_INTERVAL_MS)
}

/** 立即把待发批次送出；sink 被禁用时直接丢弃，不产生任何请求。 */
export function flush(): void {
  try {
    if (flushTimer !== null) {
      clearTimeout(flushTimer)
      flushTimer = null
    }
    if (pending.length === 0) return
    const batch = pending.splice(0, MAX_BATCH)
    if (sinkBlocked()) return
    const body = JSON.stringify({ events: batch })
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      navigator.sendBeacon(sink.endpoint, body)
      return
    }
    void fetch(sink.endpoint, {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
      body,
    }).catch(() => {
      /* 上报失败静默丢弃：埋点不得阻塞主链路，也不得伪造送达。 */
    })
  } catch {
    /* 同上。 */
  }
}

/** 计时包装：成功与失败都落一条 `sentinel.perf.search`，失败后原样抛出。 */
export async function timeSearch<T>(
  entry: SearchEntry,
  run: () => Promise<T>,
  extra?: () => TelemetryDetail,
): Promise<T> {
  const started = nowMs()
  try {
    const result = await run()
    record('sentinel.perf.search', { entry, ms: elapsedMs(started), status: 'ok', ...(extra?.() ?? {}) })
    return result
  } catch (error) {
    record('sentinel.perf.search', { entry, ms: elapsedMs(started), status: 'error', ...(extra?.() ?? {}) })
    throw error
  }
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now()
}

function elapsedMs(started: number): number {
  return Math.round(nowMs() - started)
}

/**
 * 我方持有的句柄计数。
 * 注意口径：**无法观测高德 JSAPI 内部创建的 WebGL context**，这里只统计本项目自己
 * 创建/销毁的句柄（地图实例、Three.js 渲染器、LOCA 图层）。不得据此声称 GPU context 总数。
 */
export function recordLayerContext(kind: LayerContextKind, op: LayerContextOp): void {
  try {
    const current = layerContext.get(kind) ?? 0
    const next = op === 'create' ? current + 1 : Math.max(0, current - 1)
    layerContext.set(kind, next)
    record('sentinel.layer.context', { kind, op, total: next })
  } catch {
    /* 同上。 */
  }
}

export function layerContextCounts(): Record<string, number> {
  return Object.fromEntries(layerContext.entries())
}

/** 由实际信号推导 GC-3 运行时枚举；T-P0-08 落地后与此对齐。 */
export function currentRuntime(): 'static' | 'local-proxy' | 'offline' {
  if (isOffline()) return 'offline'
  if (typeof window === 'undefined') return 'static'
  const injected = (window as unknown as { __GE_AMAP_JSAPI__?: { serviceHost?: string } }).__GE_AMAP_JSAPI__
  return injected?.serviceHost ? 'local-proxy' : 'static'
}

export function recordRuntime(): void {
  try {
    const to = currentRuntime()
    const protocol = typeof location === 'undefined' ? 'unknown' : location.protocol
    record('sentinel.runtime.change', { from: lastRuntime, to, protocol })
    lastRuntime = to
  } catch {
    /* 同上。 */
  }
}

/** Vue 全局错误处理：只记错误名与来源，绝不记错误正文（可能含上游响应片段）。 */
export function telemetryErrorHandler(error: unknown, _instance: unknown, info: string): void {
  try {
    const name = error instanceof Error ? error.name : typeof error
    record('sentinel.error', { name, info: String(info).slice(0, 120) })
  } catch {
    /* 同上。 */
  }
}

/* ── S0 基线：首屏可交互 / 任务步数 / 模式切换 / 四态时长 / 报告耗时 ─────
 *
 * 这五项只服务「拿到可验收的数字」，不参与任何业务判定，也不产出结论。
 * 共同口径：全部经 record() 落内存环形缓冲，因此自动继承凭证字段剔除、
 * sink 硬门禁与离线零外联三条约束——这里不新增任何上报通道。
 */

/** 页面导航起点：首屏可交互时间从这里量起。模块加载即记，不等任何业务事件。 */
const bootAt = nowMs()

/**
 * 首屏可交互时间。`ms` 是自页面启动到「地图 complete 且首屏任务卡可点」的耗时。
 *
 * 调用方传 `entry`（`work` / `demo`）区分入口；同一入口重复调用只记第一次——
 * KeepAlive 切回模式会重新触发挂载，但那不是「首屏」，重复记会把 P75 拉低成假象。
 */
const firstInteractiveDone = new Set<string>()

export function recordFirstInteractive(entry: 'work' | 'demo'): void {
  try {
    if (firstInteractiveDone.has(entry)) return
    firstInteractiveDone.add(entry)
    record('sentinel.perf.first-interactive', { ms: elapsedMs(bootAt), entry })
  } catch {
    /* 同上。 */
  }
}

/**
 * 单次选址任务步数：从进入工作台到报告生成的点击/输入次数。
 *
 * `taskId` 只用于把同一次任务的多条事件串起来；`verdict` 记该任务的判定档位，
 * 便于区分「5 步走完 go」与「5 步走完 drop」——步数单独看会掩盖试错成本。
 *
 * 非有限数值一律丢弃：NaN 会穿过 scrub()（typeof NaN === 'number'），
 * 一旦进缓冲就会污染 P75/P95 基线，而基线正是 S0 的全部产出。
 */
export function recordTaskSteps(taskId: string, steps: number, verdict: string): void {
  try {
    const detail: TelemetryDetail = { taskId }
    if (Number.isFinite(steps)) detail.steps = steps
    if (verdict.length > 0) detail.verdict = verdict
    record('sentinel.task.steps', detail)
  } catch {
    /* 同上。 */
  }
}

/**
 * 模式切换。`unexpected` 标记「非预期返回」：用户以为会回到工作台却没回。
 *
 * 文档表 4 的口径是「20 人×10 次切换，统计『以为会回工作台却没回』」，
 * 因此这个布尔值必须由调用方按真实语义给，不能在这里推断。
 */
export function recordModeSwitch(from: string, to: string, unexpected: boolean): void {
  try {
    record('sentinel.mode.switch', { from, to, unexpected })
  } catch {
    /* 同上。 */
  }
}

/**
 * 四态持续时长：状态变更时结算上一态的驻留毫秒数。
 *
 * 状态源由调用方给（capabilities 五槽 / evidence 的 dominantMode），
 * 本模块不持有任何 dataMode 真源，避免埋点成为第二个状态源。
 * 同一态重复上报不结算——那不是一次真实的状态驻留。
 */
let lastMode: string | null = null
let lastModeAt = 0

export function recordModeDuration(mode: string): void {
  try {
    if (mode === lastMode) return
    if (lastMode !== null) {
      record('sentinel.data.mode.duration', { mode: lastMode, ms: elapsedMs(lastModeAt) })
    }
    lastMode = mode
    lastModeAt = nowMs()
  } catch {
    /* 同上。 */
  }
}

/**
 * 报告生成耗时。`sections` 记段落数，便于识别耗时是否随证据量线性增长。
 *
 * 非有限 ms 直接丢弃（理由同 recordTaskSteps）：基线数字不能被 NaN 污染。
 */
export function recordReportBuild(ms: number, sections: number): void {
  try {
    const detail: TelemetryDetail = {}
    if (Number.isFinite(ms)) detail.ms = Math.round(ms)
    if (Number.isFinite(sections)) detail.sections = sections
    record('sentinel.perf.report', detail)
  } catch {
    /* 同上。 */
  }
}

function startLongFrameMonitor(): void {
  if (typeof requestAnimationFrame !== 'function' || typeof cancelAnimationFrame !== 'function') return
  if (typeof performance === 'undefined' || typeof performance.now !== 'function') return
  let last = performance.now()
  let handle = 0
  const tick = (): void => {
    try {
      const current = performance.now()
      const delta = current - last
      last = current
      if (delta > LONG_FRAME_MS) {
        record('sentinel.perf.longframe', { ms: Math.round(delta), source: 'raf' })
      }
    } catch {
      /* 单帧测量失败不得中断监视循环。 */
    }
    handle = requestAnimationFrame(tick)
  }
  handle = requestAnimationFrame(tick)
  stopLongFrame = () => {
    cancelAnimationFrame(handle)
    stopLongFrame = null
  }
}

/** 启动埋点。两个入口（main.ts / demo/main.ts）都必须调用，否则离线包静默跳过。 */
export function initTelemetry(): void {
  try {
    recordRuntime()
    startLongFrameMonitor()
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flush()
      })
    }
    mountDebugApi()
  } catch {
    /* 埋点初始化失败不得阻止应用挂载。 */
  }
}

/**
 * 只读调试入口，与 debug.ts 的 `?ge_debug` 同门控。
 * 只暴露事件与计数，不含任何凭证：事件 detail 已在 record() 里做过凭证字段剔除。
 */
function mountDebugApi(): void {
  if (typeof window === 'undefined' || typeof location === 'undefined') return
  let params: URLSearchParams
  try {
    params = new URLSearchParams(location.search)
  } catch {
    return
  }
  if (!params.has('ge_debug')) return
  ;(window as unknown as Record<string, unknown>).__GE_TELEMETRY__ = {
    events: () => readEvents(),
    clear: () => clearEvents(),
    layerContext: () => layerContextCounts(),
    sink: () => getSinkConfig(),
    sinkBlocked: () => sinkBlocked(),
    runtime: () => currentRuntime(),
  }
}

/** 测试与回滚用：停掉长帧监视并清空缓冲。 */
export function stopTelemetry(): void {
  try {
    stopLongFrame?.()
    if (flushTimer !== null) {
      clearTimeout(flushTimer)
      flushTimer = null
    }
    clearEvents()
    layerContext.clear()
    lastRuntime = 'none'
    /* S0 新增的三处模块级状态一并复位，否则用例之间会互相污染
       （首屏已记过就再也记不到、上一态残留导致 duration 结算出脏值）。 */
    firstInteractiveDone.clear()
    lastMode = null
    lastModeAt = 0
  } catch {
    /* 同上。 */
  }
}
