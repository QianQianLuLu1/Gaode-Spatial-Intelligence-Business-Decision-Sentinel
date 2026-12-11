import { timeSearch } from '@/telemetry'

export class ApiError extends Error {
  readonly status: number
  readonly body: unknown

  constructor(message: string, status: number, body: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

export interface JsonResponse {
  body: unknown
  headers: Headers
}

/** 统一 JSON 请求：超时、非 2xx、坏 JSON 都显式抛错，不吞。 */
export async function requestJson(
  path: string,
  init: RequestInit = {},
  timeoutMs = 20_000,
): Promise<JsonResponse> {
  /* REST 侧耗时统一在此计时：这是全仓唯一的 fetch 包装。 */
  return timeSearch('rest', async () => {
    let res: Response
    try {
      res = await fetch(path, { ...init, signal: init.signal ?? AbortSignal.timeout(timeoutMs) })
    } catch (err) {
      /* 断网 / 服务未启动 / 超时都会走到这里；转成中文原因，避免界面上出现 "Failed to fetch" */
      const name = err instanceof Error ? err.name : ''
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new ApiError(`请求超时（${Math.round(timeoutMs / 1000)}s）`, 0, null)
      }
      throw new ApiError('网络不可达（服务未启动或已断网）', 0, null)
    }
    const text = await res.text()
    let body: unknown = null
    try {
      body = text ? JSON.parse(text) : null
    } catch {
      throw new ApiError(`响应不是合法 JSON（HTTP ${res.status}）`, res.status, text.slice(0, 200))
    }
    if (!res.ok) {
      throw new ApiError(`请求失败（HTTP ${res.status}）`, res.status, body)
    }
    return { body, headers: res.headers }
  })
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
