import AMapLoader from '@amap/amap-jsapi-loader'
import type { AmapJsapiConfig } from './config'

export class MapDisabledError extends Error {
  constructor(message = '地图未启用：缺少 JSAPI Key 或服务端代理配置') {
    super(message)
    this.name = 'MapDisabledError'
  }
}

let loading: Promise<typeof AMap> | null = null

/** 单例加载 JS API 2.0；安全密钥不出现在前端，生产走 serviceHost。 */
export async function loadAmap(config: AmapJsapiConfig): Promise<typeof AMap> {
  if (!config.enabled || !config.key) throw new MapDisabledError()
  if (loading) return loading

  if (config.serviceHost) {
    window._AMapSecurityConfig = { serviceHost: config.serviceHost }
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
  }).catch((err: unknown) => {
    loading = null
    throw err
  })

  return loading
}
