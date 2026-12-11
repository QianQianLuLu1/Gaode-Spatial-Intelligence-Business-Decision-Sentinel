import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  applyEnvironment,
  getCapabilitySnapshot,
  markJsapiFailed,
  markJsapiReady,
  markRestFailure,
  markRestSuccess,
  markSketch,
  setCapability,
  subscribeCapabilities,
} from '@/map/capabilities'
import { EMPTY_KEYS } from '@/services/keys'

const ALL_KEYS = { jsapiKey: 'js-x', securityJsCode: 'sec-x', webServiceKey: 'svc-x' }

beforeEach(() => {
  localStorage.clear()
  applyEnvironment(EMPTY_KEYS, 'https:')
})

describe('能力五槽：未配置 Key 的逐槽降级', () => {
  it('三类 Key 全空时，五个槽各自给出原因，不存在“整页不可用”的单点状态', () => {
    applyEnvironment(EMPTY_KEYS, 'https:')
    const snapshot = getCapabilitySnapshot()
    expect(snapshot.basemap).toMatchObject({ mode: 'unreachable', reason: 'NO_JSAPI_KEY' })
    expect(snapshot.poi).toMatchObject({ mode: 'unreachable', reason: 'NO_JSAPI_KEY' })
    expect(snapshot.loca).toMatchObject({ mode: 'unreachable', reason: 'NO_JSAPI_KEY' })
    expect(snapshot.rest).toMatchObject({ mode: 'unreachable', reason: 'NO_SERVICE_KEY' })
    expect(snapshot.tileFallback).toMatchObject({ mode: 'unreachable', reason: 'NO_SKETCH_DATA' })
  })

  it('只有 JSAPI Key、缺安全密钥时，地图三槽停在 NO_SECURITY_CODE', () => {
    applyEnvironment({ ...ALL_KEYS, securityJsCode: '' }, 'https:')
    const snapshot = getCapabilitySnapshot()
    expect(snapshot.basemap.reason).toBe('NO_SECURITY_CODE')
    expect(snapshot.poi.reason).toBe('NO_SECURITY_CODE')
    expect(snapshot.loca.reason).toBe('NO_SECURITY_CODE')
  })

  it('Key 齐备也不预支 realtime：加载前只标“尚未调用”', () => {
    applyEnvironment(ALL_KEYS, 'https:')
    const snapshot = getCapabilitySnapshot()
    expect(snapshot.basemap).toMatchObject({ mode: 'unreachable', reason: 'NOT_CALLED' })
    expect(snapshot.rest).toMatchObject({ mode: 'unreachable', reason: 'NOT_CALLED' })
  })

  it('file:// 协议下地图三槽统一记为 FILE_PROTOCOL', () => {
    applyEnvironment(ALL_KEYS, 'file:')
    const snapshot = getCapabilitySnapshot()
    expect(snapshot.basemap.reason).toBe('FILE_PROTOCOL')
    expect(snapshot.poi.reason).toBe('FILE_PROTOCOL')
    expect(snapshot.loca.reason).toBe('FILE_PROTOCOL')
  })
})

