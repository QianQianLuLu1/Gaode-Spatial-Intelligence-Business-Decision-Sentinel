import AMapLoader from '@amap/amap-jsapi-loader'
import type { AmapJsapiConfig } from './config'

export class MapDisabledError extends Error {
  constructor(message = '地图未启用：缺少 JSAPI Key（设置页可填）') {
    super(message)
    this.name = 'MapDisabledError'
  }
}

let loading: Promise<typeof AMap> | null = null

/**
 * 单例加载 JS API 2.0。
 * 无后端方案：安全密钥经 window._AMapSecurityConfig.securityJsCode 前端配置
 * （高德官方为纯前端场景提供的通道，须在 load 之前设置）；
 * serve.mjs 注入 serviceHost 时保留旧代理通道，两者互斥，优先 serviceHost。
 */
export async function loadAmap(config: AmapJsapiConfig): Promise<typeof AMap> {
  if (!config.enabled || !config.key) throw new MapDisabledError()
  if (loading) return loading

  if (config.serviceHost) {
    window._AMapSecurityConfig = { serviceHost: config.serviceHost }
  } else if (config.securityJsCode) {
    window._AMapSecurityConfig = { securityJsCode: config.securityJsCode }
  }

  loading = AMapLoader.load({
    key: config.key,
    version: config.version || '2.0',
    plugins: [
      'AMap.Driving',
      'AMap.Walking',
      'AMap.HeatMap',
      'AMap.PlaceSearch',
      'AMap.DistrictSearch',
      'AMap.Geocoder',
    ],
    /* Loca 2.0 数据可视化（热力图）：经官方 loader 通道加载，挂载到 window.Loca；失败不阻塞地图本身。 */
    Loca: {
      version: '2.0.0',
    },
  }).catch((err: unknown) => {
    loading = null
    throw err
  })

  return loading
}

/** 读取 loader 附带加载的 Loca 2.0；未加载成功时返回 null，调用方如实降级。 */
export function getLoca(): any | null {
  return (window as unknown as { Loca?: any }).Loca ?? null
}
