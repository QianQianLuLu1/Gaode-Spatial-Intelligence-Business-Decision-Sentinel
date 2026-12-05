import { routeTask } from '@/domain/site/route-task'
import { validateCost } from '@/domain/site/cost'
import { ACCESS, COMPETITION, MALL_DISTANCE, SITE_BUDGET, TRADE_AREA } from '@/domain/site/constants'
import { evaluateSite } from '@/domain/site/evaluate-site'
import { hashPayload } from '@/domain/site/evidence'
import type {
  CandidateSite,
  Category,
  DataMode,
  Evidence,
  StepId,
  StepResult,
  TaskType,
} from '@/domain/site/types'
import { AmapError, callAmapTool, type AmapToolResult } from './amap'
import { ClimateError, fetchFlood, fetchHeat } from './climate'

export class BudgetExceededError extends Error {
  constructor(limit: number) {
    super(`单点调用预算 ${limit} 次已用尽`)
    this.name = 'BudgetExceededError'
  }
}

export interface CollectResult {
  steps: StepResult[]
  calls: number
  notes: string[]
  budgetExceeded: boolean
}

interface CollectOptions {
  budgetPerSite?: number
  now?: Date
}

function coordOf(value: unknown): [number, number] | null {
  if (typeof value !== 'string') return null
  const parts = value.split(',')
  if (parts.length !== 2) return null
  const lng = Number(parts[0])
  const lat = Number(parts[1])
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null
  return [lng, lat]
}

