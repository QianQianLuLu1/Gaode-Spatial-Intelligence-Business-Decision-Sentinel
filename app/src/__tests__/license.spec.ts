import { describe, it, expect } from 'vitest'
import { UNVERIFIED_LICENSE, fetchLicense, normalizeLicense } from '@/services/license'

describe('许可状态：不可信输入一律降级', () => {
  it('verified 才允许商用导出', () => {
    expect(normalizeLicense({ status: 'verified' })).toMatchObject({
      status: 'verified',
      canCommercialExport: true,
      watermarkRequired: false,
    })
  })

  it('demo 只允许带水印演示，不可商用导出', () => {
    expect(normalizeLicense({ status: 'demo' })).toMatchObject({
      status: 'demo',
      canCommercialExport: false,
      watermarkRequired: true,
    })
  })

  it('未知 / 缺失 / 非字符串状态降级为 unverified', () => {
    for (const bad of [null, undefined, {}, { status: 'paid' }, { status: 1 }, 'verified']) {
      expect(normalizeLicense(bad)).toBe(UNVERIFIED_LICENSE)
    }
  })
})

describe('许可状态：接口失败兜底', () => {
  const failingFetch = (async () => new Response('boom', { status: 500 })) as unknown as typeof fetch
  const throwingFetch = (async () => {
    throw new Error('offline')
  }) as unknown as typeof fetch

  it('非 200 返回 unverified，不抛', async () => {
    await expect(fetchLicense(failingFetch)).resolves.toBe(UNVERIFIED_LICENSE)
  })

  it('网络异常返回 unverified，不抛', async () => {
    await expect(fetchLicense(throwingFetch)).resolves.toBe(UNVERIFIED_LICENSE)
  })

  it('正常返回按状态映射', async () => {
    const ok = (async () => new Response(JSON.stringify({ ok: true, status: 'verified' }), { status: 200 })) as unknown as typeof fetch
    const info = await fetchLicense(ok)
    expect(info.status).toBe('verified')
    expect(info.canCommercialExport).toBe(true)
  })
})
