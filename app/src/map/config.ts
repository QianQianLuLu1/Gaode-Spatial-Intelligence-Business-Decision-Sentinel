export interface AmapJsapiConfig {
  enabled: boolean
  version: string
  key: string | null
  serviceHost: string | null
  styleProxy: string | null
  offline: boolean
}

declare global {
  interface Window {
    __GE_AMAP_JSAPI__?: AmapJsapiConfig
    _AMapSecurityConfig?: { serviceHost?: string }
  }
}

const DISABLED: AmapJsapiConfig = {
  enabled: false,
  version: '2.0',
  key: null,
  serviceHost: null,
  styleProxy: null,
  offline: false,
}

/** 只读 serve.mjs 运行期注入的配置；缺失即视为未启用，不自行拼 Key。 */
export function readMapConfig(): AmapJsapiConfig {
  const raw = window.__GE_AMAP_JSAPI__
  if (!raw || typeof raw !== 'object') return { ...DISABLED }
  return {
    enabled: raw.enabled === true && typeof raw.key === 'string' && raw.key.length > 0,
    version: typeof raw.version === 'string' ? raw.version : '2.0',
    key: typeof raw.key === 'string' ? raw.key : null,
    serviceHost: typeof raw.serviceHost === 'string' ? raw.serviceHost : null,
    styleProxy: typeof raw.styleProxy === 'string' ? raw.styleProxy : null,
    offline: raw.offline === true,
  }
}