describe('能力五槽：成功与失败都按事实写', () => {
  it('JSAPI 加载成功写 realtime，LOCA 缺席时只降 loca 一槽', () => {
    markJsapiReady(false)
    const snapshot = getCapabilitySnapshot()
    expect(snapshot.basemap).toMatchObject({ mode: 'realtime', reason: 'OK' })
    expect(snapshot.poi.mode).toBe('realtime')
    expect(snapshot.loca).toMatchObject({ mode: 'unreachable', reason: 'LOAD_FAILED' })
  })

  it('LOCA 到位时三槽同时 realtime', () => {
    markJsapiReady(true)
    expect(getCapabilitySnapshot().loca).toMatchObject({ mode: 'realtime', reason: 'OK' })
  })

  it('安全密钥校验失败归 SECURITY_FAILED，且绝不写 realtime', () => {
    markJsapiReady(true)
    markJsapiFailed('JSAPI 错误 INVALID_USER_SCODE')
    const snapshot = getCapabilitySnapshot()
    expect(snapshot.basemap).toMatchObject({ mode: 'unreachable', reason: 'SECURITY_FAILED' })
    expect(snapshot.loca.mode).toBe('unreachable')
  })

  it('WebGL 缺失归 WEBGL_UNAVAILABLE，其他错误归 LOAD_FAILED', () => {
    markJsapiFailed('WebGL context lost')
    expect(getCapabilitySnapshot().basemap.reason).toBe('WEBGL_UNAVAILABLE')
    markJsapiFailed('network timeout')
    expect(getCapabilitySnapshot().basemap.reason).toBe('LOAD_FAILED')
  })

  it('Key 平台不匹配归 KEY_PLATFORM_MISMATCH，不再被吞进 SECURITY_FAILED', () => {
    /* 回归防线：旧正则 /SCODE|SECURITY|USERKEY_PLAT/i 会把 USERKEY_PLAT_NOMATCH
       并入 SECURITY_FAILED，用户看到「安全密钥错误」就会去重配安全密钥，
       而真正要换的是 Key 平台——修复动作完全不同，不能合并。 */
    markJsapiFailed('USERKEY_PLAT_NOMATCH')
    const snapshot = getCapabilitySnapshot()
    expect(snapshot.basemap).toMatchObject({ mode: 'unreachable', reason: 'KEY_PLATFORM_MISMATCH' })
    expect(snapshot.poi.reason).toBe('KEY_PLATFORM_MISMATCH')
    expect(snapshot.loca.reason).toBe('KEY_PLATFORM_MISMATCH')
    /* 绝不写 realtime：平台不匹配时没有任何真实观测。 */
    expect(snapshot.basemap.mode).toBe('unreachable')
  })

  it('INVALID_USER_KEY 同样归 KEY_PLATFORM_MISMATCH，与安全密钥错误区分', () => {
    markJsapiFailed('INVALID_USER_KEY')
    expect(getCapabilitySnapshot().basemap.reason).toBe('KEY_PLATFORM_MISMATCH')
  })

  it('平台不匹配优先于安全密钥：同时含两类关键词时按平台归类', () => {
    /* 分类顺序有意义：平台分支必须先于 SCODE|SECURITY 判定。 */
    markJsapiFailed('USERKEY_PLAT_NOMATCH (security check)')
    expect(getCapabilitySnapshot().basemap.reason).toBe('KEY_PLATFORM_MISMATCH')
  })

  it('纯安全密钥错误仍归 SECURITY_FAILED，未被平台分支抢走', () => {
    markJsapiFailed('INVALID_USER_SCODE')
    expect(getCapabilitySnapshot().basemap.reason).toBe('SECURITY_FAILED')
    markJsapiFailed('security code rejected')
    expect(getCapabilitySnapshot().basemap.reason).toBe('SECURITY_FAILED')
  })

  it('REST 成功写 realtime，失败立刻回落 unreachable 不残留绿灯', () => {
    applyEnvironment(ALL_KEYS, 'https:')
    markRestSuccess()
    expect(getCapabilitySnapshot().rest).toMatchObject({ mode: 'realtime', reason: 'OK' })
    markRestFailure()
    expect(getCapabilitySnapshot().rest).toMatchObject({
      mode: 'unreachable',
      reason: 'UPSTREAM_UNREACHABLE',
    })
  })

  it('离线草图只给 cached，不给 realtime', () => {
    markSketch(true)
    expect(getCapabilitySnapshot().tileFallback).toMatchObject({
      mode: 'cached',
      reason: 'SKETCH_READY',
    })
    markSketch(false)
    expect(getCapabilitySnapshot().tileFallback).toMatchObject({
      mode: 'unreachable',
      reason: 'NO_SKETCH_DATA',
    })
    expect(getCapabilitySnapshot().tileFallback.mode).not.toBe('realtime')
  })
})

describe('能力五槽：订阅与快照语义', () => {
  it('订阅者收到最新快照，退订后不再收到', () => {
    const seen: string[] = []
    const off = subscribeCapabilities((next) => seen.push(next.basemap.reason))
    setCapability('basemap', 'realtime', 'OK')
    off()
    setCapability('basemap', 'unreachable', 'LOAD_FAILED')
    expect(seen).toEqual(['OK'])
  })

  it('单个订阅者抛错不影响其他订阅者与主链路', () => {
    const good = vi.fn()
    const offBad = subscribeCapabilities(() => {
      throw new Error('boom')
    })
    const offGood = subscribeCapabilities(good)
    expect(() => setCapability('rest', 'realtime', 'OK')).not.toThrow()
    expect(good).toHaveBeenCalledTimes(1)
    offBad()
    offGood()
  })

  it('快照整体替换，改动前拿到的对象不会被后续写入污染', () => {
    const before = getCapabilitySnapshot()
    markRestSuccess()
    expect(before.rest.mode).toBe('unreachable')
    expect(getCapabilitySnapshot().rest.mode).toBe('realtime')
  })
})
