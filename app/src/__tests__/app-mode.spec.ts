import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetAppModeForTest, useAppMode } from '@/composables/useAppMode'

/* 统一入口的模式参数：只有显式 mode=demo 才进演示，其余一律工作台。 */
function enter(url: string): void {
  history.replaceState(null, '', url)
  resetAppModeForTest()
}

describe('统一入口模式参数 · 正常场景', () => {
  beforeEach(() => enter('/workbench/'))
  afterEach(() => vi.restoreAllMocks())

  it('N1 缺省参数落工作台', () => {
    expect(useAppMode().mode.value).toBe('work')
  })

  it('N2 ?mode=demo 直达演示模式', () => {
    enter('/workbench/?mode=demo')
    expect(useAppMode().mode.value).toBe('demo')
  })

  it('N3 切到演示把 mode 写回 URL', () => {
    const { mode, setMode } = useAppMode()
    setMode('demo')
    expect(mode.value).toBe('demo')
    expect(location.search).toContain('mode=demo')
  })

  it('N4 切回工作台删除 mode 参数', () => {
    enter('/workbench/?mode=demo')
    const { mode, setMode } = useAppMode()
    setMode('work')
    expect(mode.value).toBe('work')
    expect(location.search).not.toContain('mode')
  })

  it('N5 切换保留 hash：工作台深链不丢', () => {
    enter('/workbench/?mode=demo#/workbench/demo-changsha-001')
    useAppMode().setMode('work')
    expect(location.hash).toBe('#/workbench/demo-changsha-001')
  })

  it('N6 两个调用方共享同一份模式状态', () => {
    const a = useAppMode()
    const b = useAppMode()
    a.setMode('demo')
    expect(b.mode.value).toBe('demo')
  })
})

describe('统一入口模式参数 · 异常场景', () => {
  beforeEach(() => enter('/workbench/'))
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('E1 大写 DEMO 不算演示，落工作台', () => {
    enter('/workbench/?mode=DEMO')
    expect(useAppMode().mode.value).toBe('work')
  })

  it('E2 未知模式值落工作台', () => {
    enter('/workbench/?mode=legacy')
    expect(useAppMode().mode.value).toBe('work')
  })

  it('E3 空串落工作台', () => {
    enter('/workbench/?mode=')
    expect(useAppMode().mode.value).toBe('work')
  })

  it('E4 replaceState 被拒时仍切换内存态，不抛错', () => {
    const spy = vi.spyOn(history, 'replaceState').mockImplementation(() => {
      throw new Error('denied')
    })
    const { mode, setMode } = useAppMode()
    expect(() => setMode('demo')).not.toThrow()
    expect(mode.value).toBe('demo')
    spy.mockRestore()
  })

  it('E5 location 不可用时降级工作台，不抛错', () => {
    vi.stubGlobal('location', undefined)
    expect(() => resetAppModeForTest()).not.toThrow()
    expect(useAppMode().mode.value).toBe('work')
  })

  it('E6 运行时非法值按工作台处理', () => {
    const { mode, setMode } = useAppMode()
    setMode('bogus' as unknown as 'work')
    expect(mode.value).toBe('work')
  })
})

describe('统一入口模式参数 · 边界场景', () => {
  beforeEach(() => enter('/workbench/'))
  afterEach(() => vi.restoreAllMocks())

  it('B1 重复参数取首个值', () => {
    enter('/workbench/?mode=demo&mode=work')
    expect(useAppMode().mode.value).toBe('demo')
  })

  it('B2 切换只动 mode，其余查询参数原样保留', () => {
    enter('/workbench/?mode=demo&ma_debug=1')
    useAppMode().setMode('work')
    expect(location.search).toContain('ma_debug=1')
    expect(location.search).not.toContain('mode')
  })

  it('B3 超长非法值落工作台且不抛错', () => {
    enter(`/workbench/?mode=${'x'.repeat(10_000)}`)
    expect(useAppMode().mode.value).toBe('work')
  })

  it('B4 重复设置同一模式不重复写 URL', () => {
    const spy = vi.spyOn(history, 'replaceState')
    const { setMode } = useAppMode()
    setMode('demo')
    setMode('demo')
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('B5 切换后刷新停留在当前模式（URL 即状态）', () => {
    useAppMode().setMode('demo')
    /* 刷新等价于重新按当前 URL 解析 */
    resetAppModeForTest()
    expect(useAppMode().mode.value).toBe('demo')
  })
})
