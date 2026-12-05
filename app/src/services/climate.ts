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
