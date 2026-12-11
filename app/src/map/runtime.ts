import { createMap, type MapHandle } from './map'
import type { AmapJsapiConfig } from './config'
import { CAMERA_PRESETS, type CameraPreset } from './cameraPresets'

/**
 * 地图运行时单例（S2）。
 *
 * 解决的问题：`createMap()` 每次调用都 `new AMap.Map`，没有任何单例保护。
 * 原先靠 `App.vue` 的 KeepAlive 提供软保护（切模式只 `onDeactivated`），
 * 但组件一旦被真正卸载（路由离开、条件渲染、KeepAlive 缓存被淘汰）就会重建实例，
 * 而每次重建都要重新加载 JSAPI、重新拉瓦片、重新挂 LOCA 图层。
 *
 * 口径（必须如实说明）：本模块只保证**本项目创建的 `AMap.Map` 实例数恒为 1**。
 * 它**无法观测高德 JSAPI 内部创建的 WebGL context**（见 telemetry.ts 的
 * `recordLayerContext` 注释），因此不得据此声称 GPU context 总数不增长。
 *
 * 生命周期：
 * - `acquire()` 首次调用建图并持有；后续调用直接返回同一句柄（引用计数 +1）。
 * - 模式切换只调 `setCamera(preset)` / `setLayers()`，**不销毁实例**。
 * - `pause()` 停 LOCA 动画与轮询，地图保持最后帧（不黑屏、不卸载）。
 * - `release()` 引用计数归零才真正 `destroy()`，并把 canvas 宽高置 0 释放上下文。
 */
export interface MapRuntime {
  handle: MapHandle
  /** 当前是否处于暂停态（弹窗打开时）。 */
  paused: boolean
  /** 引用计数：几个宿主正在使用这张地图。 */
  refs: number
}

let runtime: MapRuntime | null = null
/** 建图进行中：并发 acquire 共用同一个 Promise，不重复建图。 */
let acquiring: Promise<MapRuntime> | null = null

/** 只读探针：验收「连续 20 次模式切换后实例数恒为 1」用。 */
export function mapRuntimeState(): { exists: boolean; refs: number; paused: boolean } {
  return { exists: runtime !== null, refs: runtime?.refs ?? 0, paused: runtime?.paused ?? false }
}

/**
 * 申请地图。已存在则复用并计数，不重建。
 *
 * 并发调用（两个宿主同时挂载）共用同一次建图：JSAPI loader 本身是单例，
 * 但 `new AMap.Map` 不是，必须在这里挡住，否则会出现两个实例。
 */
export async function acquireMap(
  container: HTMLElement,
  config: AmapJsapiConfig,
  center: [number, number],
): Promise<MapRuntime> {
  if (runtime) {
    runtime.refs += 1
    return runtime
  }
  if (acquiring) {
    const shared = await acquiring
    shared.refs += 1
    return shared
  }
  acquiring = (async () => {
    const handle = await createMap(container, config, center)
    runtime = { handle, paused: false, refs: 1 }
    return runtime
  })()
  try {
    return await acquiring
  } finally {
    acquiring = null
  }
}

/**
 * 释放地图。引用计数归零才销毁。
 *
 * 销毁前把 canvas 宽高置 0：这是高德生态里释放 renderingContext 的通行做法，
 * 只调 `map.destroy()` 时浏览器侧仍可能滞留上下文，连续切换后会累积。
 */
export function releaseMap(): void {
  if (!runtime) return
  runtime.refs -= 1
  if (runtime.refs > 0) return

  const { handle } = runtime
  runtime = null
  try {
    const canvas = (handle.map as { getContainer?: () => HTMLElement })?.getContainer?.()?.querySelector('canvas')
    if (canvas instanceof HTMLCanvasElement) {
      canvas.width = 0
      canvas.height = 0
    }
  } catch {
    /* 取不到容器不影响 destroy：置零只是额外的上下文释放手段，不是前置条件。 */
  }
  /* dispose 计数由 `handle.destroy()` 内部记录（map.ts:44），这里不再重复记一次——
     重复记会让 telemetry 的句柄计数下溢成假值。 */
  handle.destroy()
}

/** 镜头摆到预设档位。只改数值，不重建实例。 */
export function setCamera(preset: CameraPreset): void {
  if (!runtime) return
  const value = CAMERA_PRESETS[preset]
  try {
    runtime.handle.map.setPitch(value.pitch)
    runtime.handle.map.setZoom(value.zoom)
    runtime.handle.map.setRotation(value.rotation)
  } catch {
    /* 地图尚未 complete 时设置可能无效；不抛错，调用方按 ready 状态决定是否调用。 */
  }
}

/**
 * 暂停：停 LOCA 动画与轮询，地图保持最后帧。
 *
 * 弹窗打开时调用——地图不黑屏、不卸载，关闭后 `resume()` + `resize()` 即可，
 * 镜头保持不变（弹窗让位不应改变用户正在看的位置）。
 */
export function pauseMap(): void {
  if (!runtime || runtime.paused) return
  runtime.paused = true
  try {
    const loca = (runtime.handle.map as { loca?: { pause?: () => void } }).loca
    loca?.pause?.()
  } catch {
    /* LOCA 未挂载时无动画可停，不影响暂停语义。 */
  }
}

export function resumeMap(): void {
  if (!runtime || !runtime.paused) return
  runtime.paused = false
  try {
    const loca = (runtime.handle.map as { loca?: { resume?: () => void } }).loca
    loca?.resume?.()
  } catch {
    /* 同上。 */
  }
  /* 弹窗开合会改变可视区高度，恢复后必须 resize，否则点位会跑出视口。
     但地图面板被隐藏成 0×0 时 resize 会把视口算成 NaN，此时跳过，等可见后由宿主重算。 */
  try {
    const host = runtime.handle.map?.getContainer?.() as HTMLElement | null
    if (host && (host.clientWidth <= 0 || host.clientHeight <= 0)) return
  } catch {
    /* 取不到容器时按可 resize 处理，保持旧行为。 */
  }
  runtime.handle.resize()
}

/** 仅供测试重置模块级单例，避免用例之间互相污染。 */
export function resetMapRuntimeForTest(): void {
  runtime = null
  acquiring = null
}
