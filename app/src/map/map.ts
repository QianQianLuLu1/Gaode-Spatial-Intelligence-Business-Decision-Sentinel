import { loadAmap } from './loader'
import type { AmapJsapiConfig } from './config'

export interface MapHandle {
  map: any
  AMap: any
  destroy: () => void
  setCenter: (lngLat: [number, number]) => void
  resize: () => void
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
    pitch: 45,
    rotation: 0,
    buildings: true,
    resizeEnable: true,
    showLabel: true,
  })

  const observer = new ResizeObserver(() => map.resize())
  observer.observe(container)

  return {
    map,
    AMap,
    destroy: () => {
      observer.disconnect()
      map.clearMap()
      map.destroy()
    },
    setCenter: (lngLat) => map.setCenter(lngLat),
    resize: () => map.resize(),
  }
}
