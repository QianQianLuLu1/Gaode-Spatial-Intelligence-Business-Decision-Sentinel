import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  dispatch,
  dispatchData,
  dropEntry,
  enterTask,
  installViewMachine,
  pop,
  pushEntry,
  reduce,
  registerDismisser,
  resetViewMachineForTest,
  setTaskId,
  stackEntries,
  useDegradeReason,
  useStackDepth,
  useViewState,
  type ViewState,
} from '@/composables/viewMachine'
import { clearEvents, readEvents } from '@/telemetry'
import { CAMERA_PRESETS, DEFAULT_PRESET, isPresetWithinOfficialRange } from '@/map/cameraPresets'

const BASE: ViewState = {
  route: 'workbench',
  camera: '3d',
  panel: null,
  dialog: 'none',
  cameraPreset: 'city',
  selectedCandidate: null,
  expandedEvidence: null,
  runtime: 'static',
  dataMode: 'unreachable',
}

/* `resetViewMachineForTest()` 还原的是 `viewMachine.ts` 的 INITIAL，不是 reducer 用例的 BASE 夹具。
   两者 camera 不同（INITIAL 跟 `map.ts` 的初始俯仰 0 走 2d），分开断言避免互相牵连。 */
const RESET_STATE: ViewState = { ...BASE, camera: '2d' }

/* jsdom 的 history.back() 是异步的，真实触发会让 popstate 落到后面的用例里。
   统一 stub 成空实现：需要断言的地方查 backSpy，不需要的地方也就没有异步尾巴。 */
let backSpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  resetViewMachineForTest()
  clearEvents()
  vi.restoreAllMocks()
  backSpy = vi.spyOn(history, 'back').mockImplementation(() => {})
})

