import { callAmapTool } from '@/services/amap'
import { loadAmapKeys, keysStatus } from '@/services/keys'
import { readMapConfig } from '@/map/config'
import { probeJsapiSecurity } from '@/map/security-probe'
import { resetCapabilities } from '@/map/capabilities'
import type { DataMode } from '@/domain/site/types'

/**
 * 高德密钥自检（S1）。
 *
 * 为什么需要：设置页原本只有「保存 / 清除」，用户填完 Key 没有任何即时反馈——
 * 最常见的失败（把 Web 服务 Key 填进 JS API 位置）会以「地图空白」呈现，
 * 用户会以为产品坏了，而不是「Key 填错了位置」。
 *
 * 自检做两件事，各自对应一类 Key：
 * 1. JS API 侧：加载一次 JSAPI 并跑 security-probe（最小 DistrictSearch 请求），
 *    证实「Web 端 Key + 安全密钥」这对组合真的可用。
 * 2. REST 侧：发一次最小 `maps_geo`，证实 Web 服务 Key 可用。
 *
 * 硬约束：
 * - 结果四态化，且 `unreachable` 不携带任何数据——自检失败不产出假观测。
 * - **自检请求同样会暴露 Key**：纯前端下 Web 服务 Key 与安全密钥必然随请求
 *   可见于浏览器，这是无后端架构的固有代价，不是可以修掉的缺陷（见 SECURITY.md 第七节）。
 * - 不写入任何持久化状态；自检不修改五槽的既有语义之外的东西。
 */

export interface KeyCheckItem {
  /** 检查项标识。 */
  id: 'jsapi' | 'rest'
  /** 四态结果。成功一律 realtime——自检是真实上游调用，不是样例。 */
  mode: DataMode
  /** 失败时的原因码（对应 capabilities 的 CAPABILITY_REASONS），供文案映射。 */
  reason: string
  /** 上游 info 原文，仅用于调试；界面不直接展示错误码。 */
  info: string
}

export interface KeyCheckResult {
  items: KeyCheckItem[]
  /** 三类 Key 是否齐备（不看自检结果，只看是否填了）。 */
  configured: ReturnType<typeof keysStatus>
  at: string
}

/**
 * 跑一次自检。永不抛错：任何异常折叠成 unreachable，由调用方按原因码给文案。
 *
 * `resetCapabilities()` 先把五槽按当前 Key 重算，让自检期间的灯与设置页状态同源；
 * 否则用户刚换完 Key 看到的仍是旧 Key 的灯。
 */
export async function runKeySelfCheck(): Promise<KeyCheckResult> {
  const keys = loadAmapKeys()
  const configured = keysStatus(keys)
  resetCapabilities()

  const items: KeyCheckItem[] = []

  /* ── 1. JS API 侧：Web 端 Key + 安全密钥 ── */
  items.push(await checkJsapi(keys))

  /* ── 2. REST 侧：Web 服务 Key ── */
  items.push(await checkRest(keys))

  return { items, configured, at: new Date().toISOString() }
}

async function checkJsapi(keys: ReturnType<typeof loadAmapKeys>): Promise<KeyCheckItem> {
  if (!keys.jsapiKey) {
    return { id: 'jsapi', mode: 'unreachable', reason: 'NO_JSAPI_KEY', info: '' }
  }
  if (!keys.securityJsCode) {
    return { id: 'jsapi', mode: 'unreachable', reason: 'NO_SECURITY_CODE', info: '' }
  }
  const config = readMapConfig()
  if (!config.enabled) {
    return { id: 'jsapi', mode: 'unreachable', reason: 'NO_JSAPI_KEY', info: '' }
  }

  /* 只复用**已经加载**的 JSAPI，不主动加载：
     自检是设置页里的一个按钮，它不该承担加载整个地图 SDK 的代价，
     也不该在用户还没决定用不用地图时就打一发网络请求。
     未加载时如实说「保存后刷新页面再自检」，而不是谎报可用或不可用。 */
  const amap = (window as unknown as { AMap?: unknown }).AMap
  if (!amap) {
    return { id: 'jsapi', mode: 'unreachable', reason: 'NOT_CALLED', info: '' }
  }

  try {
    const probe = await probeJsapiSecurity(amap)
    if (probe.ok) {
      return { id: 'jsapi', mode: 'realtime', reason: 'OK', info: probe.info }
    }
    return {
      id: 'jsapi',
      mode: 'unreachable',
      /* 平台不匹配与安全密钥错误是两种修复动作，分类必须沿用 capabilities 的口径。 */
      reason: /USERKEY_PLAT|INVALID_USER_KEY/i.test(probe.info)
        ? 'KEY_PLATFORM_MISMATCH'
        : probe.security
          ? 'SECURITY_FAILED'
          : 'UPSTREAM_UNREACHABLE',
      info: probe.info,
    }
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error)
    return {
      id: 'jsapi',
      mode: 'unreachable',
      reason: /USERKEY_PLAT|INVALID_USER_KEY/i.test(text)
        ? 'KEY_PLATFORM_MISMATCH'
        : /SCODE|SECURITY/i.test(text)
          ? 'SECURITY_FAILED'
          : 'LOAD_FAILED',
      info: text,
    }
  }
}

async function checkRest(keys: ReturnType<typeof loadAmapKeys>): Promise<KeyCheckItem> {
  if (!keys.webServiceKey) {
    return { id: 'rest', mode: 'unreachable', reason: 'NO_SERVICE_KEY', info: '' }
  }
  try {
    /* 最小请求：只查一个地址是否可地理编码，不产生业务数据。 */
    const result = await callAmapTool('maps_geo', { address: '长沙市' })
    return {
      id: 'rest',
      mode: result.dataMode,
      reason: 'OK',
      info: '',
    }
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error)
    return {
      id: 'rest',
      mode: 'unreachable',
      /* INVALID_USER_KEY 是「Key 不正确或过期」，归平台不匹配这一类动作（换 Key）。 */
      reason: /INVALID_USER_KEY|USERKEY_PLAT/i.test(text) ? 'KEY_PLATFORM_MISMATCH' : 'UPSTREAM_UNREACHABLE',
      info: text,
    }
  }
}
