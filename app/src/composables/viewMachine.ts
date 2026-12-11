import { computed, ref, type Ref } from 'vue'
import { record } from '@/telemetry'
import { DEFAULT_PRESET, isCameraPreset, type CameraPreset } from '@/map/cameraPresets'

/**
 * 统一视图状态机与返回栈（T-P0-03）。
 *
 * 状态形状严格取 GC-4；返回栈条目严格取 GC-5 的四类。
 * 非法迁移在 reducer 内拦截：状态不变、写 `degradeReason`、落一条埋点。
 *
 * 硬约束：
 * - `runtime` / `dataMode` 只能由数据层写入；UI 侧 `dispatch()` 用运行时白名单拒绝它们。
 * - 相机态、图层开关、面板让位**不入栈**；栈条目只有任务 / 候选详情 / 证据节点 / 设置面板。
 * - 入栈用 `pushState` **同 URL**：hash 不变，vue-router 的 hash history 不受影响。
 *   不用 `replaceState`——`app-mode.spec.ts` 断言其调用次数。
 * - 报告面板不是 GC-5 的四类之一，**不入栈**；其关闭走 `pop()` 的 panel 分支。
 * - `camera`（2d/3d/god）与 `cameraPreset`（city/street/overview/demo）是**两个维度**：
 *   前者是地图/舞台的互斥态（决定谁让位），后者是镜头数值档位。
 *   顶部任务栏**不读 `camera`**：顶栏形态恒定，不存在精简态。
 *   合并会让「俯仰 0 度的上帝视角」与「俯仰 0 度的全局预设」互相污染。
 */

export type Route = 'workbench' | 'demo'
export type Camera = '2d' | '3d' | 'god'
export type Panel = 'candidates' | 'report' | 'settings' | null
/** 弹窗层：与 panel 正交，弹窗打开时面板不可交互。 */
export type Dialog = 'none' | 'settings' | 'keys' | 'about'
export type Runtime = 'static' | 'local-proxy' | 'offline'
export type DataMode = 'realtime' | 'cached' | 'frozen-sample' | 'unreachable'

export interface ViewState {
  route: Route
  camera: Camera
  panel: Panel
  dialog: Dialog
  cameraPreset: CameraPreset
  selectedCandidate: string | null
  expandedEvidence: string | null
  runtime: Runtime
  dataMode: DataMode
}

/** GC-5：栈条目仅四类。 */
export type StackEntryKind = 'task' | 'candidate-detail' | 'evidence-node' | 'settings-panel'

export interface StackEntry {
  kind: StackEntryKind
  id: string | null
  /** 触发元素：`pop()` 后焦点回到它。 */
  trigger: HTMLElement | null
  /** 入栈前的状态快照：出栈时整体还原，比逐类求逆更稳。 */
  before: ViewState
  /** `pushState` 是否真的压入了 history 条目；为 false 时 `pop()` 不得 `history.back()`。 */
  synced: boolean
}

/**
 * 相机写入来源：地图侧（MapPanel 的相机事件与 2D/3D 按钮）与舞台侧（演示页的地球/地图舞台切换）。
 * 只参与 reducer 守卫，不进 `ViewState` —— GC-4 的 `camera` 仍是单一字段。
 */
export type CameraSource = 'map' | 'stage'

/** UI 侧可发起的迁移。 */
export type UiAction =
  | { type: 'route/enter'; route: Route }
  | { type: 'camera/set'; camera: Camera; source: CameraSource; reason: string }
  | { type: 'cameraPreset/set'; preset: CameraPreset; reason: string }
  | { type: 'panel/open'; panel: Exclude<Panel, null> }
  | { type: 'panel/close' }
  | { type: 'dialog/open'; dialog: Exclude<Dialog, 'none'> }
  | { type: 'dialog/close' }
  | { type: 'candidate/select'; id: string | null }
  | { type: 'evidence/expand'; id: string | null }

/** 数据层专用迁移：`dispatch()` 的运行时白名单会拦截，绕过类型也写不进来。 */
export type DataAction =
  | { type: 'runtime/set'; runtime: Runtime }
  | { type: 'dataMode/set'; dataMode: DataMode }

export type Action = UiAction | DataAction

export interface ReduceResult {
  state: ViewState
  degradeReason: string | null
}

const INITIAL: ViewState = {
  route: 'workbench',
  camera: '2d',
  panel: null,
  dialog: 'none',
  cameraPreset: DEFAULT_PRESET.workbench,
  selectedCandidate: null,
  expandedEvidence: null,
  runtime: 'static',
  dataMode: 'unreachable',
}

/* ── 模块级单例（与 useAppMode.ts 同范式） ─────────────────────────── */

