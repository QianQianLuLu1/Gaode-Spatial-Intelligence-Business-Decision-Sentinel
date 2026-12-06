/**
 * 高德密钥的浏览器端管理：无后端架构下，三类 Key 由使用者在设置页自行填入，
 * 只存 localStorage，不进源码、不进构建产物、不写日志。
 *
 * 安全边界（与 README「密钥安全禁令」一致）：
 * - Web 端 JSAPI Key 本是公开标识；安全密钥与 Web 服务 Key 在纯前端架构下
 *   必然随请求暴露给浏览器，属无后端方案的固有代价；
 * - 缓解：控制台配额上限 + Referer 白名单 + 演示结束后立即重置；
 * - 存储不可信：读取时逐字段校验类型，坏数据一律回退空值，不把坏值带进请求。
 */

const STORAGE_KEY = 'sentinel.amap-keys.v1'

export interface AmapKeys {
  /** JS API 2.0 Web 端 Key（浏览器可见，公开标识） */
  jsapiKey: string
  /** JS API 安全密钥（2021-12-02 后申请的 Key 必配；无后端时经 securityJsCode 前端配置） */
  securityJsCode: string
  /** Web 服务 Key（REST API 直调用，拼在请求 query） */
  webServiceKey: string
}

export const EMPTY_KEYS: AmapKeys = Object.freeze({
  jsapiKey: '',
  securityJsCode: '',
  webServiceKey: '',
})

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** 读取只认合法形状；无数据、坏 JSON、字段类型不对都回退空 Key，不抛错。 */
export function loadAmapKeys(): AmapKeys {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...EMPTY_KEYS }
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return { ...EMPTY_KEYS }
    const record = parsed as Record<string, unknown>
    return {
      jsapiKey: asString(record.jsapiKey),
      securityJsCode: asString(record.securityJsCode),
      webServiceKey: asString(record.webServiceKey),
    }
  } catch {
    return { ...EMPTY_KEYS }
  }
}

/** 保存前逐字段清洗；存储不可写（私密模式 / 配额）时抛错，由调用方提示。 */
export function saveAmapKeys(keys: AmapKeys): void {
  const cleaned: AmapKeys = {
    jsapiKey: asString(keys.jsapiKey),
    securityJsCode: asString(keys.securityJsCode),
    webServiceKey: asString(keys.webServiceKey),
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned))
}

export function clearAmapKeys(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* 移除失败不阻塞；下次保存会覆盖。 */
  }
}

/** 三类 Key 是否齐备，用于设置页与状态提示。 */
export function keysStatus(keys: AmapKeys = loadAmapKeys()): {
  jsapi: boolean
  rest: boolean
  complete: boolean
} {
  const jsapi = keys.jsapiKey.length > 0
  const rest = keys.webServiceKey.length > 0
  return { jsapi, rest, complete: jsapi && rest && keys.securityJsCode.length > 0 }
}
