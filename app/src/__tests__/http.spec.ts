import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, requestJson } from '@/services/http'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
  vi.useRealTimers()
})

describe('requestJson 网络失败翻译', () => {
  it('fetch 抛 TypeError 时转成中文「网络不可达」，不把 Failed to fetch 漏到界面', async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    }) as unknown as typeof fetch

    await expect(requestJson('/api/anything')).rejects.toMatchObject({
      message: '网络不可达（服务未启动或已断网）',
      status: 0,
    })
  })

  it('超时错误转成「请求超时」，与断网区分', async () => {
    globalThis.fetch = vi.fn(async () => {
      const err = new Error('timeout')
      err.name = 'TimeoutError'
      throw err
    }) as unknown as typeof fetch

    await expect(requestJson('/api/anything')).rejects.toBeInstanceOf(ApiError)
    await expect(requestJson('/api/anything')).rejects.toMatchObject({ message: '请求超时（20s）' })
  })
})
