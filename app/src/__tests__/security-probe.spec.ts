import { describe, expect, it, vi } from 'vitest'
import { isSecurityInfo, probeJsapiSecurity } from '@/map/security-probe'

/* 官方《错误码描述》：INVALID_USER_SCODE 等是 Key/安全密钥校验失败的可判信号。 */
function amapStub(search: (cb: (status: string, result?: unknown) => void) => void) {
  return {
    DistrictSearch: class {
      search(_keyword: string, cb: (status: string, result?: unknown) => void): void {
        search(cb)
      }
    },
  }
}

describe('安全密钥校验探针', () => {
  it('成功：回调 complete + info OK → ok=true 且不算安全失败', async () => {
    const amap = amapStub((cb) => cb('complete', { info: 'OK', districtList: [] }))
    await expect(probeJsapiSecurity(amap)).resolves.toEqual({ ok: true, info: 'OK', security: false })
  })

  it('校验失败：回调 status=error 且 result 直接是 info 字符串 → 判为安全失败', async () => {
    const amap = amapStub((cb) => cb('error', 'INVALID_USER_SCODE'))
    await expect(probeJsapiSecurity(amap)).resolves.toEqual({
      ok: false,
      info: 'INVALID_USER_SCODE',
      security: true,
    })
  })

  it('缺少 DistrictSearch：不阻断，如实回报 NO_API', async () => {
    await expect(probeJsapiSecurity({})).resolves.toEqual({ ok: false, info: 'NO_API', security: false })
  })

  it('超时：判为未证实（非安全失败），不抛错', async () => {
    vi.useFakeTimers()
    const amap = amapStub(() => {
      /* 永不回调 */
    })
    const pending = probeJsapiSecurity(amap, 1000)
    await vi.advanceTimersByTimeAsync(1200)
    await expect(pending).resolves.toEqual({ ok: false, info: 'TIMEOUT', security: false })
    vi.useRealTimers()
  })

  it('错误码覆盖四种官方校验失败，其余不误判', () => {
    expect(isSecurityInfo('INVALID_USER_SCODE')).toBe(true)
    expect(isSecurityInfo('USERKEY_PLAT_NOMATCH')).toBe(true)
    expect(isSecurityInfo('INVALID_USER_DOMAIN')).toBe(true)
    expect(isSecurityInfo('INVALID_USER_KEY')).toBe(true)
    expect(isSecurityInfo('SERVICE_NOT_AVAILABLE')).toBe(false)
    expect(isSecurityInfo('TIMEOUT')).toBe(false)
  })
})
