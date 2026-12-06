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

/**
 * 无后端架构：浏览器直连 Open-Meteo 公开 API（CC BY 4.0，支持 CORS）。
 * 判级与取值口径与服务端 climate/core.mjs 完全一致，保证结论不漂移：
 * - 高温：≥40 严重 / ≥37 高 / ≥35 中；低温 ≤0 中 / ≤-10 高 / ≤-20 严重；取最坏档，无风险为 low。
 * - 洪涝：只有 GloFAS 预报峰值，无经验证分级基线，恒 insufficient，不据此判定通过。
 */
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'
const FLOOD_URL = 'https://flood-api.open-meteo.com/v1/flood'

const HEAT_THRESHOLD =
  '高温：≥35℃ 中 / ≥37℃ 高 / ≥40℃ 严重（中央气象台高温预警分级参考）；低温：≤0℃ 中 / ≤-10℃ 高 / ≤-20℃ 严重'
const FLOOD_THRESHOLD = '尚无经验证的洪水分级基线；集合预报中位数仅描述预报成员分布'

const RISK_RANK: Record<string, number> = { low: 0, moderate: 1, high: 2, severe: 3 }

function worstRisk(a: string | null, b: string | null): string | null {
  if (a == null) return b == null ? null : b
  if (b == null) return a
  return RISK_RANK[a] >= RISK_RANK[b] ? a : b
}

/** 与服务端 assessHeat 同口径：当前温 / 今日最高 / 今日最低取最坏档。 */
function assessHeat(currentC: number | null, tmaxC: number | null, tminC: number | null): string | null {
  const values = [currentC, tmaxC, tminC]
  if (!values.some((t): t is number => t !== null && Number.isFinite(t))) return null
  let hot: string | null = null
  for (const t of [currentC, tmaxC]) {
    if (t === null || !Number.isFinite(t)) continue
    hot = worstRisk(hot, t >= 40 ? 'severe' : t >= 37 ? 'high' : t >= 35 ? 'moderate' : null)
  }
  let cold: string | null = null
  for (const t of [tminC, currentC]) {
    if (t === null || !Number.isFinite(t)) continue
    cold = worstRisk(cold, t <= -20 ? 'severe' : t <= -10 ? 'high' : t <= 0 ? 'moderate' : null)
  }
  return worstRisk(hot, cold) ?? 'low'
}

function numOrNull(value: unknown): number | null {
  /* null/undefined 必须显式排除：Number(null) === 0 会把缺测伪装成零值。 */
  if (value === null || value === undefined) return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

/** 网络层失败（超时/断网/坏 JSON）统一转 ClimateError，保持上层错误类型契约不变。 */
async function fetchClimateJson(url: string): Promise<Record<string, unknown>> {
  let body: unknown
  try {
    ;({ body } = await requestJson(url))
  } catch (err) {
    if (err instanceof ClimateError) throw err
    throw new ClimateError(err instanceof Error ? err.message : '气候数据不可用')
  }
  if (!isRecord(body)) throw new ClimateError('气候响应不是对象')
  return body
}

export async function fetchHeat(lat: number, lon: number): Promise<HeatResult> {
  const query = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: 'temperature_2m,apparent_temperature,weather_code',
    daily: 'temperature_2m_max,temperature_2m_min',
    forecast_days: '1',
    timezone: 'auto',
  })
  const body = await fetchClimateJson(`${FORECAST_URL}?${query.toString()}`)
  const current = isRecord(body.current) ? body.current : null
  const daily = isRecord(body.daily) ? body.daily : null
  const temp = numOrNull(current?.temperature_2m)
  const tmax = Array.isArray(daily?.temperature_2m_max) ? numOrNull(daily?.temperature_2m_max[0]) : null
  const tmin = Array.isArray(daily?.temperature_2m_min) ? numOrNull(daily?.temperature_2m_min[0]) : null
  if (temp === null && tmax === null && tmin === null) {
    throw new ClimateError('高温响应缺少温度观测')
  }
  /* 判级与 value 用同一取整值：下发精度即复算精度（与服务端同口径）。 */
  const value = temp === null ? null : Math.round(temp * 10) / 10
  const risk = assessHeat(value, tmax, tmin)
  return {
    dataMode: 'realtime',
    riskLevel: risk,
    assessmentStatus: risk == null ? 'insufficient' : 'rated',
    value,
    unit: '℃',
    asOf: typeof current?.time === 'string' ? current.time : new Date().toISOString(),
    raw: body,
  }
}

/** 洪涝当前只有预报峰值、没有经验证的分级基线；前端只做暴露展示，不据此判定通过。 */
export async function fetchFlood(lat: number, lon: number): Promise<FloodResult> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    throw new ClimateError('经纬度不合法')
  }
  const query = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    daily: 'river_discharge,river_discharge_median',
    forecast_days: '5',
  })
  const body = await fetchClimateJson(`${FLOOD_URL}?${query.toString()}`)
  const daily = isRecord(body.daily) ? body.daily : null
  const time = Array.isArray(daily?.time) ? daily?.time : []
  const discharge = Array.isArray(daily?.river_discharge) ? daily?.river_discharge : []
  const median = Array.isArray(daily?.river_discharge_median) ? daily?.river_discharge_median : []
  /* 与服务端同口径：取有效行（非空且 ≥0）中流量最大者为峰值。 */
  let peak: { date: string; discharge: number; median: number | null } | null = null
  for (let index = 0; index < discharge.length; index += 1) {
    const value = numOrNull(discharge[index])
    if (value === null || value < 0) continue
    if (!peak || value > peak.discharge) {
      peak = {
        date: typeof time[index] === 'string' ? time[index] : '',
        discharge: value,
        median: numOrNull(median[index]),
      }
    }
  }
  if (!peak) throw new ClimateError('洪涝响应缺少预报峰值', 'realtime')
  return {
    dataMode: 'realtime',
    riskLevel: null,
    assessmentStatus: 'insufficient',
    value: peak.discharge,
    unit: 'm³/s',
    date: peak.date || null,
    median: peak.median,
    threshold: FLOOD_THRESHOLD,
    asOf: new Date().toISOString(),
    raw: body,
  }
}

export { HEAT_THRESHOLD }
