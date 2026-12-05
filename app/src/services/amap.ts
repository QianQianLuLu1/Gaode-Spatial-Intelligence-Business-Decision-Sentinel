import type { DataMode } from '@/domain/site/types'
import { isRecord, requestJson } from './http'

export class AmapError extends Error {
  readonly tool: string
  readonly dataMode: DataMode
  readonly reason: string

  constructor(tool: string, reason: string, dataMode: DataMode = 'unreachable') {
    super(`高德「${tool}」不可用：${reason}`)
    this.name = 'AmapError'
    this.tool = tool
    this.dataMode = dataMode
    this.reason = reason
  }
}

export interface AmapToolResult<T> {
  tool: string
  dataMode: DataMode
  data: T
  fetchedAt: string | null
  raw: unknown
}

const MODES: readonly DataMode[] = ['realtime', 'cached', 'frozen-sample', 'unreachable']

function asMode(value: unknown): DataMode {
  return typeof value === 'string' && MODES.includes(value as DataMode) ? (value as DataMode) : 'unreachable'
}

export async function callAmapTool<T = unknown>(tool: string, args: Record<string, unknown>): Promise<AmapToolResult<T>> {
  const { body } = await requestJson(`/api/amap/${encodeURIComponent(tool)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  if (!isRecord(body)) throw new AmapError(tool, '响应不是对象')
  if (body.ok !== true) {
    const reason = String(body.reason || body.error || 'unknown')
    throw new AmapError(tool, reason, asMode(body.data_mode))
  }
  const dataMode = asMode(body.data_mode)
  if (dataMode === 'unreachable') throw new AmapError(tool, '上游不可达', dataMode)
  return {
    tool,
    dataMode,
    data: body.data as T,
    fetchedAt: typeof body.fetched_at === 'string' ? body.fetched_at : null,
    raw: body,
  }
}

export interface AmapStatus {
  ok: boolean
  configured: boolean
  mode: string
  tools: number
}

export async function fetchAmapStatus(): Promise<AmapStatus> {
  const { body } = await requestJson('/api/amap/status')
  if (!isRecord(body)) throw new AmapError('status', '响应不是对象')
  return {
    ok: body.ok === true,
    configured: body.configured === true,
    mode: String(body.mode || 'unknown'),
    tools: Array.isArray(body.tools) ? body.tools.length : 0,
  }
}