const state: Ref<ViewState> = ref<ViewState>({ ...INITIAL })
const stack: Ref<StackEntry[]> = ref<StackEntry[]>([])
const degradeReason: Ref<string | null> = ref(null)
const taskId: Ref<string | null> = ref(null)
const dismissers = new Set<() => boolean>()
let escapeInstalled = false
/* pop() 主动发起的 history.back() 尚未落地的个数：对应的 popstate 不能再出栈。 */
let pendingHistoryPops = 0

/* ── 纯 reducer ───────────────────────────────────────────────────── */

function reject(current: ViewState, reason: string): ReduceResult {
  return { state: current, degradeReason: reason }
}

export function reduce(current: ViewState, action: Action, currentTaskId: string | null): ReduceResult {
  switch (action.type) {
    case 'route/enter': {
      if (action.route === current.route) return { state: current, degradeReason: null }
      /* god 只存在于演示模式；离开演示时必须落回地图相机态，否则会留下非法组合。 */
      const camera: Camera = action.route === 'workbench' && current.camera === 'god' ? '3d' : current.camera
      /* 模式切换是一次性提交：关掉所有 dialog、收起面板、重置镜头到该模式的默认预设。
         不这样做就会出现「路由已变但弹窗还开着」的竞态——用户在演示页看到工作台的设置框。
         任务快照与 dataMode 不动（同源 domain 判定，切换不重算、不重取数）。 */
      return {
        state: {
          ...current,
          route: action.route,
          camera,
          panel: null,
          dialog: 'none',
          cameraPreset: DEFAULT_PRESET[action.route],
        },
        degradeReason: null,
      }
    }

    case 'camera/set': {
      /* G-1：god 只在演示模式合法。 */
      if (action.camera === 'god' && current.route !== 'demo') {
        return reject(current, `camera=god 需要 route=demo，当前 route=${current.route}`)
      }
      /* G-2：地图侧不得把相机从上帝视角拉走，也不得自己进入上帝视角。
         正常操作下这条不可达（god 期间地图面板 `inert` 让位），它是最后防线。 */
      if (action.source === 'map' && (current.camera === 'god' || action.camera === 'god')) {
        return reject(current, 'source=map 不得在 god 舞台写入，也不得写入 god')
      }
      /* G-3：舞台迁移只在演示模式合法。 */
      if (action.source === 'stage' && current.route !== 'demo') {
        return reject(current, `source=stage 需要 route=demo，当前 route=${current.route}`)
      }
      /* G-4：同态重复写幂等，与 route/enter 同范式，不产生降级原因与埋点噪声。 */
      if (action.camera === current.camera) return { state: current, degradeReason: null }
      return { state: { ...current, camera: action.camera }, degradeReason: null }
    }

    case 'cameraPreset/set': {
      /* 预设值域来自 cameraPresets.ts 的键；as 强转进来的非法值在这里拦掉，
         否则 CAMERA_PRESETS[非法值] 会得到 undefined，镜头会静默不动。 */
      if (!isCameraPreset(action.preset)) {
        return reject(current, `未登记的镜头预设：${String(action.preset)}`)
      }
      if (action.preset === current.cameraPreset) return { state: current, degradeReason: null }
      return { state: { ...current, cameraPreset: action.preset }, degradeReason: null }
    }

    case 'panel/open': {
      if (action.panel === 'report' && currentTaskId === null) {
        return reject(current, 'panel=report 需要已选任务')
      }
      /* 弹窗开着时面板不可交互：面板开合被忽略，避免两层同时抢 Esc 与焦点。 */
      if (current.dialog !== 'none') {
        return reject(current, `dialog=${current.dialog} 打开期间 panel 不可交互`)
      }
      return { state: { ...current, panel: action.panel }, degradeReason: null }
    }

    case 'panel/close':
      return { state: { ...current, panel: null }, degradeReason: null }

    case 'dialog/open': {
      if (action.dialog === current.dialog) return { state: current, degradeReason: null }
      return { state: { ...current, dialog: action.dialog }, degradeReason: null }
    }

    case 'dialog/close':
      if (current.dialog === 'none') return { state: current, degradeReason: null }
      return { state: { ...current, dialog: 'none' }, degradeReason: null }

    case 'candidate/select':
      return {
        state: { ...current, selectedCandidate: action.id, expandedEvidence: null },
        degradeReason: null,
      }

    case 'evidence/expand': {
      if (action.id !== null && current.selectedCandidate === null) {
        return reject(current, 'evidence/expand 需要已选候选')
      }
      return { state: { ...current, expandedEvidence: action.id }, degradeReason: null }
    }

    case 'runtime/set':
      return { state: { ...current, runtime: action.runtime }, degradeReason: null }

    case 'dataMode/set':
      return { state: { ...current, dataMode: action.dataMode }, degradeReason: null }

    default:
      return reject(current, '未知迁移')
  }
}