afterEach(() => {
  resetViewMachineForTest()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('正常场景', () => {
  it('N1 合法迁移全部改变状态且不写 degradeReason', () => {
    expect(reduce(BASE, { type: 'route/enter', route: 'demo' }, null).state.route).toBe('demo')
    expect(reduce(BASE, { type: 'camera/set', camera: '2d', source: 'map', reason: 't' }, null).state.camera).toBe('2d')
    expect(reduce(BASE, { type: 'panel/open', panel: 'settings' }, null).state.panel).toBe('settings')
    expect(reduce(BASE, { type: 'panel/close' }, null).state.panel).toBeNull()
    expect(reduce(BASE, { type: 'candidate/select', id: 'site-a' }, null).state.selectedCandidate).toBe('site-a')
    expect(reduce(BASE, { type: 'runtime/set', runtime: 'local-proxy' }, null).state.runtime).toBe('local-proxy')
    expect(reduce(BASE, { type: 'dataMode/set', dataMode: 'realtime' }, null).state.dataMode).toBe('realtime')
    for (const action of [
      { type: 'route/enter', route: 'demo' },
      { type: 'camera/set', camera: '2d', source: 'map', reason: 't' },
      { type: 'panel/open', panel: 'settings' },
      { type: 'panel/close' },
      { type: 'candidate/select', id: 'site-a' },
    ] as const) {
      expect(reduce(BASE, action, null).degradeReason).toBeNull()
    }
  })

  it('N2 同一 route 重复进入是幂等空操作', () => {
    const result = reduce(BASE, { type: 'route/enter', route: 'workbench' }, null)
    expect(result.state).toBe(BASE)
    expect(result.degradeReason).toBeNull()
  })

  it('N3 candidate/select 会清空 expandedEvidence（换候选不残留旧证据）', () => {
    const withEvidence: ViewState = { ...BASE, selectedCandidate: 'site-a', expandedEvidence: 'ev-1' }
    const result = reduce(withEvidence, { type: 'candidate/select', id: 'site-b' }, null)
    expect(result.state.selectedCandidate).toBe('site-b')
    expect(result.state.expandedEvidence).toBeNull()
  })

  it('N4 入栈后 pop 还原到入栈前快照并把焦点还给触发元素', () => {
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    dispatch({ type: 'candidate/select', id: 'site-a' })
    pushEntry('candidate-detail', 'site-a', trigger)
    dispatch({ type: 'panel/open', panel: 'settings' })

    expect(stackEntries()).toHaveLength(1)
    expect(pop()).toBe(true)
    expect(useViewState().value.selectedCandidate).toBe('site-a')
    expect(useViewState().value.panel).toBeNull()
    expect(stackEntries()).toHaveLength(0)
    expect(document.activeElement).toBe(trigger)
    trigger.remove()
  })

  it('N5 栈空但面板开着时 pop 走 panel 分支', () => {
    dispatch({ type: 'panel/open', panel: 'settings' })
    expect(pop()).toBe(true)
    expect(useViewState().value.panel).toBeNull()
  })

  it('N6 栈与面板都空时 pop 返回 false，交回 router', () => {
    expect(pop()).toBe(false)
  })

  it('N7 数据层 action 只能经 dispatchData 写入', () => {
    expect(dispatchData({ type: 'runtime/set', runtime: 'offline' })).toBe(true)
    expect(dispatchData({ type: 'dataMode/set', dataMode: 'cached' })).toBe(true)
    expect(useViewState().value.runtime).toBe('offline')
    expect(useViewState().value.dataMode).toBe('cached')
  })

  it('N8 useStackDepth 随入栈出栈变化', () => {
    const depth = useStackDepth()
    expect(depth.value).toBe(0)
    pushEntry('task', 't1')
    expect(depth.value).toBe(1)
    pop()
    expect(depth.value).toBe(0)
  })

  it('N9 dropEntry 丢弃匹配的栈顶条目并还原它的入栈前快照', () => {
    dispatch({ type: 'candidate/select', id: 'site-a' })
    dispatch({ type: 'panel/open', panel: 'candidates' })
    pushEntry('evidence-node', 'ev-1')
    dispatch({ type: 'evidence/expand', id: 'ev-1' })
    expect(stackEntries()).toHaveLength(1)

    expect(dropEntry('evidence-node', 'ev-1')).toBe(true)
    expect(stackEntries()).toHaveLength(0)
    /* 还原的是入栈前快照：面板仍开着，展开态回到 null */
    expect(useViewState().value.panel).toBe('candidates')
    expect(useViewState().value.expandedEvidence).toBeNull()
    /* 与 pop() 同一条路径：压进 history 的那一格也要消耗掉 */
    expect(backSpy).toHaveBeenCalledTimes(1)
  })

  it('N10 source=map 永远写不进 god，即使在演示路由下', () => {
    const demo: ViewState = { ...BASE, route: 'demo' }
    const result = reduce(demo, { type: 'camera/set', camera: 'god', source: 'map', reason: 't' }, null)
    expect(result.state).toBe(demo)
    expect(result.degradeReason).toContain('source=map 不得在 god 舞台写入')
  })
})

describe('异常场景', () => {
  it('E1 camera=god 在非演示路由下被拦截', () => {
    const result = reduce(BASE, { type: 'camera/set', camera: 'god', source: 'stage', reason: 't' }, null)
    expect(result.state).toBe(BASE)
    expect(result.degradeReason).toContain('camera=god 需要 route=demo')
  })

  it('E2 panel=report 在无任务时被拦截', () => {
    const result = reduce(BASE, { type: 'panel/open', panel: 'report' }, null)
    expect(result.state).toBe(BASE)
    expect(result.degradeReason).toContain('panel=report 需要已选任务')
  })

  it('E3 evidence/expand 在无选中候选时被拦截', () => {
    const result = reduce(BASE, { type: 'evidence/expand', id: 'ev-1' }, null)
    expect(result.state).toBe(BASE)
    expect(result.degradeReason).toContain('evidence/expand 需要已选候选')
  })

  it('E4 非法迁移经 dispatch 后状态不变且写入 degradeReason', () => {
    const before = { ...useViewState().value }
    expect(dispatch({ type: 'camera/set', camera: 'god', source: 'stage', reason: 't' })).toBe(false)
    expect(useViewState().value).toEqual(before)
    expect(useDegradeReason().value).toContain('camera=god 需要 route=demo')
  })

  it('E5 非法迁移写入的 degradeReason 会被下一次合法迁移清空', () => {
    dispatch({ type: 'camera/set', camera: 'god', source: 'stage', reason: 't' })
    expect(useDegradeReason().value).not.toBeNull()
    expect(dispatch({ type: 'camera/set', camera: '3d', source: 'map', reason: 't' })).toBe(true)
    expect(useDegradeReason().value).toBeNull()
  })

  it('E6 单个 dismisser 抛错不吞掉后续 dismisser 与 pop', () => {
    installViewMachine()
    const bad = vi.fn(() => {
      throw new Error('boom')
    })
    const good = vi.fn(() => true)
    registerDismisser(bad)
    registerDismisser(good)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(good).toHaveBeenCalledTimes(1)
  })

  it('E7 dropEntry 栈顶不是指定条目时返回 false，且不动栈与 history', () => {
    dispatch({ type: 'candidate/select', id: 'site-a' })
    pushEntry('candidate-detail', 'site-a')
    pushEntry('evidence-node', 'ev-1')
    expect(stackEntries()).toHaveLength(2)

    expect(dropEntry('evidence-node', 'ev-2')).toBe(false)
    expect(dropEntry('candidate-detail', 'site-a')).toBe(false)
    expect(stackEntries()).toHaveLength(2)
    expect(backSpy).not.toHaveBeenCalled()
  })

  it('E8 dropEntry 在空栈上返回 false 且不抛错', () => {
    expect(dropEntry('evidence-node', 'ev-1')).toBe(false)
    expect(backSpy).not.toHaveBeenCalled()
  })

  it('E9 source=map 不得在 god 舞台写入相机', () => {
    const god: ViewState = { ...BASE, route: 'demo', camera: 'god' }
    const result = reduce(god, { type: 'camera/set', camera: '3d', source: 'map', reason: 't' }, null)
    expect(result.state).toBe(god)
    expect(result.degradeReason).toContain('source=map 不得在 god 舞台写入')

    dispatch({ type: 'route/enter', route: 'demo' })
    dispatch({ type: 'camera/set', camera: 'god', source: 'stage', reason: 't' })
    const before = { ...useViewState().value }
    expect(dispatch({ type: 'camera/set', camera: '3d', source: 'map', reason: 't' })).toBe(false)
    expect(useViewState().value).toEqual(before)
  })

  it('E10 UI 侧 dispatch 拒绝数据层迁移（运行时白名单，绕过类型也写不进来）', () => {
    const before = { ...useViewState().value }
    expect(dispatch({ type: 'runtime/set', runtime: 'offline' } as unknown as Parameters<typeof dispatch>[0])).toBe(false)
    expect(dispatch({ type: 'dataMode/set', dataMode: 'cached' } as unknown as Parameters<typeof dispatch>[0])).toBe(false)
    expect(useViewState().value).toEqual(before)
    expect(useDegradeReason().value).toContain('UI 侧不得写入数据层迁移')
  })

  it('E11 非法迁移落一条 sentinel.view.illegal，合法迁移不落', () => {
    const illegal = () => readEvents().filter((event) => event.name === 'sentinel.view.illegal')
    expect(illegal()).toHaveLength(0)

    expect(dispatch({ type: 'camera/set', camera: 'god', source: 'stage', reason: 't' })).toBe(false)
    expect(illegal()).toHaveLength(1)
    expect(illegal()[0].detail?.action).toBe('camera/set')
    expect(String(illegal()[0].detail?.reason ?? '')).toContain('camera=god 需要 route=demo')

    expect(dispatch({ type: 'camera/set', camera: '3d', source: 'map', reason: 't' })).toBe(true)
    expect(illegal()).toHaveLength(1)
  })
})

describe('边界场景', () => {
  it('B1 离开演示路由时 god 自动落回 3d，不留非法组合', () => {
    const demo: ViewState = { ...BASE, route: 'demo', camera: 'god' }
    const result = reduce(demo, { type: 'route/enter', route: 'workbench' }, null)
    expect(result.state.camera).toBe('3d')
    expect(result.degradeReason).toBeNull()
  })

  it('B2 演示路由下 god 是合法迁移', () => {
    const demo: ViewState = { ...BASE, route: 'demo' }
    const result = reduce(demo, { type: 'camera/set', camera: 'god', source: 'stage', reason: 't' }, null)
    expect(result.state.camera).toBe('god')
    expect(result.degradeReason).toBeNull()
  })

  it('B3 panel=report 在有任务时合法', () => {
    const result = reduce(BASE, { type: 'panel/open', panel: 'report' }, 'task-1')
    expect(result.state.panel).toBe('report')
    expect(result.degradeReason).toBeNull()
  })

  it('B4 evidence/expand 传 null 是合法收起', () => {
    const withEvidence: ViewState = { ...BASE, selectedCandidate: 'site-a', expandedEvidence: 'ev-1' }
    const result = reduce(withEvidence, { type: 'evidence/expand', id: null }, null)
    expect(result.state.expandedEvidence).toBeNull()
    expect(result.degradeReason).toBeNull()
  })

  it('B5 空栈 pop 不抛错且不产生负深度', () => {
    expect(pop()).toBe(false)
    expect(useStackDepth().value).toBe(0)
  })

  it('B6 后退落点决定栈深度：sentinelDepth=N 收到 N，非本模块条目收到 0', () => {
    installViewMachine()
    pushEntry('task', 't1')
    pushEntry('evidence-node', 'ev-1')
    expect(stackEntries()).toHaveLength(2)

    /* 落到 depth=1 的条目：栈收到 1 */
    window.dispatchEvent(new PopStateEvent('popstate', { state: { sentinelDepth: 1 } }))
    expect(stackEntries()).toHaveLength(1)

    /* 落到没有 sentinelDepth 的条目 = 已退过全部自压条目：栈必须清空。
       直接 return 交给 router 会让最后一条永远留在栈里。 */
    window.dispatchEvent(new PopStateEvent('popstate', { state: { somethingElse: 1 } }))
    expect(stackEntries()).toHaveLength(0)
  })

  it('B7 栈空时收到本模块 popstate 不抛错', () => {
    installViewMachine()
    expect(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: { sentinelDepth: 3 } }))
    }).not.toThrow()
    expect(stackEntries()).toHaveLength(0)
  })

  it('B8 pushState 抛错时退化为纯内存栈：pop 仍可用，且不得 history.back()', () => {
    vi.spyOn(history, 'pushState').mockImplementation(() => {
      throw new Error('denied')
    })
    pushEntry('task', 't1')
    expect(stackEntries()).toHaveLength(1)
    expect(pop()).toBe(true)
    expect(stackEntries()).toHaveLength(0)
    /* 没压进 history 条目就绝不能 back()：那会退到上一个真实路由。 */
    expect(backSpy).not.toHaveBeenCalled()
  })

  it('B14 pushState 合并保留既有 history.state（不得打断 vue-router 的前进/后退追踪）', () => {
    history.replaceState({ back: '/a', current: '/b', forward: null, position: 7, replaced: false, scroll: null }, '')
    const spy = vi.spyOn(history, 'pushState')
    pushEntry('task', 't1')

    expect(spy).toHaveBeenCalledTimes(1)
    const pushed = spy.mock.calls[0][0] as Record<string, unknown>
    expect(pushed.sentinelDepth).toBe(1)
    /* vue-router 自己的字段必须原样保留 */
    expect(pushed.back).toBe('/a')
    expect(pushed.current).toBe('/b')
    expect(pushed.position).toBe(7)
    expect(pushed.replaced).toBe(false)
    /* URL 必须完全不变 */
    expect(spy.mock.calls[0][2]).toBe(location.href)
    spy.mockRestore()
  })

  it('B9 Esc 先走 dismisser（LIFO），都不处理才 pop', () => {
    installViewMachine()
    pushEntry('task', 't1')
    const order: string[] = []
    registerDismisser(() => {
      order.push('first')
      return false
    })
    registerDismisser(() => {
      order.push('second')
      return true
    })

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(order).toEqual(['second'])
    /* dismisser 已消化，栈不得被 pop */
    expect(stackEntries()).toHaveLength(1)
  })

  it('B10 无 dismisser 处理时 Esc 走 pop', () => {
    installViewMachine()
    pushEntry('task', 't1')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(stackEntries()).toHaveLength(0)
  })

  it('B11 非 Escape 按键不触发 pop', () => {
    installViewMachine()
    pushEntry('task', 't1')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    expect(stackEntries()).toHaveLength(1)
  })

  it('B12 setTaskId 让 panel=report 变为合法', () => {
    setTaskId('task-1')
    expect(dispatch({ type: 'panel/open', panel: 'report' })).toBe(true)
    expect(useViewState().value.panel).toBe('report')
  })

  it('B13 resetViewMachineForTest 清空状态、栈与 degradeReason', () => {
    setTaskId('task-1')
    dispatch({ type: 'candidate/select', id: 'site-a' })
    pushEntry('task', 'task-1')
    dispatch({ type: 'camera/set', camera: 'god', source: 'stage', reason: 't' })

    resetViewMachineForTest()
    expect(useViewState().value).toEqual(RESET_STATE)
    expect(stackEntries()).toHaveLength(0)
    expect(useDegradeReason().value).toBeNull()
  })

  it('B15 Esc 出栈后主动 history.back()，自发 popstate 不二次出栈', () => {
    installViewMachine()
    pushEntry('task', 't1')
    pushEntry('evidence-node', 'ev-1')
    expect(stackEntries()).toHaveLength(2)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(stackEntries()).toHaveLength(1)
    expect(backSpy).toHaveBeenCalledTimes(1)

    /* 自己发起的 back 落地的 popstate：只吞掉，不得再出栈 */
    window.dispatchEvent(new PopStateEvent('popstate', { state: { sentinelDepth: 1 } }))
    expect(stackEntries()).toHaveLength(1)
  })

  it('B16 连按两次 Esc 排两次 back，两个 popstate 都被吞掉', () => {
    installViewMachine()
    pushEntry('task', 't1')
    pushEntry('candidate-detail', 'site-a')
    pushEntry('evidence-node', 'ev-1')

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(stackEntries()).toHaveLength(1)
    expect(backSpy).toHaveBeenCalledTimes(2)

    window.dispatchEvent(new PopStateEvent('popstate', { state: { sentinelDepth: 2 } }))
    window.dispatchEvent(new PopStateEvent('popstate', { state: { sentinelDepth: 1 } }))
    expect(stackEntries()).toHaveLength(1)
  })

  it('B17 pop() 的 panel 分支不入栈也不动 history', () => {
    dispatch({ type: 'panel/open', panel: 'settings' })
    expect(pop()).toBe(true)
    expect(useViewState().value.panel).toBeNull()
    /* 面板不入栈，没有可消耗的 history 条目。 */
    expect(backSpy).not.toHaveBeenCalled()
  })

  it('B19 一次后退跨多格时栈一次性收到落点深度', () => {
    installViewMachine()
    pushEntry('task', 't1')
    pushEntry('candidate-detail', 'site-a')
    pushEntry('evidence-node', 'ev-1')
    expect(stackEntries()).toHaveLength(3)

    window.dispatchEvent(new PopStateEvent('popstate', { state: { sentinelDepth: 1 } }))
    expect(stackEntries()).toHaveLength(1)
  })

  it('B20 前进到比栈深的条目时不出栈（无前向缓冲，不得凭空弹出）', () => {
    installViewMachine()
    pushEntry('task', 't1')
    window.dispatchEvent(new PopStateEvent('popstate', { state: { sentinelDepth: 3 } }))
    expect(stackEntries()).toHaveLength(1)
    expect(backSpy).not.toHaveBeenCalled()
  })

  it('B21 自发 back 被吞掉后 pending 归零，不影响后续真实 popstate', () => {
    installViewMachine()
    pushEntry('task', 't1')
    pushEntry('candidate-detail', 'site-a')
    pop()
    expect(stackEntries()).toHaveLength(1)

    /* 自发 back 落地：吞掉，栈不动 */
    window.dispatchEvent(new PopStateEvent('popstate', { state: { sentinelDepth: 1 } }))
    expect(stackEntries()).toHaveLength(1)

    /* 之后的真实后退必须正常出栈，不能被残留 pending 吞掉 */
    window.dispatchEvent(new PopStateEvent('popstate', { state: { back: '/a', current: '/b' } }))
    expect(stackEntries()).toHaveLength(0)
  })

  it('B22 enterTask 重置选择/面板/弹窗/展开并清栈，不动 route/camera/runtime/dataMode', () => {
    dispatch({ type: 'route/enter', route: 'demo' })
    dispatch({ type: 'camera/set', camera: 'god', source: 'stage', reason: 't' })
    dispatchData({ type: 'runtime/set', runtime: 'offline' })
    dispatchData({ type: 'dataMode/set', dataMode: 'cached' })
    dispatch({ type: 'candidate/select', id: 'site-a' })
    dispatch({ type: 'panel/open', panel: 'candidates' })
    dispatch({ type: 'evidence/expand', id: 'ev-1' })
    pushEntry('candidate-detail', 'site-a')
    pushEntry('evidence-node', 'ev-1')

    enterTask('task-2')
    expect(useViewState().value).toEqual({
      route: 'demo',
      camera: 'god',
      panel: null,
      /* 换任务必须关掉弹窗：否则上一个任务的设置框会挂在新任务上。 */
      dialog: 'none',
      /* 镜头预设跟随模式，不随任务重置——它是「我在哪个模式看」，不是任务属性。 */
      cameraPreset: 'demo',
      selectedCandidate: null,
      expandedEvidence: null,
      runtime: 'offline',
      dataMode: 'cached',
    })
    expect(stackEntries()).toHaveLength(0)
    expect(useDegradeReason().value).toBeNull()
  })

  it('B23 enterTask 后 panel=report 变为合法（taskId 已切换）', () => {
    enterTask('task-2')
    expect(dispatch({ type: 'panel/open', panel: 'report' })).toBe(true)
    expect(useViewState().value.panel).toBe('report')
  })

  it('B24 同 camera 重复写入幂等：不改状态、不写 degradeReason、不落埋点', () => {
    const before = useViewState().value
    expect(dispatch({ type: 'camera/set', camera: before.camera, source: 'map', reason: 't' })).toBe(true)
    expect(useViewState().value).toBe(before)
    expect(useDegradeReason().value).toBeNull()
    expect(readEvents().filter((event) => event.name === 'sentinel.view.illegal')).toHaveLength(0)
  })

  it('B25 source=stage 在工作台路由下被拦截', () => {
    const result = reduce(BASE, { type: 'camera/set', camera: '3d', source: 'stage', reason: 't' }, null)
    expect(result.state).toBe(BASE)
    expect(result.degradeReason).toContain('source=stage 需要 route=demo')
  })
})