function haversine(a: [number, number], b: [number, number]): number {
  const R = 6_371_000
  const toRad = (n: number) => (n * Math.PI) / 180
  const dLat = toRad(b[1] - a[1])
  const dLng = toRad(b[0] - a[0])
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

function firstPoi(data: unknown): { name: string; location: [number, number] | null } | null {
  if (!data || typeof data !== 'object') return null
  const pois = (data as { pois?: unknown }).pois
  if (!Array.isArray(pois) || pois.length === 0) return null
  const poi = pois[0] as { name?: unknown; location?: unknown }
  return {
    name: typeof poi.name === 'string' ? poi.name : '最近枢纽',
    location: coordOf(poi.location),
  }
}

function poiCount(data: unknown): number | null {
  if (!data || typeof data !== 'object') return null
  const pois = (data as { pois?: unknown }).pois
  return Array.isArray(pois) ? pois.length : null
}

function routeMetrics(data: unknown): { distance: number; duration: number } | null {
  if (!data || typeof data !== 'object') return null
  const route = (data as { route?: unknown }).route
  if (!route || typeof route !== 'object') return null
  const paths = (route as { paths?: unknown }).paths
  if (!Array.isArray(paths) || paths.length === 0) return null
  const path = paths[0] as { distance?: unknown; duration?: unknown }
  const distance = Number(path.distance)
  const duration = Number(path.duration)
  if (!Number.isFinite(distance) || !Number.isFinite(duration)) return null
  return { distance, duration }
}

function geoPoint(data: unknown): { location: [number, number]; district: string | null } | null {
  if (!data || typeof data !== 'object') return null
  const results = (data as { results?: unknown }).results
  if (!Array.isArray(results) || results.length === 0) return null
  const first = results[0] as { location?: unknown; district?: unknown }
  const location = coordOf(first.location)
  if (!location) return null
  return { location, district: typeof first.district === 'string' ? first.district : null }
}

function setStep(
  steps: StepResult[],
  id: StepId,
  status: StepResult['status'],
  summary: string,
  evidence: Evidence[] = [],
  blocker?: string,
): void {
  const step = steps.find((item) => item.id === id)
  if (!step) return
  step.status = status
  step.summary = summary
  step.evidence = evidence
  if (blocker) step.blocker = blocker
}

/** 商场父级距离分级；抽成纯函数便于锁边界，避免测试依赖浮点距离。 */
export function classifyMallDistance(distance: number): StepResult['status'] {
  if (!Number.isFinite(distance) || distance < 0) return 'unknown'
  if (distance <= MALL_DISTANCE.pass) return 'pass'
  if (distance <= MALL_DISTANCE.warn) return 'warn'
  return 'fail'
}

/** 单点 live 采集：锚点 → 商圈 → 竞争 → 可达 → 气候 → 成本 → 结论。失败项转 unknown 并记缺口。 */
export async function collectLive(
  base: CandidateSite,
  taskType: TaskType,
  category: Category,
  options: CollectOptions = {},
): Promise<CollectResult> {
  const now = options.now ?? new Date()
  const budget = options.budgetPerSite ?? SITE_BUDGET
  const steps = routeTask(taskType)
  const notes: string[] = []
  let calls = 0
  let budgetExceeded = false

  async function call<T>(tool: string, args: Record<string, unknown>): Promise<AmapToolResult<T>> {
    if (calls >= budget) {
      budgetExceeded = true
      throw new BudgetExceededError(budget)
    }
    calls += 1
    return callAmapTool<T>(tool, args)
  }

  function evidenceOf<T>(
    stepId: StepId,
    tool: string,
    label: string,
    result: AmapToolResult<T>,
    geometry?: Evidence['geometry'],
    proxy = false,
    asOf?: string | null,
  ): Evidence {
    return {
      id: `${base.id}-${stepId}-${calls}`,
      stepId,
      source: '高德 MCP',
      tool,
      label,
      asOf: asOf || result.fetchedAt || now.toISOString(),
      dataMode: result.dataMode,
      proxy,
      geometry,
      payloadHash: hashPayload(result.raw),
    }
  }

  /* ── 锚点：地理编码 + 800 m 内地铁/公交枢纽 ── */
  let hub: { name: string; location: [number, number] } | null = null
  try {
    const location = `${base.lngLat[0]},${base.lngLat[1]}`
    const geo = await call('maps_geo', { address: `${base.address || base.name}`, city: '长沙' })
    const point = geoPoint(geo.data)
    if (!point) {
      setStep(steps, 'anchor', 'unknown', '地理编码无返回，待补证')
      notes.push(`${base.name}：地理编码无返回`)
    } else {
      const offset = haversine(base.lngLat, point.location)
      const anchorEvidence = [
        evidenceOf('anchor', 'maps_geo', `地理编码命中（${point.district || '长沙'}）`, geo, {
          type: 'Point',
          coordinates: point.location,
        }),
      ]
      const metro = await call('maps_around_search', { keywords: '地铁站', location, radius: String(ACCESS.hubRadius) })
      const poi = firstPoi(metro.data)
      if (poi) {
        const hubGeo = await call('maps_geo', { address: `${poi.name} 长沙`, city: '长沙' })
        const hubPoint = geoPoint(hubGeo.data)
        if (hubPoint) hub = { name: poi.name, location: hubPoint.location }
        anchorEvidence.push(
          evidenceOf('anchor', 'maps_around_search', `800 m 内枢纽：${poi.name}`, metro, undefined, false),
        )
      }
      setStep(
        steps,
        'anchor',
        offset <= 200 ? 'pass' : 'warn',
        offset <= 200
          ? `地理编码偏差 ${Math.round(offset)} m；${hub ? `枢纽 ${hub.name}` : '未找到 800 m 内地铁站'}`
          : `地理编码偏差 ${Math.round(offset)} m，超过 200 m，需现场核对`,
        anchorEvidence,
      )
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : '锚点采集失败'
    setStep(steps, 'anchor', 'unknown', `锚点待补证：${reason}`)
    notes.push(`${base.name}：${reason}`)
  }

  /* ── 商场店：父级商场 + 楼层/入口（客户声明） ── */
  const location = `${base.lngLat[0]},${base.lngLat[1]}`
  if (steps.some((step) => step.id === 'mall_parent')) {
    const mallName = (base.mallName ?? '').trim()
    try {
      let name = mallName
      let mallLocation: [number, number] | null = null
      let tool = 'maps_geo'
      let raw: AmapToolResult<unknown> | null = null
      let proxy = false

      if (mallName) {
        /* MCP 的 around_search 归一化结果不带坐标，父级商场用地理编码拿精确点位。 */
        const geo = await call('maps_geo', { address: `${mallName} 长沙`, city: '长沙' })
        const point = geoPoint(geo.data)
        if (point) {
          mallLocation = point.location
          raw = geo
        }
      } else {
        proxy = true
        tool = 'maps_around_search'
        const malls = await call('maps_around_search', {
          keywords: '商场',
          location,
          radius: String(MALL_DISTANCE.searchRadius),
        })
        const poi = firstPoi(malls.data)
        if (poi) {
          name = poi.name
          raw = malls
          if (poi.location) {
            mallLocation = poi.location
          } else {
            const geo = await call('maps_geo', { address: `${poi.name} 长沙`, city: '长沙' })
            const point = geoPoint(geo.data)
            if (point) {
              mallLocation = point.location
              tool = 'maps_geo'
              raw = geo
            }
          }
        }
      }

      if (!mallLocation) {
        setStep(steps, 'mall_parent', 'unknown', '父级商场定位无坐标，待补证')
      } else {
        const distance = Math.round(haversine(base.lngLat, mallLocation))
        const status: StepResult['status'] = proxy ? 'warn' : classifyMallDistance(distance)
        const summary = proxy
          ? `未填父级商场；最近 ${name} 距候选 ${distance} m（代理，需客户确认）`
          : distance <= MALL_DISTANCE.pass
            ? `父级商场 ${name}，距候选 ${distance} m（≤300 m）`
            : distance <= MALL_DISTANCE.warn
              ? `父级商场 ${name}，距候选 ${distance} m（超过 300 m，需现场核对）`
              : `父级商场 ${name}，距候选 ${distance} m（超过 1,000 m，疑似不在商场内）`
        setStep(
          steps,
          'mall_parent',
          status,
          summary,
          [
            evidenceOf(
              'mall_parent',
              tool,
              `父级商场 ${name}（${distance} m）`,
              raw as AmapToolResult<unknown>,
              { type: 'Point', coordinates: mallLocation },
              proxy,
            ),
          ],
        )
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : '检索失败'
      setStep(steps, 'mall_parent', 'unknown', `父级商场待补证：${reason}`)
      notes.push(`${base.name}：父级商场 ${reason}`)
    }
  }

  if (steps.some((step) => step.id === 'floor_entrance')) {
    const floor = (base.floor ?? '').trim()
    const entrance = (base.entrance ?? '').trim()
    if (floor && entrance) {
      setStep(steps, 'floor_entrance', 'pass', `楼层 ${floor} / 入口 ${entrance}（客户提供，未走 API）`)
    } else if (!floor && !entrance) {
      setStep(steps, 'floor_entrance', 'unknown', '需客户提供楼层/入口')
    } else {
      setStep(
        steps,
        'floor_entrance',
        'unknown',
        `楼层/入口需成对提供（当前：${floor ? `楼层=${floor}` : `入口=${entrance}`}）`,
      )
    }
  }

  /* ── 街边店商圈：1,000 m 内商场密度（代理） ── */
  if (steps.some((step) => step.id === 'trade_area')) {
    try {
      const malls = await call('maps_around_search', { keywords: '商场', location, radius: String(TRADE_AREA.radius) })
      const count = poiCount(malls.data)
      if (count === null) {
        setStep(steps, 'trade_area', 'unknown', '商圈检索无返回，待补证')
      } else {
        setStep(
          steps,
          'trade_area',
          count > 0 ? 'pass' : 'warn',
          count > 0 ? `1,000 m 内商场 ${count} 个（密度代理）` : '1,000 m 内未检索到商场，需人工核',
          [evidenceOf('trade_area', 'maps_around_search', `商场 ${count} 个（密度代理）`, malls, undefined, true)],
        )
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : '检索失败'
      setStep(steps, 'trade_area', 'unknown', `商圈待补证：${reason}`)
      notes.push(`${base.name}：商圈 ${reason}`)
    }
  }

  /* ── 竞争：1,000 m 内同类门店密度 ── */
  try {
    const location = `${base.lngLat[0]},${base.lngLat[1]}`
    const keyword = category === 'tea' ? '茶饮' : '咖啡'
    const competition = await call('maps_around_search', {
      keywords: keyword,
      location,
      radius: String(COMPETITION.radius),
    })
    const count = poiCount(competition.data)
    if (count === null) {
      setStep(steps, 'competition', 'unknown', '同类门店检索无返回，待补证')
    } else {
      const threshold = COMPETITION.thresholds[category]
      const capped = count >= COMPETITION.pageCap
      const countText = capped ? `≥${COMPETITION.pageCap}（高德单页返回上限）` : `${count}`
      const radiusLabel = COMPETITION.radius.toLocaleString('en-US')
      const status: StepResult['status'] = count === 0 ? 'warn' : count <= threshold ? 'pass' : 'fail'
      setStep(
        steps,
        'competition',
        status,
        count === 0
          ? `${radiusLabel} m 内未检索到同类门店，可能是空白市场，也可能是检索遗漏`
          : `${radiusLabel} m 内同类门店 ${countText} 家（阈值 ${threshold}）`,
        [evidenceOf('competition', 'maps_around_search', `${keyword}门店 ${countText}`, competition)],
      )
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : '检索失败'
    setStep(steps, 'competition', 'unknown', `竞争待补证：${reason}`)
    notes.push(`${base.name}：竞争 ${reason}`)
  }

  /* ── 可达：候选点到枢纽步行 ── */
  if (!hub) {
    setStep(steps, 'access', 'unknown', '缺少可达枢纽坐标，待补证')
  } else {
    try {
      const walking = await call('maps_direction_walking', {
        origin: `${base.lngLat[0]},${base.lngLat[1]}`,
        destination: `${hub.location[0]},${hub.location[1]}`,
      })
      const metrics = routeMetrics(walking.data)
      if (!metrics) {
        setStep(steps, 'access', 'unknown', '步行路径无返回，待补证')
      } else {
        const status: StepResult['status'] =
          metrics.distance <= 800 ? 'pass' : metrics.distance <= 1_200 ? 'warn' : 'fail'
        setStep(
          steps,
          'access',
          status,
          `步行 ${metrics.distance} m / ${Math.round(metrics.duration / 60)} min 到 ${hub.name}`,
          [
            evidenceOf('access', 'maps_direction_walking', `步行 ${metrics.distance} m`, walking, {
              type: 'LineString',
              coordinates: [base.lngLat, hub.location],
            }),
          ],
        )
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : '路径失败'
      setStep(steps, 'access', 'unknown', `可达待补证：${reason}`)
      notes.push(`${base.name}：可达 ${reason}`)
    }
  }

  /* ── 气候：高温风险 + 洪涝暴露（洪涝不评级） ── */
  try {
    if (calls >= budget) {
      budgetExceeded = true
      throw new BudgetExceededError(budget)
    }
    calls += 1
    const heat = await fetchHeat(base.lngLat[1], base.lngLat[0])
    const status: StepResult['status'] =
      heat.assessmentStatus === 'insufficient'
        ? 'unknown'
        : heat.riskLevel === 'high' || heat.riskLevel === 'severe'
          ? 'warn'
          : 'pass'
    const heatEvidence: Evidence = {
      id: `${base.id}-climate-${calls}`,
      stepId: 'climate',
      source: 'Open-Meteo / 气候工具箱',
      tool: 'climate/heat',
      label: `当前温度 ${heat.value ?? '—'} ${heat.unit ?? ''}`.trim(),
      asOf: heat.asOf || now.toISOString(),
      dataMode: heat.dataMode,
      proxy: false,
      payloadHash: hashPayload(heat.raw),
    }

    let floodEvidence: Evidence | null = null
    let floodText = ''
    if (status !== 'unknown' && calls >= budget) {
      notes.push(`${base.name}：预算已满，未取洪涝预报`)
    } else if (status !== 'unknown') {
      calls += 1
      try {
        const flood = await fetchFlood(base.lngLat[1], base.lngLat[0])
        const unitText = flood.unit ? ` ${flood.unit}` : ''
        const dateText = flood.date ? `，${flood.date}` : ''
        const grade = flood.assessmentStatus === 'rated' ? (flood.riskLevel || '已评级') : '未分级'
        const label = `洪涝预报峰值 ${flood.value}${unitText}${dateText}（${grade}）`
        floodEvidence = {
          id: `${base.id}-climate-flood-${calls}`,
          stepId: 'climate',
          source: 'Open-Meteo Flood / GloFAS',
          tool: 'climate/flood',
          label,
          asOf: flood.asOf || now.toISOString(),
          dataMode: flood.dataMode,
          proxy: false,
          payloadHash: hashPayload(flood.raw),
        }
        floodText = `；${label}`
      } catch (err) {
        const reason = err instanceof Error ? err.message : '洪涝数据不可达'
        notes.push(`${base.name}：洪涝 ${reason}`)
      }
    }

    setStep(
      steps,
      'climate',
      status,
      status === 'unknown'
        ? '气候数据不足，待补证'
        : `高温风险 ${heat.riskLevel || '未评级'}；当前 ${heat.value ?? '—'} ℃${floodText}`,
      status === 'unknown' ? [] : [heatEvidence, ...(floodEvidence ? [floodEvidence] : [])],
    )
  } catch (err) {
    const reason = err instanceof ClimateError ? err.message : '气候数据不可达'
    setStep(steps, 'climate', 'unknown', `气候待补证：${reason}`)
    notes.push(`${base.name}：气候 ${reason}`)
  }

  /* ── 成本：三字段校验 ── */
  const cost = validateCost({ rent: base.rent, area: base.area, leaseYears: base.leaseYears })
  if (!cost.ok) {
    setStep(steps, 'cost', 'fail', `成本字段非法：${cost.errors.map((item) => item.message).join('；')}`)
  } else if (cost.missing.length > 0) {
    setStep(steps, 'cost', 'unknown', '成本缺失：' + cost.missing.join('、'))
  } else {
    setStep(
      steps,
      'cost',
      'pass',
      `租金 ${cost.values.rent} 元/月；面积 ${cost.values.area} ㎡；租期 ${cost.values.leaseYears} 年`,
    )
  }

  const candidate: CandidateSite = { ...base, steps, ...cost.values }
  const evaluation = evaluateSite(candidate, now)
  setStep(
    steps,
    'conclusion',
    evaluation.verdict === 'go' ? 'pass' : evaluation.verdict === 'supplement' ? 'warn' : 'fail',
    evaluation.headline,
  )

  if (budgetExceeded) notes.push(`${base.name}：达到单点调用预算 ${budget} 次，剩余步骤未采集`)

  return { steps, calls, notes, budgetExceeded }
}

/** 把 AmapError / ClimateError 转成 UI 可读的缺口，不伪造数值。 */
export function describeFailure(error: unknown): string {
  if (error instanceof AmapError) return `高德 ${error.tool}：${error.reason}`
  if (error instanceof ClimateError) return `气候：${error.message}`
  if (error instanceof BudgetExceededError) return '调用预算已用尽'
  return error instanceof Error ? error.message : '未知错误'
}

export type { DataMode }