function apply(action: Action): boolean {
  const result = reduce(state.value, action, taskId.value)
  if (result.degradeReason !== null) {
    degradeReason.value = result.degradeReason
    record('sentinel.view.illegal', { action: action.type, reason: result.degradeReason })
    return false
  }
  degradeReason.value = null
  state.value = result.state
  return true
}

/* ── 对外 API ─────────────────────────────────────────────────────── */

/** UI 侧可发起的迁移类型白名单：数据层 action 走 `dispatchData()`。 */
const UI_ACTIONS: ReadonlySet<string> = new Set([
  'route/enter',
  'camera/set',
  'cameraPreset/set',
  'panel/open',
  'panel/close',
  'dialog/open',
  'dialog/close',
  'candidate/select',
  'evidence/expand',
])

/** UI 侧迁移入口。运行时白名单拒绝数据层 action（GC-4：runtime/dataMode 由数据层写）。 */
export function dispatch(action: UiAction): boolean {
  const type = (action as Action).type
  if (!UI_ACTIONS.has(type)) {
    const reason = `UI 侧不得写入数据层迁移：${type}`
    degradeReason.value = reason
    record('sentinel.view.illegal', { action: type, reason })
    return false
  }
  return apply(action)
}

/** 数据层迁移入口。 */
export function dispatchData(action: DataAction): boolean {
  return apply(action)
}

export function setTaskId(id: string | null): void {
  taskId.value = id
}

/**
 * 进入任务域：WorkbenchView 每次挂载调一次。
 *
 * 重置选择 / 面板 / 展开并**清栈**——跨任务的「返回」由 vue-router 承担，
 * 留着上一个任务的栈条目只会让 `pop()` 还原到另一个任务的快照。
 * 不动 route / camera / runtime / dataMode。
 *
 * 已知近似：清栈不会撤回已经压进 history 的条目，退栈后浏览器后退可能多按几次才见路由变化。
 */
export function enterTask(id: string | null): void {
  taskId.value = id
  stack.value = []
  degradeReason.value = null
  state.value = {
    ...state.value,
    panel: null,
    dialog: 'none',
    selectedCandidate: null,
    expandedEvidence: null,
  }
}

export function useViewState(): Ref<ViewState> {
  return state
}

export function useDegradeReason(): Ref<string | null> {
  return degradeReason
}

export function useStackDepth(): Readonly<Ref<number>> {
  return computed(() => stack.value.length)
}

export function stackEntries(): readonly StackEntry[] {
  return stack.value
}

/* ── 返回栈 ───────────────────────────────────────────────────────── */

function snapshot(): ViewState {
  return { ...state.value }
}

function pushHistory(): boolean {
  if (typeof history === 'undefined' || typeof location === 'undefined') return false
  try {
    /* 同 URL：hash 不变 → 不会触发 hashchange / popstate，vue-router 的 hash history 不重算路由。
     * 关键：必须**合并**既有 state。vue-router 用 history.state 存自己的
     * { back, current, forward, position, replaced, scroll }，整体覆盖会打断它的前进/后退追踪。 */
    const existing = (history.state ?? {}) as Record<string, unknown>
    history.pushState({ ...existing, sentinelDepth: stack.value.length }, '', location.href)
    return true
  } catch {
    /* 隐私模式等场景 pushState 会抛：退化为纯内存栈，Esc 与视图内返回仍可用。 */
    return false
  }
}

/**
 * 入栈。只接受 GC-5 的四类；相机态 / 图层开关 / 面板让位由调用方自行排除。
 * `trigger` 传当前 `document.activeElement`，`pop()` 后焦点回到它。
 */
export function pushEntry(kind: StackEntryKind, id: string | null, trigger?: HTMLElement | null): void {
  const active =
    trigger !== undefined
      ? trigger
      : typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
  const index = stack.value.length
  stack.value.push({ kind, id, trigger: active, before: snapshot(), synced: false })
  /* sentinelDepth 必须取入栈后的长度，所以先入栈再压 history。 */
  stack.value[index].synced = pushHistory()
}

/**
 * 出栈。`fromPopState=true` 表示浏览器已经消费掉了那一格 history 条目；
 * 否则（Esc / 视图内返回 / 移动端返回）必须自己 `history.back()` 消耗掉，
 * 否则栈与 history 错位：后续浏览器后退会少退一格或多退一格。
 */