describe('S2 弹窗与镜头预设', () => {
  it('N20 弹窗打开时面板不可交互（两层不同时抢 Esc 与焦点）', () => {
    dispatch({ type: 'dialog/open', dialog: 'settings' })
    const result = reduce(useViewState().value, { type: 'panel/open', panel: 'candidates' }, 'task-1')
    expect(result.state.panel).toBeNull()
    expect(result.degradeReason).toContain('dialog=settings 打开期间 panel 不可交互')
  })

  it('N21 Esc 只关最上层：弹窗开着时 pop() 关弹窗而不动面板', () => {
    dispatch({ type: 'panel/open', panel: 'candidates' })
    dispatch({ type: 'dialog/open', dialog: 'settings' })

    expect(pop()).toBe(true)
    expect(useViewState().value.dialog).toBe('none')
    /* 面板必须原样保留：一次按键只消化一层。 */
    expect(useViewState().value.panel).toBe('candidates')

    expect(pop()).toBe(true)
    expect(useViewState().value.panel).toBeNull()
  })

  it('N22 模式切换一次性提交：关弹窗、收面板、重置镜头预设', () => {
    dispatch({ type: 'panel/open', panel: 'candidates' })
    dispatch({ type: 'dialog/open', dialog: 'keys' })
    dispatch({ type: 'cameraPreset/set', preset: 'street', reason: 't' })

    dispatch({ type: 'route/enter', route: 'demo' })
    const state = useViewState().value
    expect(state.dialog).toBe('none')
    expect(state.panel).toBeNull()
    expect(state.cameraPreset).toBe('demo')
  })

  it('N23 模式切换保留 dataMode 与 runtime：同源判定不重算、不重取数', () => {
    dispatchData({ type: 'dataMode/set', dataMode: 'cached' })
    dispatchData({ type: 'runtime/set', runtime: 'local-proxy' })
    dispatch({ type: 'route/enter', route: 'demo' })
    expect(useViewState().value.dataMode).toBe('cached')
    expect(useViewState().value.runtime).toBe('local-proxy')
  })

  it('N24 镜头预设同态幂等，不产生降级原因与埋点噪声', () => {
    const before = useViewState().value
    expect(dispatch({ type: 'cameraPreset/set', preset: before.cameraPreset, reason: 't' })).toBe(true)
    expect(useViewState().value).toBe(before)
    expect(useDegradeReason().value).toBeNull()
    expect(readEvents().filter((e) => e.name === 'sentinel.view.illegal')).toHaveLength(0)
  })

  it('E12 未登记的镜头预设被拦截，避免 CAMERA_PRESETS[非法值] 得到 undefined', () => {
    const result = reduce(
      BASE,
      { type: 'cameraPreset/set', preset: 'moon' as unknown as 'city', reason: 't' },
      null,
    )
    expect(result.state).toBe(BASE)
    expect(result.degradeReason).toContain('未登记的镜头预设')
  })

  it('E13 非法迁移落一条 sentinel.view.illegal', () => {
    dispatch({ type: 'dialog/open', dialog: 'settings' })
    clearEvents()
    dispatch({ type: 'panel/open', panel: 'candidates' })
    const events = readEvents().filter((e) => e.name === 'sentinel.view.illegal')
    expect(events).toHaveLength(1)
    expect(events[0].detail?.action).toBe('panel/open')
  })

  it('B26 弹窗开关同态幂等：已关再关不报错', () => {
    expect(dispatch({ type: 'dialog/close' })).toBe(true)
    expect(useViewState().value.dialog).toBe('none')
    const before = useViewState().value
    expect(dispatch({ type: 'dialog/close' })).toBe(true)
    expect(useViewState().value).toBe(before)
  })

  it('B27 enterTask 关掉弹窗，避免上一个任务的设置框挂到新任务', () => {
    dispatch({ type: 'dialog/open', dialog: 'about' })
    enterTask('task-9')
    expect(useViewState().value.dialog).toBe('none')
  })

  it('B28 镜头预设数值全部落在高德官方范围内（pitch 0–83、rotation 0–360）', () => {
    for (const preset of Object.keys(CAMERA_PRESETS) as Array<keyof typeof CAMERA_PRESETS>) {
      expect(isPresetWithinOfficialRange(CAMERA_PRESETS[preset])).toBe(true)
    }
  })

  it('B29 模式默认预设：工作台 city、演示 demo', () => {
    expect(DEFAULT_PRESET.workbench).toBe('city')
    expect(DEFAULT_PRESET.demo).toBe('demo')
  })
})
