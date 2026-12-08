import AMapLoader from '@amap/amap-jsapi-loader'
import type { AmapJsapiConfig } from './config'
import { applyEnvironment, markJsapiFailed, markJsapiReady, setCapability } from './capabilities'
import { probeJsapiSecurity, type SecurityProbeResult } from './security-probe'

export class MapDisabledError extends Error {
  constructor(message = '地图未启用：缺少 JSAPI Key（设置页可填）') {
    super(message)
    this.name = 'MapDisabledError'
  }
}

/** 纯前端通道下 Key／安全密钥校验未通过：整页退草图，不重试、不写 realtime。 */
export class MapSecurityError extends Error {
  readonly info: string

  constructor(info: string) {
    super(`安全密钥校验未通过（${info}）：请检查 Key 与安全密钥是否配对、域名白名单是否包含当前地址`)
    this.name = 'MapSecurityError'
    this.info = info
  }
}

let loading: Promise<typeof AMap> | null = null

/**
 * 单例加载 JS API 2.0。
 * 两条通道（官方《JS API 安全密钥使用》）：
 * - `proxy`：安全密钥只在服务端，前端只设 serviceHost（serve.mjs 注入，本地代理模式）；
 * - `local`：无后端时经 window._AMapSecurityConfig.securityJsCode 明文设置（静态托管／本机自填 Key），
 *   加载后必须过 security-probe 才能写 realtime——脚本加载成功不等于服务通道可用。
 * 两条路径对上层接口一致，差别只在安全密钥落在哪一侧。
 */
export async function loadAmap(config: AmapJsapiConfig): Promise<typeof AMap> {
  if (!config.enabled || !config.key) {
    /* 未配置：按环境重算五槽，让灯与设置页状态同源，而不是写一个含糊的“加载失败”。 */
    applyEnvironment()
    throw new MapDisabledError()
  }
  if (loading) return loading

  if (config.channel === 'proxy') {
    if (config.serviceHost) window._AMapSecurityConfig = { serviceHost: config.serviceHost }
  } else if (config.securityJsCode) {
    window._AMapSecurityConfig = { securityJsCode: config.securityJsCode }
  } else {
    /* local 通道缺安全密钥：加载出来的地图所有服务调用都会被上游拒绝，
       这里直接如实降级到草图，不制造“地图能用但检索全失败”的假象。 */
    markJsapiFailed('NO_SECURITY_CODE')
    throw new MapSecurityError('MISSING_SECURITY_CODE')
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
      /* L2 3D 研判：官方控件与路况图层（均为官方插件名）。 */
      'AMap.ControlBar',
      'AMap.ToolBar',
      'AMap.TileLayer.Traffic',
    ],
    /* Loca 2.0 数据可视化（热力图）：经官方 loader 通道加载，挂载到 window.Loca；失败不阻塞地图本身。 */
    Loca: {
      version: '2.0.0',
    },
  }).catch((err: unknown) => {
    loading = null
    markJsapiFailed(err instanceof Error ? err.message : String(err))
    throw err
  })

  loading = loading.then(async (amap) => {
    const probe = await verifyLocalChannel(config, amap)
    if (probe && probe.security) {
      /* 校验明确失败：五槽落 unreachable（markJsapiFailed 归类 SECURITY_FAILED），并向上抛让调用方走草图。 */
      markJsapiFailed(probe.info)
      loading = null
      throw new MapSecurityError(probe.info)
    }
    markJsapiReady(getLoca() !== null)
    /* 探针没能证实（网络超时／插件缺失）：底图可用但 POI 未验证，灯不预支绿灯。 */
    if (probe && !probe.ok) setCapability('poi', 'unreachable', 'UPSTREAM_UNREACHABLE')
    return amap
  })

  return loading
}

/** proxy 通道由服务端代理保证，不做探针；local 通道必须校验一次。 */
async function verifyLocalChannel(
  config: AmapJsapiConfig,
  amap: typeof AMap,
): Promise<SecurityProbeResult | null> {
  if (config.channel === 'proxy') return null
  return probeJsapiSecurity(amap)
}

/** 读取 loader 附带加载的 Loca 2.0；未加载成功时返回 null，调用方如实降级。 */
export function getLoca(): any | null {
  return (window as unknown as { Loca?: any }).Loca ?? null
}
