import type { DataMode } from '@/domain/site/types'
import { isRecord, requestJson } from './http'

export class ClimateError extends Error {
  readonly dataMode: DataMode

  constructor(message: string, dataMode: DataMode = 'unreachable') {
    super(message)
    this.name = 'ClimateError'
    this.dataMode = dataMode
  }
}

export interface HeatResult {
  dataMode: DataMode
  riskLevel: string | null
  assessmentStatus: string | null
  value: number | null
  unit: string | null
  asOf: string | null
  raw: unknown
}

export interface FloodResult {
  dataMode: DataMode
  riskLevel: string | null
  assessmentStatus: string
  value: number
  unit: string | null
  date: string | null
  median: number | null
  threshold: string | null
  asOf: string | null
  raw: unknown
}

function modeFrom(headers: Headers): DataMode {
  const value = headers.get('x-ge-data-mode')
  if (value === 'live') return 'realtime'
  if (value === 'sample') return 'frozen-sample'
  return 'realtime'
}

export async function fetchHeat(lat: number, lon: number): Promise<HeatResult> {
  const { body, headers } = await requestJson(`/api/climate/heat?lat=${lat}&lon=${lon}`)
  if (!isRecord(body)) throw new ClimateError('气候响应不是对象')
  if (body.ok !== true) throw new ClimateError(String(body.message || body.error || '气候数据不可用'))
  const evidence = isRecord(body.evidence) ? body.evidence : {}
  return {
    dataMode: modeFrom(headers),
    riskLevel: typeof body.risk_level === 'string' ? body.risk_level : null,
    assessmentStatus: typeof body.assessment_status === 'string' ? body.assessment_status : null,
    value: typeof evidence.value === 'number' ? evidence.value : null,
    unit: typeof evidence.unit === 'string' ? evidence.unit : null,
    asOf: typeof body.as_of === 'string' ? body.as_of : null,
    raw: body,
  }
}

/** 洪涝当前只有预报峰值、没有经验证的分级基线；前端只做暴露展示，不据此判定通过。 */
export async function fetchFlood(lat: number, lon: number): Promise<FloodResult> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    throw new ClimateError('经纬度不合法')
  }
  const { body, headers } = await requestJson(`/api/climate/flood?lat=${lat}&lon=${lon}`)
  const dataMode = modeFrom(headers)
  if (!isRecord(body)) throw new ClimateError('洪涝响应不是对象', dataMode)
  if (body.ok !== true) throw new ClimateError(String(body.message || body.error || '洪涝数据不可用'), dataMode)
  if (typeof body.assessment_status !== 'string') throw new ClimateError('洪涝响应缺少评级状态', dataMode)
  const evidence = isRecord(body.evidence) ? body.evidence : {}
  if (typeof evidence.value !== 'number' || !Number.isFinite(evidence.value)) {
    throw new ClimateError('洪涝响应缺少预报峰值', dataMode)
  }
  return {
    dataMode,
    riskLevel: typeof body.risk_level === 'string' ? body.risk_level : null,
    assessmentStatus: body.assessment_status,
    value: evidence.value,
    unit: typeof evidence.unit === 'string' ? evidence.unit : null,
    date: typeof evidence.date === 'string' ? evidence.date : null,
    median: typeof evidence.median === 'number' ? evidence.median : null,
    threshold: typeof evidence.threshold === 'string' ? evidence.threshold : null,
    asOf: typeof body.as_of === 'string' ? body.as_of : null,
    raw: body,
  }
}