function popStack(fromPopState: boolean): boolean {
  const entry = stack.value.pop()
  if (!entry) return false
  state.value = { ...entry.before }
  degradeReason.value = null
  if (entry.trigger && typeof entry.trigger.focus === 'function') {
    try {
      entry.trigger.focus()
    } catch {
      /* 触发元素已卸载时聚焦失败不阻断返回。 */
    }
  }
  if (!fromPopState && entry.synced) {
    pendingHistoryPops += 1
    try {
      history.back()
    } catch {
      pendingHistoryPops -= 1
    }
  }
  return true
}

/**
 * 统一 pop：Esc、浏览器后退、移动端系统返回、视图内「返回」按钮都走这里。
 * 返回 true 表示本次调用消化了一次返回；false 表示栈与面板都空，交回 router / 浏览器。
 *
 * 顺序即层级：弹窗在最上层，先关它；返回栈次之；面板最后。
 * 「Esc 只关最上层」就靠这个顺序保证——关掉 dialog 后同一次按键不会顺带收起面板。
 */
export function pop(): boolean {
  if (state.value.dialog !== 'none') {
    return apply({ type: 'dialog/close' })
  }
  if (stack.value.length > 0) return popStack(false)
  if (state.value.panel !== null) return apply({ type: 'panel/close' })
  return false
}

/**
 * 丢弃栈顶条目，仅当它正是指定的那一条（用户手动收起刚展开的证据节点）。
 * 走的是与 `pop()` 同一条路径，同样会消耗对应的 history 条目，栈与 history 不会错位。
 * 栈顶不是这一条时什么都不做——不凭空退别人的条目。
 */
export function dropEntry(kind: StackEntryKind, id: string | null): boolean {
  const top = stack.value[stack.value.length - 1]
  if (!top || top.kind !== kind || top.id !== id) return false
  return popStack(false)
}

function onPopState(event: PopStateEvent): void {
  if (pendingHistoryPops > 0) {
    /* pop() 自己发起的 history.back()：栈已经减过，这里只吞掉事件，不二次出栈。 */
    pendingHistoryPops -= 1
    return
  }
  /* 落点条目记录的栈深度。我们的条目是连续的，所以落到没有 sentinelDepth 的条目上
   * 意味着已经退过了全部自压条目，栈必须清空——不能直接 return 交给 router，
   * 否则最后一个后退之后栈会永远留着一条。 */
  const raw = (event.state as { sentinelDepth?: unknown } | null)?.sentinelDepth
  const target = typeof raw === 'number' ? raw : 0
  while (stack.value.length > target) popStack(true)
}

/* ── 瞬态 UI dismisser ────────────────────────────────────────────── */

/**
 * 注册瞬态 UI（工具栏气泡、全屏、listbox、el-dialog 等）的 Esc 收起动作。
 * Esc 先按 LIFO 交给 dismisser，都不处理才走 `pop()`。
 * 返回注销函数。
 */
export function registerDismisser(fn: () => boolean): () => void {
  dismissers.add(fn)
  return () => {
    dismissers.delete(fn)
  }
}

/**
 * 把「开着就吃掉 Esc」的瞬态 UI（气泡、全屏、listbox、对话框）登记为 dismisser。
 *
 * 视图侧**不得**再自己装 window keydown：机器已经装了唯一的一个，
 * 两个监听会各处理一次同一个 Esc。返回注销函数，组件卸载/停用时调用。
 */
export function registerEscapeDismisser(isOpen: () => boolean, dismiss: () => void): () => void {
  return registerDismisser(() => {
    if (!isOpen()) return false
    dismiss()
    return true
  })
}

function onEscape(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  for (const dismiss of [...dismissers].reverse()) {
    try {
      if (dismiss()) return
    } catch {
      /* 单个 dismisser 异常不得吞掉后续 dismisser 与 pop()。 */
    }
  }
  pop()
}

/** 安装单一 window Esc 监听与 popstate 监听。由入口在挂载前调用。 */
export function installViewMachine(): void {
  if (typeof window === 'undefined' || escapeInstalled) return
  window.addEventListener('keydown', onEscape)
  window.addEventListener('popstate', onPopState)
  escapeInstalled = true
}

export function uninstallViewMachine(): void {
  if (typeof window === 'undefined' || !escapeInstalled) return
  window.removeEventListener('keydown', onEscape)
  window.removeEventListener('popstate', onPopState)
  escapeInstalled = false
}

/** 测试用：清空状态、栈、dismisser 与监听。 */
export function resetViewMachineForTest(): void {
  uninstallViewMachine()
  state.value = { ...INITIAL }
  stack.value = []
  degradeReason.value = null
  taskId.value = null
  dismissers.clear()
  pendingHistoryPops = 0
}
