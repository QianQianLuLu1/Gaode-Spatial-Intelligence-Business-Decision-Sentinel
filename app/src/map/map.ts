import { loadAmap } from './loader'
import type { AmapJsapiConfig } from './config'
import { recordLayerContext } from '@/telemetry'

export interface MapHandle {
  map: any
  AMap: any
  destroy: () => void
  setCenter: (lngLat: [number, number]) => void
  resize: () => void
  /** 把当前覆盖物框进视野；旧句柄/测试替身可能没有此方法，调用方按可选处理。 */
  fitView?: () => void
}

/** 建图：容器必须已有尺寸；3D 楼块 + resize；销毁时释放 WebGL 上下文。 */
export async function createMap(
  container: HTMLElement,
  config: AmapJsapiConfig,
  center: [number, number],
): Promise<MapHandle> {
  const AMap = await loadAmap(config)
  const map = new AMap.Map(container, {
    center,
    zoom: 15,
    viewMode: '3D',
    pitch: 0,
    rotation: 0,
    buildings: true,
    resizeEnable: true,
    showLabel: true,
  })

  const observer = new ResizeObserver(() => map.resize())
  observer.observe(container)
  recordLayerContext('amap-map', 'create')

  return {
    map,
    AMap,
    destroy: () => {
      observer.disconnect()
      map.clearMap()
      map.destroy()
      recordLayerContext('amap-map', 'dispose')
    },
    setCenter: (lngLat) => map.setCenter(lngLat),
    resize: () => map.resize(),
    fitView: () => {
      try {
        map.setFitView(null, false, [64, 64, 64, 64])
      } catch {
        /* 早期版本不支持 avoid/maxZoom 参数：退回无参调用，仍不阻断交互。 */
        try {
          map.setFitView()
        } catch {
          /* 无覆盖物时高德本身不动作，这里一并吞掉，不向用户报伪错误。 */
        }
      }
    },
  }
}
