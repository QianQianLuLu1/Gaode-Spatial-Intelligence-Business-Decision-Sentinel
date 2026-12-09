/**
 * 3D 研判图层开关（L2）：楼块 / 实时路况。
 *
 * 只做「图层可见性」这一件事，不碰判定输入；任一开关不可用都如实返回 false，
 * 由界面显示 `unreachable` 徽标，绝不显示灰色假数据（INV-3、INV-8）。
 * 官方依据：Map 参考手册 `setFeatures`（bg/point/road/building）与官方图层
 * `AMap.TileLayer.Traffic`（JS API 2.0 官方图层教程）。
 */
const FEATURES_WITH_BUILDING = ['bg', 'point', 'road', 'building']
const FEATURES_WITHOUT_BUILDING = ['bg', 'point', 'road']

interface MapLike {
  setFeatures?: (features: string[]) => void
  setLayers?: (layers: unknown[]) => void
}

/** 底图切换只依赖官方 TileLayer 系列与 `setLayers`；任何一步不可用都返回 false。 */
export type BaseMode = 'standard' | 'satellite'

interface TileCtor {
  new (opts?: Record<string, unknown>): unknown
}

export function createBaseLayerController(amap: unknown, map: MapLike): {
  mode: () => BaseMode
  setMode: (mode: BaseMode) => boolean
  destroy: () => void
} | null {
  const tile = (amap as { TileLayer?: TileCtor & { Satellite?: TileCtor; RoadNet?: TileCtor } } | null)?.TileLayer
  if (!tile || typeof map.setLayers !== 'function') return null
  let layers: unknown[] = []
  let current: BaseMode = 'standard'

  const clear = (): void => {
    for (const layer of layers) {
      const destroy = (layer as { destroy?: () => void }).destroy
      if (typeof destroy === 'function') destroy.call(layer)
    }
    layers = []
  }

  return {
    mode: () => current,
    setMode(mode): boolean {
      try {
        clear()
        if (mode === 'satellite' && typeof tile.Satellite === 'function') {
          layers.push(new tile.Satellite({ zIndex: 1 }))
          /* 卫星影像不带道路标注，叠一层官方路网保证「能认路」。 */
          if (typeof tile.RoadNet === 'function') layers.push(new tile.RoadNet({ zIndex: 2, opacity: 0.8 }))
        } else {
          layers.push(new tile({ zIndex: 1 }))
        }
        map.setLayers!(layers)
        current = mode
        return true
      } catch {
        clear()
        return false
      }
    },
    destroy(): void {
      clear()
      current = 'standard'
    },
  }
}

/** 能挂图层的宿主：路况图层只依赖 add/remove 两个官方方法。 */
export interface LayerHost {
  add: (layer: unknown) => void
  remove: (layer: unknown) => void
}

/** 楼块显隐：走官方 setFeatures（运行时可用），失败返回 false 不假装修好了。 */
export function setBuildingsVisible(map: MapLike, visible: boolean): boolean {
  if (typeof map.setFeatures !== 'function') return false
  try {
    map.setFeatures(visible ? [...FEATURES_WITH_BUILDING] : [...FEATURES_WITHOUT_BUILDING])
    return true
  } catch {
    return false
  }
}

export interface TrafficLayerController {
  /** 当前是否真的挂在地图上（不代表路况数据已成功返回）。 */
  active(): boolean
  setActive: (active: boolean) => boolean
  destroy: () => void
}

interface TrafficCtor {
  new (opts?: Record<string, unknown>): unknown
}

/**
 * 路况图层：只有官方 `AMap.TileLayer.Traffic` 真实可用时才创建；
 * 类不存在（插件未加载）或 add 抛错，一律返回 null → 界面标 `unreachable`。
 */
export function createTrafficLayer(amap: unknown, map: LayerHost): TrafficLayerController | null {
  const ctor = (amap as { TileLayer?: { Traffic?: TrafficCtor } } | null)?.TileLayer?.Traffic
  if (typeof ctor !== 'function' || typeof map.add !== 'function' || typeof map.remove !== 'function') {
    return null
  }
  let layer: unknown = null
  let mounted = false

  const setActive = (active: boolean): boolean => {
    try {
      if (active) {
        if (!layer) layer = new ctor({ autoRefresh: true, interval: 60, zIndex: 5 })
        map.add(layer)
        mounted = true
      } else if (layer) {
        map.remove(layer)
        mounted = false
      }
      return true
    } catch {
      mounted = false
      return false
    }
  }

  return {
    active: () => mounted,
    setActive,
    destroy: () => {
      try {
        if (layer && mounted) map.remove(layer)
      } catch {
        /* 销毁失败不影响地图本体。 */
      }
      mounted = false
      layer = null
    },
  }
}
