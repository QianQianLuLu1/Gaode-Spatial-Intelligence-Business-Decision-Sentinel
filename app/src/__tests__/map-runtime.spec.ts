import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  acquireMap,
  mapRuntimeState,
  pauseMap,
  releaseMap,
  resetMapRuntimeForTest,
  resumeMap,
  setCamera,
} from '@/map/runtime'
import { CAMERA_PRESETS } from '@/map/cameraPresets'

/**
 * S2-2：MapRuntime 单例。
 *
 * 验收口径（必须如实）：只保证**本项目创建的 AMap.Map 实例数恒为 1**。
 * 无法观测高德 JSAPI 内部的 WebGL context，因此这里不声称 GPU context 总数。
 */

/* createMap 会真去加载 JSAPI；这里替换成可控替身，只验生命周期与复用语义。 */
const createMap = vi.fn()

vi.mock('@/map/map', () => ({
  createMap: (...args: unknown[]) => createMap(...args),
}))

function fakeHandle() {
  const canvas = document.createElement('canvas')
  const container = document.createElement('div')
  container.appendChild(canvas)
  /* jsdom 没有布局：默认给一个可见尺寸，0×0 的用例再单独覆盖。 */
  Object.defineProperty(container, 'clientWidth', { value: 800, configurable: true })
  Object.defineProperty(container, 'clientHeight', { value: 600, configurable: true })
  return {
    map: {
      setPitch: vi.fn(),
      setZoom: vi.fn(),
      setRotation: vi.fn(),
      getContainer: () => container,
      loca: { pause: vi.fn(), resume: vi.fn() },
    },
    AMap: {},
    destroy: vi.fn(),
    setCenter: vi.fn(),
    resize: vi.fn(),
  }
}

const CONFIG = { enabled: true, version: '2.0', key: 'k', securityJsCode: 's', serviceHost: null, styleProxy: null, offline: false, channel: 'local' as const }
const CENTER: [number, number] = [112.9388, 28.228]

beforeEach(() => {
  resetMapRuntimeForTest()
  createMap.mockReset()
  createMap.mockImplementation(async () => fakeHandle())
})

afterEach(() => {
  resetMapRuntimeForTest()
  vi.clearAllMocks()
})

describe('单例语义', () => {
  it('连续 acquire 只建图一次：实例数恒为 1', async () => {
    const a = await acquireMap(document.createElement('div'), CONFIG, CENTER)
    const b = await acquireMap(document.createElement('div'), CONFIG, CENTER)
    const c = await acquireMap(document.createElement('div'), CONFIG, CENTER)

    expect(createMap).toHaveBeenCalledTimes(1)
    expect(a.handle).toBe(b.handle)
    expect(b.handle).toBe(c.handle)
    expect(mapRuntimeState()).toEqual({ exists: true, refs: 3, paused: false })
  })

  it('引用计数归零才销毁：部分释放不销毁实例', async () => {
    await acquireMap(document.createElement('div'), CONFIG, CENTER)
    await acquireMap(document.createElement('div'), CONFIG, CENTER)
    const first = createMap.mock.results[0].value as Promise<ReturnType<typeof fakeHandle>>
    const handle = await first

    releaseMap()
    expect(handle.destroy).not.toHaveBeenCalled()
    expect(mapRuntimeState().exists).toBe(true)

    releaseMap()
    expect(handle.destroy).toHaveBeenCalledTimes(1)
    expect(mapRuntimeState().exists).toBe(false)
  })

  it('销毁前把 canvas 宽高置 0，释放 renderingContext', async () => {
    await acquireMap(document.createElement('div'), CONFIG, CENTER)
    const handle = await (createMap.mock.results[0].value as Promise<ReturnType<typeof fakeHandle>>)
    const canvas = handle.map.getContainer().querySelector('canvas') as HTMLCanvasElement
    canvas.width = 800
    canvas.height = 600

    releaseMap()
    expect(canvas.width).toBe(0)
    expect(canvas.height).toBe(0)
  })

  it('销毁后再次 acquire 会重建（这是预期：实例已被真正释放）', async () => {
    await acquireMap(document.createElement('div'), CONFIG, CENTER)
    releaseMap()
    await acquireMap(document.createElement('div'), CONFIG, CENTER)
    expect(createMap).toHaveBeenCalledTimes(2)
  })

  it('并发 acquire 共用同一次建图，不出现两个实例', async () => {
    const [a, b] = await Promise.all([
      acquireMap(document.createElement('div'), CONFIG, CENTER),
      acquireMap(document.createElement('div'), CONFIG, CENTER),
    ])
    expect(createMap).toHaveBeenCalledTimes(1)
    expect(a.handle).toBe(b.handle)
  })

  it('建图失败不留下半初始化状态：下次 acquire 能重新尝试', async () => {
    createMap.mockRejectedValueOnce(new Error('JSAPI 加载失败'))
    await expect(acquireMap(document.createElement('div'), CONFIG, CENTER)).rejects.toThrow()

    expect(mapRuntimeState().exists).toBe(false)
    await acquireMap(document.createElement('div'), CONFIG, CENTER)
    expect(createMap).toHaveBeenCalledTimes(2)
  })

  it('多余的 release 不下溢成负数', () => {
    releaseMap()
    releaseMap()
    expect(mapRuntimeState()).toEqual({ exists: false, refs: 0, paused: false })
  })
})

