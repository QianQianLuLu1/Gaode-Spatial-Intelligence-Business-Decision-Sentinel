import { loadAmapKeys } from '@/services/keys'

export interface AmapJsapiConfig {
  enabled: boolean
  version: string
  key: string | null
  /** 无后端方案：安全密钥经 securityJsCode 前端配置（高德官方为纯前端场景提供的通道）。 */
  securityJsCode: string | null
  /** 旧服务端代理通道（serve.mjs 注入时保留兼容）；静态部署下为 null。 */
  serviceHost: string | null
  styleProxy: string | null
  offline: boolean
  /**
   * 安全密钥通道：`proxy` 走服务端 /_AMapService 代理（serve.mjs 注入）；
   * `local` 走浏览器 securityJsCode（静态托管／无后端），此时安全密钥必然可见于浏览器。
   * 两种通道对上层接口一致，只有校验方式不同（见 map/security-probe.ts）。
   */
  channel: 'proxy' | 'local'
}

declare global {
  interface Window {
    /* serve.mjs 运行期注入的配置块不含 channel（由 serviceHost 推断），故为 Partial。 */
    __GE_AMAP_JSAPI__?: Partial<AmapJsapiConfig>
    _AMapSecurityConfig?: { serviceHost?: string; securityJsCode?: string }
  }
}

const DISABLED: AmapJsapiConfig = {
  enabled: false,
  version: '2.0',
  key: null,
  securityJsCode: null,
  serviceHost: null,
  styleProxy: null,
  offline: false,
  channel: 'local',
}

/**
 * 配置来源优先级：
 * 1. serve.mjs 运行期注入的 window.__GE_AMAP_JSAPI__（保留兼容，本地代理模式仍可用）；
 * 2. 无注入时（静态部署）回退到设置页存入 localStorage 的用户 Key。
 * 两条通道都缺失即视为未启用，不自行拼 Key。
 */
export function readMapConfig(): AmapJsapiConfig {
  const raw = window.__GE_AMAP_JSAPI__
  if (raw && typeof raw === 'object' && typeof raw.key === 'string' && raw.key.length > 0) {
    const serviceHost = typeof raw.serviceHost === 'string' ? raw.serviceHost : null
    return {
      enabled: raw.enabled === true,
      version: typeof raw.version === 'string' ? raw.version : '2.0',
      key: raw.key,
      securityJsCode: typeof raw.securityJsCode === 'string' ? raw.securityJsCode : null,
      serviceHost,
      styleProxy: typeof raw.styleProxy === 'string' ? raw.styleProxy : null,
      offline: raw.offline === true,
      /* 注入了 serviceHost 才是服务端代理；否则与静态托管同为浏览器侧 securityJsCode 通道。 */
      channel: raw.channel === 'proxy' || serviceHost ? 'proxy' : 'local',
    }
  }
  const keys = loadAmapKeys()
  if (!keys.jsapiKey) return { ...DISABLED }
  return {
    enabled: true,
    version: '2.0',
    key: keys.jsapiKey,
    securityJsCode: keys.securityJsCode || null,
    serviceHost: null,
    styleProxy: null,
    offline: false,
    channel: 'local',
  }
}
