/**
 * 纯前端通道（静态托管／无后端）的安全密钥校验探针。
 *
 * 依据（官方）：
 * - 《JS API 安全密钥使用》给出两种通道：服务端代理转发（推荐）与 securityJsCode 明文
 *   （「如果你只是想便捷开发可以使用明文方式设置」）；2021-12-02 后申请的 Key 必须配安全密钥。
 * - 《错误码描述》说明校验失败的具体 info：`INVALID_USER_SCODE`（安全码未通过）、
 *   `USERKEY_PLAT_NOMATCH`（Key 与平台不符）、`INVALID_USER_DOMAIN`（域名白名单不符）、
 *   `INVALID_USER_KEY`（Key 不正确或过期）。
 *
 * 做法：JSAPI 加载成功后发起一次最小服务请求（DistrictSearch 长沙市，非判定输入），
 * 用返回的 `info` 判断校验是否通过。这是唯一能在浏览器侧证实「Key＋安全密钥真的可用」
 * 的官方可见信号——只加载脚本成功并不能证明服务通道可用。
 */
const SECURITY_INFOS = [
  'INVALID_USER_SCODE',
  'USERKEY_PLAT_NOMATCH',
  'INVALID_USER_DOMAIN',
  'INVALID_USER_KEY',
]

export interface SecurityProbeResult {
  /** 是否确认可用（info === OK）。 */
  ok: boolean
  /** 上游 info 原文，或 NO_API / TIMEOUT（探针自身失败）。 */
  info: string
  /** 是否属于 Key／安全密钥校验失败（用于区分「配置错」与「网络不可达」）。 */
  security: boolean
}

export function isSecurityInfo(info: string): boolean {
  return SECURITY_INFOS.includes(info)
}

export const PROBE_TIMEOUT_MS = 8_000

/**
 * 探针不抛错：任何异常都折叠成结果对象，由调用方决定是否降级，避免地图主链路被探针拖垮。
 */
export function probeJsapiSecurity(amap: unknown, timeoutMs = PROBE_TIMEOUT_MS): Promise<SecurityProbeResult> {
  return new Promise((resolve) => {
    let settled = false
    const done = (result: SecurityProbeResult): void => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(result)
    }
    const timer = window.setTimeout(() => done({ ok: false, info: 'TIMEOUT', security: false }), timeoutMs)

    const ctor = (amap as { DistrictSearch?: new (opts: Record<string, unknown>) => {
      search: (keyword: string, cb: (status: string, result?: unknown) => void) => void
    } }).DistrictSearch
    if (typeof ctor !== 'function') {
      done({ ok: false, info: 'NO_API', security: false })
      return
    }

    try {
      const service = new ctor({ level: 'city', subdistrict: 0, extensions: 'base' })
      service.search('长沙', (status: string, result?: unknown) => {
        /* 实测（JS API 2.0 + Edge）：校验失败时回调是 status='error'、
           result 直接是 info 字符串（'INVALID_USER_SCODE'）；成功时 result 是对象且带 info:'OK'。
           两种形状都要认，不能只看对象字段，否则失败会被当成“未证实”放过去。 */
        const info = typeof result === 'string' ? result : (result as { info?: unknown } | undefined)?.info
        const text = typeof info === 'string' && info.length > 0 ? info : String(status)
        done({ ok: status === 'complete' && text === 'OK', info: text, security: isSecurityInfo(text) })
      })
    } catch (error) {
      done({
        ok: false,
        info: error instanceof Error ? error.message : String(error),
        security: false,
      })
    }
  })
}
