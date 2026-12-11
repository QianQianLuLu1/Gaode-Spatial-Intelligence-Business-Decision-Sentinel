import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runKeySelfCheck } from '@/services/key-check'
import { saveAmapKeys, clearAmapKeys } from '@/services/keys'
import { resetCapabilities, getCapabilitySnapshot } from '@/map/capabilities'

/**
 * S1-3：密钥自检。
 *
 * 关键口径：
 * - 成功一律 realtime（自检是真实上游调用），失败一律 unreachable 且不带数据。
 * - Key 平台不匹配必须归 KEY_PLATFORM_MISMATCH，而不是 SECURITY_FAILED——
 *   两者的修复动作不同（换 Key vs 重配安全密钥），合并会让用户走错路。
 */

beforeEach(() => {
  localStorage.clear()
  clearAmapKeys()
  resetCapabilities()
  vi.unstubAllGlobals()
})

describe('密钥自检：未配置', () => {
  it('三类 Key 全空时，两项检查各自给出「未配置」原因码，不发任何请求', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    const result = await runKeySelfCheck()

    expect(result.configured.complete).toBe(false)
    const jsapi = result.items.find((item) => item.id === 'jsapi')!
    const rest = result.items.find((item) => item.id === 'rest')!
    expect(jsapi.mode).toBe('unreachable')
    expect(jsapi.reason).toBe('NO_JSAPI_KEY')
    expect(rest.mode).toBe('unreachable')
    expect(rest.reason).toBe('NO_SERVICE_KEY')
    /* 未配置时不该产生任何网络请求：自检不能为了「给个结果」而凭空请求。 */
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('只有 Web 端 Key、缺安全密钥时，JS API 侧停在 NO_SECURITY_CODE', async () => {
    saveAmapKeys({ jsapiKey: 'js-x', securityJsCode: '', webServiceKey: '' })
    const result = await runKeySelfCheck()
    const jsapi = result.items.find((item) => item.id === 'jsapi')!
    expect(jsapi.reason).toBe('NO_SECURITY_CODE')
  })
})

/* requestJson 走 res.text() 再 JSON.parse，且要求 res.ok 与 res.headers。
   mock 必须符合这个形状，否则会在解析层就抛错，测不到真正要验的分类逻辑。 */
function jsonResponse(body: unknown, ok = true) {
  return {
    ok,
    status: ok ? 200 : 400,
    headers: new Headers(),
    text: async () => JSON.stringify(body),
  }
}

describe('密钥自检：REST 侧', () => {
  it('REST 成功记 realtime，且五槽 rest 槽同步转绿', async () => {
    saveAmapKeys({ jsapiKey: '', securityJsCode: '', webServiceKey: 'svc-x' })
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ status: '1', geocodes: [{ formatted_address: '长沙市' }] })))

    const result = await runKeySelfCheck()
    const rest = result.items.find((item) => item.id === 'rest')!
    expect(rest.mode).toBe('realtime')
    expect(rest.reason).toBe('OK')
    expect(getCapabilitySnapshot().rest.mode).toBe('realtime')
  })

  it('上游返回 INVALID_USER_KEY 时归 KEY_PLATFORM_MISMATCH，不归上游不可达', async () => {
    saveAmapKeys({ jsapiKey: '', securityJsCode: '', webServiceKey: 'wrong-platform-key' })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ status: '0', info: 'INVALID_USER_KEY', infocode: '10001' })),
    )

    const result = await runKeySelfCheck()
    const rest = result.items.find((item) => item.id === 'rest')!
    expect(rest.mode).toBe('unreachable')
    expect(rest.reason).toBe('KEY_PLATFORM_MISMATCH')
    /* 五槽同步：界面上的灯不能继续显示绿灯。 */
    expect(getCapabilitySnapshot().rest.reason).toBe('KEY_PLATFORM_MISMATCH')
  })

  it('网络层失败归 UPSTREAM_UNREACHABLE，不冒充上游拒绝', async () => {
    saveAmapKeys({ jsapiKey: '', securityJsCode: '', webServiceKey: 'svc-x' })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )

    const result = await runKeySelfCheck()
    const rest = result.items.find((item) => item.id === 'rest')!
    expect(rest.reason).toBe('UPSTREAM_UNREACHABLE')
  })

  it('认不出的上游 info 回落 UPSTREAM_UNREACHABLE，不凭空给归因', async () => {
    saveAmapKeys({ jsapiKey: '', securityJsCode: '', webServiceKey: 'svc-x' })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ status: '0', info: 'DAILY_QUERY_OVER_LIMIT', infocode: '10003' })),
    )

    const result = await runKeySelfCheck()
    const rest = result.items.find((item) => item.id === 'rest')!
    expect(rest.reason).toBe('UPSTREAM_UNREACHABLE')
  })

  it('失败时绝不携带数据：mode 只能是 unreachable', async () => {
    saveAmapKeys({ jsapiKey: '', securityJsCode: '', webServiceKey: 'svc-x' })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ status: '0', info: 'DAILY_QUERY_OVER_LIMIT', infocode: '10003' })),
    )

    const result = await runKeySelfCheck()
    for (const item of result.items) {
      if (item.mode !== 'realtime') {
        expect(item.mode).toBe('unreachable')
        /* 失败项不得带任何 payload 形态的字段。 */
        expect(item).not.toHaveProperty('data')
        expect(item).not.toHaveProperty('payload')
      }
    }
  })
})

describe('密钥自检：五槽状态', () => {
  it('自检前先按当前 Key 重算五槽，灯与设置页状态同源', async () => {
    saveAmapKeys({ jsapiKey: 'js-x', securityJsCode: 'sec-x', webServiceKey: 'svc-x' })
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ status: '1', geocodes: [] })))

    await runKeySelfCheck()
    /* 已配置但 JS API 未真正加载：不得预支 realtime。 */
    const snapshot = getCapabilitySnapshot()
    expect(snapshot.rest.mode).toBe('realtime')
    expect(snapshot.basemap.mode).not.toBe('realtime')
  })

  it('JS API 未加载时不主动加载 SDK，只如实报 NOT_CALLED', async () => {
    saveAmapKeys({ jsapiKey: 'js-x', securityJsCode: 'sec-x', webServiceKey: '' })
    vi.stubGlobal('window', { ...window, AMap: undefined })

    const result = await runKeySelfCheck()
    const jsapi = result.items.find((item) => item.id === 'jsapi')!
    /* 自检不该承担加载整个地图 SDK 的代价，也不该谎报可用。 */
    expect(jsapi.mode).toBe('unreachable')
    expect(jsapi.reason).toBe('NOT_CALLED')
  })

  it('自检不修改 localStorage：只读 Key，不写回', async () => {
    saveAmapKeys({ jsapiKey: '', securityJsCode: '', webServiceKey: 'svc-x' })
    const before = localStorage.getItem('sentinel.amap-keys.v1')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ status: '1', geocodes: [] }) })),
    )

    await runKeySelfCheck()
    expect(localStorage.getItem('sentinel.amap-keys.v1')).toBe(before)
  })

  it('永不抛错：任何异常都折叠成 unreachable', async () => {
    saveAmapKeys({ jsapiKey: '', securityJsCode: '', webServiceKey: 'svc-x' })
    vi.stubGlobal('fetch', vi.fn(() => undefined))

    await expect(runKeySelfCheck()).resolves.toBeTruthy()
  })
})
