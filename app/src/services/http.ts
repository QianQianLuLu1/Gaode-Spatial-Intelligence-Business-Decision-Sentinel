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
  const res = await fetch(path, { ...init, signal: init.signal ?? AbortSignal.timeout(timeoutMs) })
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
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