describe('镜头与让位', () => {
  it('setCamera 只改数值，不重建实例', async () => {
    await acquireMap(document.createElement('div'), CONFIG, CENTER)
    const handle = await (createMap.mock.results[0].value as Promise<ReturnType<typeof fakeHandle>>)

    setCamera('street')
    expect(handle.map.setPitch).toHaveBeenCalledWith(CAMERA_PRESETS.street.pitch)
    expect(handle.map.setZoom).toHaveBeenCalledWith(CAMERA_PRESETS.street.zoom)
    expect(handle.map.setRotation).toHaveBeenCalledWith(CAMERA_PRESETS.street.rotation)
    expect(createMap).toHaveBeenCalledTimes(1)
    expect(handle.destroy).not.toHaveBeenCalled()
  })

  it('pause 停 LOCA 动画，resume 后 resize（弹窗开合改变了可视区高度）', async () => {
    await acquireMap(document.createElement('div'), CONFIG, CENTER)
    const handle = await (createMap.mock.results[0].value as Promise<ReturnType<typeof fakeHandle>>)

    pauseMap()
    expect(mapRuntimeState().paused).toBe(true)
    expect(handle.map.loca.pause).toHaveBeenCalledTimes(1)
    /* 暂停不销毁、不卸载：地图保持最后帧。 */
    expect(handle.destroy).not.toHaveBeenCalled()

    resumeMap()
    expect(mapRuntimeState().paused).toBe(false)
    expect(handle.map.loca.resume).toHaveBeenCalledTimes(1)
    expect(handle.resize).toHaveBeenCalledTimes(1)
  })

  it('pause/resume 幂等：重复调用不重复触发底层动作', async () => {
    await acquireMap(document.createElement('div'), CONFIG, CENTER)
    const handle = await (createMap.mock.results[0].value as Promise<ReturnType<typeof fakeHandle>>)

    pauseMap()
    pauseMap()
    expect(handle.map.loca.pause).toHaveBeenCalledTimes(1)

    resumeMap()
    resumeMap()
    expect(handle.map.loca.resume).toHaveBeenCalledTimes(1)
  })

  it('容器 0×0 时 resume 不 resize：0 尺寸重算会投影出 NaN', async () => {
    await acquireMap(document.createElement('div'), CONFIG, CENTER)
    const handle = await (createMap.mock.results[0].value as Promise<ReturnType<typeof fakeHandle>>)
    const container = handle.map.getContainer()
    Object.defineProperty(container, 'clientWidth', { value: 0, configurable: true })
    Object.defineProperty(container, 'clientHeight', { value: 0, configurable: true })

    pauseMap()
    resumeMap()
    expect(mapRuntimeState().paused).toBe(false)
    expect(handle.resize).not.toHaveBeenCalled()
  })

  it('未 acquire 时所有操作静默无副作用，不抛错', () => {
    expect(() => setCamera('city')).not.toThrow()
    expect(() => pauseMap()).not.toThrow()
    expect(() => resumeMap()).not.toThrow()
    expect(mapRuntimeState().exists).toBe(false)
  })

  it('镜头 API 抛错时不向上传播（地图未 complete 时设置可能无效）', async () => {
    await acquireMap(document.createElement('div'), CONFIG, CENTER)
    const handle = await (createMap.mock.results[0].value as Promise<ReturnType<typeof fakeHandle>>)
    handle.map.setPitch.mockImplementation(() => {
      throw new Error('not ready')
    })
    expect(() => setCamera('city')).not.toThrow()
  })
})

describe('模式切换不重建', () => {
  it('连续 20 次 acquire/release 循环中，只要有一个宿主持有就不重建', async () => {
    /* 工作台与演示共用同一张地图：模拟 KeepAlive 下交替激活，
       始终保持至少一个引用，实例数必须恒为 1。 */
    const resident = await acquireMap(document.createElement('div'), CONFIG, CENTER)

    for (let i = 0; i < 20; i++) {
      const guest = await acquireMap(document.createElement('div'), CONFIG, CENTER)
      expect(guest.handle).toBe(resident.handle)
      setCamera(i % 2 === 0 ? 'city' : 'demo')
      releaseMap()
    }

    expect(createMap).toHaveBeenCalledTimes(1)
    expect(mapRuntimeState()).toEqual({ exists: true, refs: 1, paused: false })
  })
})
