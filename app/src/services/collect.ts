import { routeTask } from '@/domain/site/route-task'
import { validateCost } from '@/domain/site/cost'
import { ACCESS, COMPETITION, EMERGENCY, MALL_DISTANCE, SITE_BUDGET, TRADE_AREA } from '@/domain/site/constants'
import { evaluateSite } from '@/domain/site/evaluate-site'
import { hashPayload } from '@/domain/site/evidence'
import { translate } from '@/i18n/translate'
import type { LocaleLike } from '@/domain/site/types'
import type {
  CandidateSite,
  Category,
  DataMode,
  Evidence,
  EvidencePoi,
  StepId,
  StepResult,
  TaskType,
} from '@/domain/site/types'
import { AmapError, callAmapTool, type AmapToolResult } from './amap'
import { detourRatio, parseStraightDistance } from './access'
import { countCompetitors } from './competition'
import { ClimateError, fetchFlood, fetchHeat } from './climate'
import { normalizePoiList, parseLngLat, toEvidencePoi } from './poi-facts'

type Bi = { zh: string; en: string }

function bi(key: string, params: Record<string, string | number> = {}): Bi {
  return { zh: translate('zh', key, params), en: translate('en', key, params) }
}

export class BudgetExceededError extends Error {
  readonly messageEn: string

  constructor(limit: number) {
    const zh = translate('zh', 'domain.collect.budget', { limit })
    super(zh)
    this.name = 'BudgetExceededError'
    this.messageEn = translate('en', 'domain.collect.budget', { limit })
  }
}

export interface CollectResult {
  steps: StepResult[]
  calls: number
  notes: string[]
  /** 采集说明同时返回英文，避免切语言后重采。旧调用可缺省。 */
  notesEn?: string[]
  budgetExceeded: boolean
}

interface CollectOptions {
  budgetPerSite?: number
  now?: Date
  /** 城市名（高德 REST 的 `city` 参数口径）；缺省长沙，仅为兼容旧调用与单测。 */
  city?: string
  /** 每发起一次请求回调一次：UI 用它显示「采集 3/18」这类实数进度。 */
  onProgress?: (info: { calls: number; budget: number }) => void
}

interface Hub {
  name: string
  nameEn: string
  location: [number, number]
}

function coordOf(value: unknown): [number, number] | null {
  return parseLngLat(value)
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

function firstPoi(data: unknown): { name: string; nameEn: string; location: [number, number] | null } | null {
  if (!data || typeof data !== 'object') return null
  const pois = (data as { pois?: unknown }).pois
  if (!Array.isArray(pois) || pois.length === 0) return null
  const poi = pois[0] as { name?: unknown; location?: unknown }
  const name = typeof poi.name === 'string' ? poi.name : '最近枢纽'
  return {
    name,
    /* 数据源的 POI 专名保留原文；兜底名才翻译。 */
    nameEn: typeof poi.name === 'string' ? poi.name : 'Nearest hub',
    location: coordOf(poi.location),
  }
}

function poiCount(data: unknown): number | null {
  if (!data || typeof data !== 'object') return null
  const pois = (data as { pois?: unknown }).pois
  return Array.isArray(pois) ? pois.length : null
}

/**
 * 周边检索 → POI 摘要（业态图表与热力图数据源）。
 * 解析统一走 poi-facts 归一化层：与 PlaceSearch 结果同一套字段口径与 uid。
 * 数量与 poiCount 同源（pois.length），不另发请求。
 */
function poiSummaries(data: unknown): EvidencePoi[] | undefined {
  if (!data || typeof data !== 'object') return undefined
  const facts = normalizePoiList((data as { pois?: unknown }).pois, 'rest')
  if (facts.length === 0) return undefined
  return facts.map(toEvidencePoi)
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

/** 高德 polyline 字符串："lng,lat;lng,lat;…"；解析为坐标数组，坏段跳过。 */
function polylinePoints(value: unknown): Array<[number, number]> {
  if (typeof value !== 'string' || !value) return []
  const points: Array<[number, number]> = []
  for (const segment of value.split(';')) {
    const point = coordOf(segment)
    if (point) points.push(point)
  }
  return points
}

/** 行政区边界：districts[0].polyline 的第一个环（≥3 点才算面），取不到返回 null。 */
function districtBoundary(data: unknown): { name: string; ring: Array<[number, number]>; adcode: string } | null {
  if (!data || typeof data !== 'object') return null
  const districts = (data as { districts?: unknown }).districts
  if (!Array.isArray(districts) || districts.length === 0) return null
  const first = districts[0] as { name?: unknown; adcode?: unknown; polyline?: unknown }
  const name = typeof first.name === 'string' ? first.name : ''
  const adcode = typeof first.adcode === 'string' ? first.adcode : ''
  /* polyline 多环用 | 分隔；商圈视图只取第一个环，其余环如实丢弃并记 note。 */
  const raw = typeof first.polyline === 'string' ? first.polyline : ''
  const firstRing = raw.split('|')[0] ?? ''
  const ring = polylinePoints(firstRing)
  if (ring.length < 3) return null
  return { name, ring, adcode }
}

/** 逆地理 AOI：regeocode.aois[0] 的名称与类型；纯道路点位没有 AOI 时返回 null。 */
function aoiOf(data: unknown): { name: string; type: string } | null {
  if (!data || typeof data !== 'object') return null
  const regeocode = (data as { regeocode?: unknown }).regeocode
  if (!regeocode || typeof regeocode !== 'object') return null
  const aois = (regeocode as { aois?: unknown }).aois
  if (!Array.isArray(aois) || aois.length === 0) return null
  const first = aois[0] as { name?: unknown; type?: unknown }
  const name = typeof first.name === 'string' ? first.name.trim() : ''
  if (!name) return null
  return { name, type: typeof first.type === 'string' ? first.type : '' }
}

/** 高德天气实况：lives[0] 的 weather/temperature/reporttime，取不到返回 null。 */function weatherLive(data: unknown): { weather: string; temperature: string; reporttime: string } | null {
  if (!data || typeof data !== 'object') return null
  const lives = (data as { lives?: unknown }).lives
  if (!Array.isArray(lives) || lives.length === 0) return null
  const first = lives[0] as { weather?: unknown; temperature?: unknown; reporttime?: unknown }
  if (typeof first.weather !== 'string' || typeof first.temperature !== 'string') return null
  return {
    weather: first.weather,
    temperature: first.temperature,
    reporttime: typeof first.reporttime === 'string' ? first.reporttime : '',
  }
}

/** 驾车路线几何：route.paths[0].steps[].polyline 逐段拼接为 LineString 坐标。 */
function drivingPath(data: unknown): Array<[number, number]> | null {
  const metrics = routeMetrics(data)
  if (!metrics) return null
  if (!data || typeof data !== 'object') return null
  const route = (data as { route?: unknown }).route
  if (!route || typeof route !== 'object') return null
  const paths = (route as { paths?: unknown }).paths
  if (!Array.isArray(paths) || paths.length === 0) return null
  const steps = (paths[0] as { steps?: unknown }).steps
  if (!Array.isArray(steps)) return null
  const points: Array<[number, number]> = []
  for (const step of steps) {
    const polyline = (step as { polyline?: unknown }).polyline
    const parsed = polylinePoints(polyline)
    /* 相邻 step 首尾相接，去重避免 LineString 重复点。 */
    for (const point of parsed) {
      const last = points[points.length - 1]
      if (!last || last[0] !== point[0] || last[1] !== point[1]) points.push(point)
    }
  }
  return points.length >= 2 ? points : null
}

function setStep(
  steps: StepResult[],
  id: StepId,
  status: StepResult['status'],
  summary: Bi,
  evidence: Evidence[] = [],
  blocker?: Bi,
): void {
  const step = steps.find((item) => item.id === id)
  if (!step) return
  step.status = status
  step.summary = summary.zh
  step.summaryEn = summary.en
  step.evidence = evidence
  if (blocker) {
    step.blocker = blocker.zh
    step.blockerEn = blocker.en
  }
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
  const cityName = (options.city ?? '').trim() || '长沙'
  const steps = routeTask(taskType)
  const notes: string[] = []
  const notesEn: string[] = []
  let calls = 0
  let budgetExceeded = false

  function note(zh: string, en: string): void {
    notes.push(zh)
    notesEn.push(en)
  }

  async function call<T>(tool: string, args: Record<string, unknown>): Promise<AmapToolResult<T>> {
    if (calls >= budget) {
      budgetExceeded = true
      throw new BudgetExceededError(budget)
    }
    calls += 1
    /* 进度按真实请求数走：不按步骤猜，免得「第 3 步」与实际第几次调用对不上。 */
    options.onProgress?.({ calls, budget })
    return callAmapTool<T>(tool, args)
  }

  function evidenceOf<T>(
    stepId: StepId,
    tool: string,
    label: Bi,
    result: AmapToolResult<T>,
    geometry?: Evidence['geometry'],
    proxy = false,
    asOf?: string | null,
    pois?: EvidencePoi[],
  ): Evidence {
    return {
      id: `${base.id}-${stepId}-${calls}`,
      stepId,
      source: translate('zh', 'domain.collect.sourceAmap'),
      sourceEn: translate('en', 'domain.collect.sourceAmap'),
      tool,
      label: label.zh,
      labelEn: label.en,
      asOf: asOf || result.fetchedAt || now.toISOString(),
      dataMode: result.dataMode,
      proxy,
      geometry,
      pois,
      payloadHash: hashPayload(result.raw),
    }
  }

  function reasonOf(err: unknown, fallback: Bi): Bi {
    if (err instanceof BudgetExceededError) {
      return { zh: err.message, en: err.messageEn }
    }
    if (err instanceof Error && err.message) {
      return { zh: err.message, en: err.message }
    }
    return fallback
  }

  /* ── 锚点：地理编码 + 800 m 内地铁/公交枢纽 ── */
  let hub: Hub | null = null
  /* 锚点命中的行政区（如「芙蓉区」），供商圈步骤查询真实边界；失败保持 null。 */
  let anchorDistrict: string | null = null
  try {
    const location = `${base.lngLat[0]},${base.lngLat[1]}`
    const geo = await call('maps_geo', { address: `${base.address || base.name}`, city: cityName })
    const point = geoPoint(geo.data)
    if (!point) {
      setStep(steps, 'anchor', 'unknown', bi('domain.collect.anchorNoGeo'))
      note(
        translate('zh', 'domain.collect.anchorNote', { name: base.name }),
        translate('en', 'domain.collect.anchorNote', { name: base.nameEn || base.name }),
      )
    } else {
      const offset = haversine(base.lngLat, point.location)
      const district = point.district || translate('zh', 'domain.collect.districtFallback')
      const districtEn = point.district || translate('en', 'domain.collect.districtFallback')
      anchorDistrict = point.district
      const anchorEvidence = [
        evidenceOf(
          'anchor',
          'maps_geo',
          {
            zh: translate('zh', 'domain.collect.anchorEvidence', { district }),
            en: translate('en', 'domain.collect.anchorEvidence', { district: districtEn }),
          },
          geo,
          { type: 'Point', coordinates: point.location },
        ),
      ]
      const metro = await call('maps_around_search', { keywords: '地铁站', location, radius: String(ACCESS.hubRadius) })
      const poi = firstPoi(metro.data)
      if (poi) {
        const hubGeo = await call('maps_geo', { address: `${poi.name} ${cityName}`, city: cityName })
        const hubPoint = geoPoint(hubGeo.data)
        if (hubPoint) hub = { name: poi.name, nameEn: poi.nameEn, location: hubPoint.location }
        anchorEvidence.push(
          evidenceOf(
            'anchor',
            'maps_around_search',
            {
              zh: translate('zh', 'domain.collect.hubEvidence', { name: poi.name }),
              en: translate('en', 'domain.collect.hubEvidence', { name: poi.nameEn }),
            },
            metro,
            undefined,
            false,
            undefined,
            poiSummaries(metro.data),
          ),
        )
      }
      const hubZh = hub
        ? translate('zh', 'domain.collect.hubFound', { name: hub.name })
        : translate('zh', 'domain.collect.anchorHubMissing')
      const hubEn = hub
        ? translate('en', 'domain.collect.hubFound', { name: hub.nameEn })
        : translate('en', 'domain.collect.anchorHubMissing')
      setStep(
        steps,
        'anchor',
        offset <= 200 ? 'pass' : 'warn',
        offset <= 200
          ? bi('domain.collect.anchorPass', { offset: Math.round(offset), hub: hubZh })
          : bi('domain.collect.anchorWarn', { offset: Math.round(offset) }),
        anchorEvidence,
      )
      if (offset <= 200) {
        const step = steps.find((item) => item.id === 'anchor')
        if (step) step.summaryEn = translate('en', 'domain.collect.anchorPass', { offset: Math.round(offset), hub: hubEn })
      }
    }
  } catch (err) {
    const reason = reasonOf(err, bi('domain.collect.anchorNoGeo'))
    setStep(steps, 'anchor', 'unknown', {
      zh: translate('zh', 'domain.collect.anchorFail', { reason: reason.zh }),
      en: translate('en', 'domain.collect.anchorFail', { reason: reason.en }),
    })
    note(
      translate('zh', 'domain.collect.anchorFailNote', { name: base.name, reason: reason.zh }),
      translate('en', 'domain.collect.anchorFailNote', { name: base.nameEn || base.name, reason: reason.en }),
    )
  }

  /* ── 商场店：父级商场 + 楼层/入口（客户声明） ── */
  const location = `${base.lngLat[0]},${base.lngLat[1]}`
  if (steps.some((step) => step.id === 'mall_parent')) {
    const mallName = (base.mallName ?? '').trim()
    try {
      let name = mallName
      let nameEn = mallName
      let mallLocation: [number, number] | null = null
      let tool = 'maps_geo'
      let raw: AmapToolResult<unknown> | null = null
      let proxy = false

      if (mallName) {
        /* MCP 的 around_search 归一化结果不带坐标，父级商场用地理编码拿精确点位。 */
        const geo = await call('maps_geo', { address: `${mallName} ${cityName}`, city: cityName })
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
          nameEn = poi.nameEn
          raw = malls
          if (poi.location) {
            mallLocation = poi.location
          } else {
            const geo = await call('maps_geo', { address: `${poi.name} ${cityName}`, city: cityName })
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
        setStep(steps, 'mall_parent', 'unknown', bi('domain.collect.mallNoCoord'))
      } else {
        const distance = Math.round(haversine(base.lngLat, mallLocation))
        const status: StepResult['status'] = proxy ? 'warn' : classifyMallDistance(distance)
        const summaryZh = proxy
          ? translate('zh', 'domain.collect.mallProxy', { name, distance })
          : distance <= MALL_DISTANCE.pass
            ? translate('zh', 'domain.collect.mallPass', { name, distance })
            : distance <= MALL_DISTANCE.warn
              ? translate('zh', 'domain.collect.mallWarn', { name, distance })
              : translate('zh', 'domain.collect.mallFail', { name, distance })
        const summaryEn = proxy
          ? translate('en', 'domain.collect.mallProxy', { name: nameEn, distance })
          : distance <= MALL_DISTANCE.pass
            ? translate('en', 'domain.collect.mallPass', { name: nameEn, distance })
            : distance <= MALL_DISTANCE.warn
              ? translate('en', 'domain.collect.mallWarn', { name: nameEn, distance })
              : translate('en', 'domain.collect.mallFail', { name: nameEn, distance })
        setStep(
          steps,
          'mall_parent',
          status,
          { zh: summaryZh, en: summaryEn },
          [
            evidenceOf(
              'mall_parent',
              tool,
              {
                zh: translate('zh', 'domain.collect.mallEvidence', { name, distance }),
                en: translate('en', 'domain.collect.mallEvidence', { name: nameEn, distance }),
              },
              raw as AmapToolResult<unknown>,
              { type: 'Point', coordinates: mallLocation },
              proxy,
            ),
          ],
        )
      }
    } catch (err) {
      const reason = reasonOf(err, bi('domain.collect.failSearch'))
      setStep(steps, 'mall_parent', 'unknown', {
        zh: translate('zh', 'domain.collect.mallFailSummary', { reason: reason.zh }),
        en: translate('en', 'domain.collect.mallFailSummary', { reason: reason.en }),
      })
      note(
        translate('zh', 'domain.collect.mallFailNote', { name: base.name, reason: reason.zh }),
        translate('en', 'domain.collect.mallFailNote', { name: base.nameEn || base.name, reason: reason.en }),
      )
    }
  }

  if (steps.some((step) => step.id === 'floor_entrance')) {
    const floor = (base.floor ?? '').trim()
    const entrance = (base.entrance ?? '').trim()
    if (floor && entrance) {
      setStep(steps, 'floor_entrance', 'pass', bi('domain.collect.floorPass', { floor, entrance }))
    } else if (!floor && !entrance) {
      setStep(steps, 'floor_entrance', 'unknown', bi('domain.collect.floorMissing'))
    } else {
      const valueZh = floor
        ? translate('zh', 'domain.collect.floorValue', { floor })
        : translate('zh', 'domain.collect.entranceValue', { entrance })
      const valueEn = floor
        ? translate('en', 'domain.collect.floorValue', { floor })
        : translate('en', 'domain.collect.entranceValue', { entrance })
      setStep(steps, 'floor_entrance', 'unknown', {
        zh: translate('zh', 'domain.collect.floorPair', { value: valueZh }),
        en: translate('en', 'domain.collect.floorPair', { value: valueEn }),
      })
    }
  }

  /* ── 街边店商圈：行政区真实边界（优先）+ 1,000 m 内商场密度（代理） ── */
  if (steps.some((step) => step.id === 'trade_area')) {
    /* 方案 B：锚点命中的行政区查真实边界，成功则地图画 Polygon；失败/无返回降级代理圆，不阻塞判定。 */
    let boundaryEvidence: Evidence | null = null
    if (anchorDistrict) {
      try {
        const districtResult = await call('maps_district_search', { keywords: anchorDistrict })
        const boundary = districtBoundary(districtResult.data)
        if (boundary) {
          boundaryEvidence = evidenceOf(
            'trade_area',
            'maps_district_search',
            {
              zh: translate('zh', 'domain.collect.districtEvidence', { district: boundary.name }),
              en: translate('en', 'domain.collect.districtEvidence', { district: boundary.name }),
            },
            districtResult,
            { type: 'Polygon', coordinates: [boundary.ring] },
          )
        } else {
          note(
            translate('zh', 'domain.collect.districtEmpty', { name: base.name, district: anchorDistrict }),
            translate('en', 'domain.collect.districtEmpty', { name: base.nameEn || base.name, district: anchorDistrict }),
          )
        }
      } catch (err) {
        const reason = reasonOf(err, bi('domain.collect.failSearch'))
        note(
          translate('zh', 'domain.collect.districtNote', { name: base.name, reason: reason.zh }),
          translate('en', 'domain.collect.districtNote', { name: base.nameEn || base.name, reason: reason.en }),
        )
      }
    }
    try {
      /* 逆地理 AOI：给「商圈」一个真实面名（如「××广场」），比行政区边界更贴近门店所在街区。 */
      let aoiEvidence: Evidence | null = null
      try {
        const regeo = await call<unknown>('maps_regeocode', { location, radius: 300 })
        const aoi = aoiOf(regeo.data)
        if (aoi) {
          aoiEvidence = evidenceOf(
            'trade_area',
            'maps_regeocode',
            {
              zh: translate('zh', 'domain.collect.regeoEvidence', { name: aoi.name, type: aoi.type }),
              en: translate('en', 'domain.collect.regeoEvidence', { name: aoi.name, type: aoi.type }),
            },
            regeo,
            { type: 'Point', coordinates: [base.lngLat[0], base.lngLat[1]] },
          )
        } else {
          note(
            translate('zh', 'domain.collect.regeoEmpty', { name: base.name }),
            translate('en', 'domain.collect.regeoEmpty', { name: base.nameEn || base.name }),
          )
        }
      } catch (err) {
        const reason = reasonOf(err, bi('domain.collect.failSearch'))
        note(
          translate('zh', 'domain.collect.regeoNote', { name: base.name, reason: reason.zh }),
          translate('en', 'domain.collect.regeoNote', { name: base.nameEn || base.name, reason: reason.en }),
        )
      }

      const malls = await call('maps_around_search', { keywords: '商场', location, radius: String(TRADE_AREA.radius) })
      const count = poiCount(malls.data)
      if (count === null) {
        setStep(
          steps,
          'trade_area',
          'unknown',
          bi('domain.collect.tradeNoReturn'),
          [...(boundaryEvidence ? [boundaryEvidence] : []), ...(aoiEvidence ? [aoiEvidence] : [])],
        )
      } else {
        setStep(
          steps,
          'trade_area',
          count > 0 ? 'pass' : 'warn',
          count > 0 ? bi('domain.collect.tradeCount', { count }) : bi('domain.collect.tradeZero'),
          [
            ...(boundaryEvidence ? [boundaryEvidence] : []),
            ...(aoiEvidence ? [aoiEvidence] : []),
            evidenceOf(
              'trade_area',
              'maps_around_search',
              bi('domain.collect.tradeEvidence', { count }),
              malls,
              undefined,
              true,
              undefined,
              poiSummaries(malls.data),
            ),
          ],
        )
      }
    } catch (err) {
      const reason = reasonOf(err, bi('domain.collect.failSearch'))
      setStep(
        steps,
        'trade_area',
        'unknown',
        {
          zh: translate('zh', 'domain.collect.tradeFail', { reason: reason.zh }),
          en: translate('en', 'domain.collect.tradeFail', { reason: reason.en }),
        },
        boundaryEvidence ? [boundaryEvidence] : [],
      )
      note(
        translate('zh', 'domain.collect.tradeNote', { name: base.name, reason: reason.zh }),
        translate('en', 'domain.collect.tradeNote', { name: base.nameEn || base.name, reason: reason.en }),
      )
    }
  }

  /* ── 竞争：1,000 m 内同类门店密度（分页累加 + uid 去重，穷不尽时标下界） ── */
  try {
    /* 记录最近一页的取数时刻/模式：TypeScript 不跟踪闭包内的赋值，故用数组承接。 */
    const fetchedPages: AmapToolResult<unknown>[] = []
    const counter = await countCompetitors(
      {
        location,
        keywords: COMPETITION.keywords[category],
        types: COMPETITION.types[category],
        radius: COMPETITION.radius,
        pageSize: COMPETITION.pageSize,
        maxPages: COMPETITION.maxPages,
      },
      async (keyword, pageNum, pageSize, types) => {
        const page = await call<unknown>('maps_around_search', {
          keywords: keyword,
          location,
          radius: String(COMPETITION.radius),
          page_num: pageNum,
          page_size: pageSize,
          ...(types ? { types } : {}),
        })
        fetchedPages.push(page)
        return page.data
      },
    )
    const lastPage = fetchedPages[fetchedPages.length - 1] ?? null

    const facts = normalizePoiList(counter.pois, 'rest')
    const evidencePois = facts.map(toEvidencePoi)
    const count = counter.count
    const threshold = COMPETITION.thresholds[category]
    const pageLimitZh = translate('zh', 'domain.collect.competitionPageLimit', {
      pages: COMPETITION.maxPages,
      size: COMPETITION.pageSize,
    })
    const pageLimitEn = translate('en', 'domain.collect.competitionPageLimit', {
      pages: COMPETITION.maxPages,
      size: COMPETITION.pageSize,
    })
    /* 截断原因优先说上游事实（失败/未生效），没有具体原因时才说「取满页数上限」。 */
    const reasonZh = counter.reason ?? pageLimitZh
    const reasonEn = counter.reason ?? pageLimitEn
    const keywordZh = counter.keywords.join(translate('zh', 'domain.listSeparator'))
    const keywordEn = translate('en', `domain.category.${category}`)

    const status: StepResult['status'] =
      count === 0 ? 'warn' : count > threshold ? 'fail' : counter.truncated ? 'unknown' : 'pass'

    /* 分类码生效（且没回退）时补一句口径，让人复算对得上；回退时由 note 交代，不写在这里。 */
    const withTypeSuffix = (value: Bi): Bi =>
      counter.fallback || !COMPETITION.types[category]
        ? value
        : {
            zh: `${value.zh}${translate('zh', 'domain.collect.competitionTypeTag', { type: COMPETITION.types[category] })}`,
            en: `${value.en}${translate('en', 'domain.collect.competitionTypeTag', { type: COMPETITION.types[category] })}`,
          }

    const summary: Bi =
      count === 0
        ? bi('domain.collect.competitionZero', { radius: COMPETITION.radius.toLocaleString('en-US') })
        : counter.truncated
          ? status === 'unknown'
            ? {
                zh: translate('zh', 'domain.collect.competitionLowerBoundUnknown', { count, reason: reasonZh }),
                en: translate('en', 'domain.collect.competitionLowerBoundUnknown', { count, reason: reasonEn }),
              }
            : {
                zh: translate('zh', 'domain.collect.competitionLowerBound', { count, reason: reasonZh, threshold }),
                en: translate('en', 'domain.collect.competitionLowerBound', { count, reason: reasonEn, threshold }),
              }
          : {
              zh: translate('zh', 'domain.collect.competitionCount', {
                radius: COMPETITION.radius.toLocaleString('en-US'),
                count,
                threshold,
              }),
              en: translate('en', 'domain.collect.competitionCount', {
                radius: COMPETITION.radius.toLocaleString('en-US'),
                count,
                threshold,
              }),
            }

    const evidence: Evidence = {
      id: `${base.id}-competition-${calls}`,
      stepId: 'competition',
      source: translate('zh', 'domain.collect.sourceAmap'),
      sourceEn: translate('en', 'domain.collect.sourceAmap'),
      tool: 'maps_around_search',
      label: translate('zh', 'domain.collect.competitionEvidence', {
        keyword: keywordZh,
        count: counter.truncated ? `≥${count}` : `${count}`,
      }),
      labelEn: translate('en', 'domain.collect.competitionEvidence', {
        keyword: keywordEn,
        count: counter.truncated ? `≥${count}` : `${count}`,
      }),
      asOf: lastPage?.fetchedAt || now.toISOString(),
      dataMode: lastPage?.dataMode ?? 'realtime',
      proxy: false,
      pois: evidencePois,
      /* 多页时单页 raw 已不是全集：哈希改按聚合结果算，才能真正校验「这份计数」没被改过。 */
      payloadHash: hashPayload({
        count,
        truncated: counter.truncated,
        pages: counter.pages,
        keywords: counter.keywords,
        uids: facts.map((fact) => fact.uid),
      }),
    }

    setStep(steps, 'competition', status, withTypeSuffix(summary), [evidence])
    const competitionStep = steps.find((item) => item.id === 'competition')
    if (competitionStep) competitionStep.truncated = counter.truncated
    if (counter.fallback) {
      /* 分类码没返回时口径已换成纯关键词：这行必须留在说明里，否则用户按分类码复算会对不上。 */
      note(
        translate('zh', 'domain.collect.competitionTypeFallback', {
          name: base.name,
          type: COMPETITION.types[category],
        }),
        translate('en', 'domain.collect.competitionTypeFallback', {
          name: base.nameEn || base.name,
          type: COMPETITION.types[category],
        }),
      )
    }
    if (counter.truncated) {
      note(
        translate('zh', 'domain.collect.competitionTruncatedNote', {
          name: base.name,
          reason: reasonZh,
          count,
        }),
        translate('en', 'domain.collect.competitionTruncatedNote', {
          name: base.nameEn || base.name,
          reason: reasonEn,
          count,
        }),
      )
    }
  } catch (err) {
    const reason = reasonOf(err, bi('domain.collect.failSearch'))
    setStep(steps, 'competition', 'unknown', {
      zh: translate('zh', 'domain.collect.competitionFail', { reason: reason.zh }),
      en: translate('en', 'domain.collect.competitionFail', { reason: reason.en }),
    })
    note(
      translate('zh', 'domain.collect.competitionNote', { name: base.name, reason: reason.zh }),
      translate('en', 'domain.collect.competitionNote', { name: base.nameEn || base.name, reason: reason.en }),
    )
  }

  /* ── 可达：候选点到枢纽步行 ── */
  if (!hub) {
    setStep(steps, 'access', 'unknown', bi('domain.collect.accessNoHub'))
  } else {
    try {
      const walking = await call('maps_direction_walking', {
        origin: `${base.lngLat[0]},${base.lngLat[1]}`,
        destination: `${hub.location[0]},${hub.location[1]}`,
      })
      const metrics = routeMetrics(walking.data)
      if (!metrics) {
        setStep(steps, 'access', 'unknown', bi('domain.collect.accessNoRoute'))
      } else {
        const status: StepResult['status'] =
          metrics.distance <= 800 ? 'pass' : metrics.distance <= 1_200 ? 'warn' : 'fail'
        const minutes = Math.round(metrics.duration / 60)
        /* 直线距离只作附加证据：步行绕行系数能区分「真的远」和「绕得远」，但阈值仍只看步行路线。 */
        let straightEvidence: Evidence | null = null
        try {
          const straightResult = await call<unknown>('maps_distance', {
            origins: `${base.lngLat[0]},${base.lngLat[1]}`,
            destination: `${hub.location[0]},${hub.location[1]}`,
            type: '1',
          })
          const straight = parseStraightDistance(straightResult.data)
          if (straight) {
            const ratio = detourRatio(metrics.distance, straight.distanceM)
            straightEvidence = evidenceOf(
              'access',
              'maps_distance',
              {
                zh: translate('zh', 'domain.collect.distanceEvidence', {
                  distance: Math.round(straight.distanceM),
                  ratio: ratio ?? '—',
                }),
                en: translate('en', 'domain.collect.distanceEvidence', {
                  distance: Math.round(straight.distanceM),
                  ratio: ratio ?? '—',
                }),
              },
              straightResult,
              { type: 'LineString', coordinates: [base.lngLat, hub.location] },
              true,
            )
          } else {
            note(
              translate('zh', 'domain.collect.distanceNote', { name: base.name, reason: '无有效结果' }),
              translate('en', 'domain.collect.distanceNote', { name: base.nameEn || base.name, reason: 'no valid result' }),
            )
          }
        } catch (err) {
          const reason = reasonOf(err, bi('domain.collect.failRoute'))
          note(
            translate('zh', 'domain.collect.distanceNote', { name: base.name, reason: reason.zh }),
            translate('en', 'domain.collect.distanceNote', { name: base.nameEn || base.name, reason: reason.en }),
          )
        }
        setStep(
          steps,
          'access',
          status,
          {
            zh: translate('zh', 'domain.collect.accessSummary', {
              distance: metrics.distance,
              minutes,
              hub: hub.name,
            }),
            en: translate('en', 'domain.collect.accessSummary', {
              distance: metrics.distance,
              minutes,
              hub: hub.nameEn,
            }),
          },
          [
            evidenceOf(
              'access',
              'maps_direction_walking',
              bi('domain.collect.accessEvidence', { distance: metrics.distance }),
              walking,
              {
                type: 'LineString',
                coordinates: [base.lngLat, hub.location],
              },
            ),
            ...(straightEvidence ? [straightEvidence] : []),
          ],
        )
      }
    } catch (err) {
      const reason = reasonOf(err, bi('domain.collect.failRoute'))
      setStep(steps, 'access', 'unknown', {
        zh: translate('zh', 'domain.collect.accessFail', { reason: reason.zh }),
        en: translate('en', 'domain.collect.accessFail', { reason: reason.en }),
      })
      note(
        translate('zh', 'domain.collect.accessNote', { name: base.name, reason: reason.zh }),
        translate('en', 'domain.collect.accessNote', { name: base.nameEn || base.name, reason: reason.en }),
      )
    }
  }

  /* ── 应急驾车：候选点 → 最近医院（附加证据，不改变可达状态；可达仍由步行决定） ── */
  try {
    const hospitals = await call('maps_around_search', {
      keywords: '医院',
      location,
      radius: String(EMERGENCY.hospitalRadius),
    })
    const hospital = firstPoi(hospitals.data)
    if (!hospital || !hospital.location) {
      note(
        translate('zh', 'domain.collect.emergencyNoHospital', { name: base.name }),
        translate('en', 'domain.collect.emergencyNoHospital', { name: base.nameEn || base.name }),
      )
    } else {
      const driving = await call('maps_direction_driving', {
        origin: location,
        destination: `${hospital.location[0]},${hospital.location[1]}`,
      })
      const metrics = routeMetrics(driving.data)
      const path = drivingPath(driving.data)
      if (!metrics) {
        note(
          translate('zh', 'domain.collect.emergencyNoRoute', { name: base.name, hospital: hospital.name }),
          translate('en', 'domain.collect.emergencyNoRoute', { name: base.nameEn || base.name, hospital: hospital.nameEn }),
        )
      } else {
        const minutes = Math.round(metrics.duration / 60)
        const emergency = evidenceOf(
          'access',
          'maps_direction_driving',
          {
            zh: translate('zh', 'domain.collect.emergencyEvidence', {
              distance: metrics.distance,
              minutes,
              hospital: hospital.name,
            }),
            en: translate('en', 'domain.collect.emergencyEvidence', {
              distance: metrics.distance,
              minutes,
              hospital: hospital.nameEn,
            }),
          },
          driving,
          path ? { type: 'LineString', coordinates: path } : undefined,
        )
        const accessStep = steps.find((item) => item.id === 'access')
        if (accessStep) accessStep.evidence.push(emergency)
      }
    }
  } catch (err) {
    const reason = reasonOf(err, bi('domain.collect.failRoute'))
    note(
      translate('zh', 'domain.collect.emergencyNote', { name: base.name, reason: reason.zh }),
      translate('en', 'domain.collect.emergencyNote', { name: base.nameEn || base.name, reason: reason.en }),
    )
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
    const heatLabel: Bi = {
      zh: translate('zh', 'domain.collect.climateHeatLabel', { value: heat.value ?? '—', unit: heat.unit ?? '' }).trim(),
      en: translate('en', 'domain.collect.climateHeatLabel', { value: heat.value ?? '—', unit: heat.unit ?? '' }).trim(),
    }
    const heatEvidence: Evidence = {
      id: `${base.id}-climate-${calls}`,
      stepId: 'climate',
      source: translate('zh', 'domain.collect.sourceClimate'),
      sourceEn: translate('en', 'domain.collect.sourceClimate'),
      tool: 'climate/heat',
      label: heatLabel.zh,
      labelEn: heatLabel.en,
      asOf: heat.asOf || now.toISOString(),
      dataMode: heat.dataMode,
      proxy: false,
      payloadHash: hashPayload(heat.raw),
    }

    /* 方案 B：高德天气实况作交叉验证附加证据，不改变高温评级状态；失败只记缺口。 */
    let weatherEvidence: Evidence | null = null
    try {
      const weather = await call('maps_weather', { city: cityName })
      const live = weatherLive(weather.data)
      if (live) {
        weatherEvidence = evidenceOf(
          'climate',
          'maps_weather',
          {
            zh: translate('zh', 'domain.collect.weatherEvidence', {
              weather: live.weather,
              temperature: live.temperature,
            }),
            en: translate('en', 'domain.collect.weatherEvidence', {
              weather: live.weather,
              temperature: live.temperature,
            }),
          },
          weather,
        )
      } else {
        note(
          translate('zh', 'domain.collect.weatherEmpty', { name: base.name }),
          translate('en', 'domain.collect.weatherEmpty', { name: base.nameEn || base.name }),
        )
      }
    } catch (err) {
      const reason = reasonOf(err, bi('domain.collect.failSearch'))
      note(
        translate('zh', 'domain.collect.weatherNote', { name: base.name, reason: reason.zh }),
        translate('en', 'domain.collect.weatherNote', { name: base.nameEn || base.name, reason: reason.en }),
      )
    }

    let floodEvidence: Evidence | null = null
    let floodText: Bi = { zh: '', en: '' }
    if (status !== 'unknown' && calls >= budget) {
      note(
        translate('zh', 'domain.collect.climateBudget', { name: base.name }),
        translate('en', 'domain.collect.climateBudget', { name: base.nameEn || base.name }),
      )
    } else if (status !== 'unknown') {
      calls += 1
      try {
        const flood = await fetchFlood(base.lngLat[1], base.lngLat[0])
        const unitText = flood.unit ? ` ${flood.unit}` : ''
        const dateTextZh = flood.date ? translate('zh', 'domain.collect.climateFloodDate', { date: flood.date }) : ''
        const dateTextEn = flood.date ? translate('en', 'domain.collect.climateFloodDate', { date: flood.date }) : ''
        const gradeZh = flood.assessmentStatus === 'rated'
          ? flood.riskLevel || translate('zh', 'domain.collect.climateFloodRated')
          : translate('zh', 'domain.collect.climateFloodUnrated')
        const gradeEn = flood.assessmentStatus === 'rated'
          ? flood.riskLevel || translate('en', 'domain.collect.climateFloodRated')
          : translate('en', 'domain.collect.climateFloodUnrated')
        const label: Bi = {
          zh: translate('zh', 'domain.collect.climateFloodLabel', {
            value: flood.value,
            unit: unitText,
            date: dateTextZh,
            grade: gradeZh,
          }),
          en: translate('en', 'domain.collect.climateFloodLabel', {
            value: flood.value,
            unit: unitText,
            date: dateTextEn,
            grade: gradeEn,
          }),
        }
        floodEvidence = {
          id: `${base.id}-climate-flood-${calls}`,
          stepId: 'climate',
          source: translate('zh', 'domain.collect.sourceFlood'),
          sourceEn: translate('en', 'domain.collect.sourceFlood'),
          tool: 'climate/flood',
          label: label.zh,
          labelEn: label.en,
          asOf: flood.asOf || now.toISOString(),
          dataMode: flood.dataMode,
          proxy: false,
          payloadHash: hashPayload(flood.raw),
        }
        floodText = { zh: translate('zh', 'domain.semicolon') + label.zh, en: translate('en', 'domain.semicolon') + label.en }
      } catch (err) {
        const reason = reasonOf(err, bi('domain.collect.failFlood'))
        note(
          translate('zh', 'domain.collect.climateFloodNote', { name: base.name, reason: reason.zh }),
          translate('en', 'domain.collect.climateFloodNote', { name: base.nameEn || base.name, reason: reason.en }),
        )
      }
    }

    setStep(
      steps,
      'climate',
      status,
      status === 'unknown'
        ? bi('domain.collect.climateInsufficient')
        : {
            zh: translate('zh', 'domain.collect.climateSummary', {
              risk: heat.riskLevel || translate('zh', 'domain.collect.climateRiskNone'),
              value: heat.value ?? '—',
              flood: floodText.zh,
            }),
            en: translate('en', 'domain.collect.climateSummary', {
              risk: heat.riskLevel || translate('en', 'domain.collect.climateRiskNone'),
              value: heat.value ?? '—',
              flood: floodText.en,
            }),
          },
      status === 'unknown'
        ? []
        : [heatEvidence, ...(weatherEvidence ? [weatherEvidence] : []), ...(floodEvidence ? [floodEvidence] : [])],
    )
  } catch (err) {
    const reason = err instanceof ClimateError ? { zh: err.message, en: err.message } : bi('domain.collect.climateReason')
    setStep(steps, 'climate', 'unknown', {
      zh: translate('zh', 'domain.collect.climateFail', { reason: reason.zh }),
      en: translate('en', 'domain.collect.climateFail', { reason: reason.en }),
    })
    note(
      translate('zh', 'domain.collect.climateNote', { name: base.name, reason: reason.zh }),
      translate('en', 'domain.collect.climateNote', { name: base.nameEn || base.name, reason: reason.en }),
    )
  }

  /* ── 成本：三字段校验 ── */
  const costInput = { rent: base.rent, area: base.area, leaseYears: base.leaseYears }
  const cost = validateCost(costInput)
  const costEn = validateCost(costInput, 'en')
  if (!cost.ok) {
    setStep(steps, 'cost', 'fail', {
      zh: translate('zh', 'domain.collect.costInvalid', {
        errors: cost.errors.map((item) => item.message).join(translate('zh', 'domain.semicolon')),
      }),
      en: translate('en', 'domain.collect.costInvalid', {
        errors: costEn.errors.map((item) => item.message).join(translate('en', 'domain.semicolon')),
      }),
    })
  } else if (cost.missing.length > 0) {
    const missingZh = cost.missing.map((field) => translate('zh', `domain.cost.${field}`)).join(translate('zh', 'domain.listSeparator'))
    const missingEn = cost.missing.map((field) => translate('en', `domain.cost.${field}`)).join(translate('en', 'domain.listSeparator'))
    setStep(steps, 'cost', 'unknown', {
      zh: translate('zh', 'domain.collect.costMissing', { fields: missingZh }),
      en: translate('en', 'domain.collect.costMissing', { fields: missingEn }),
    })
  } else {
    setStep(steps, 'cost', 'pass', bi('domain.collect.costSummary', {
      rent: cost.values.rent ?? '',
      area: cost.values.area ?? '',
      years: cost.values.leaseYears ?? '',
    }))
  }

  const candidate: CandidateSite = { ...base, steps, ...cost.values }
  const evaluation = evaluateSite(candidate, now)
  setStep(
    steps,
    'conclusion',
    evaluation.verdict === 'go' ? 'pass' : evaluation.verdict === 'supplement' ? 'warn' : 'fail',
    { zh: evaluation.headline, en: evaluation.headlineEn || evaluation.headline },
  )

  if (budgetExceeded) {
    note(
      translate('zh', 'domain.collect.budgetNote', { name: base.name, budget }),
      translate('en', 'domain.collect.budgetNote', { name: base.nameEn || base.name, budget }),
    )
  }

  return { steps, calls, notes, notesEn, budgetExceeded }
}

/** 把 AmapError / ClimateError 转成 UI 可读的缺口，不伪造数值。 */
export function describeFailure(error: unknown, locale: LocaleLike = 'zh'): string {
  if (error instanceof AmapError) {
    return translate(locale, 'domain.collect.failHigh', { tool: error.tool, reason: error.reason })
  }
  if (error instanceof ClimateError) {
    return translate(locale, 'domain.collect.failClimate', { message: error.message })
  }
  if (error instanceof BudgetExceededError) {
    return locale === 'en' ? error.messageEn : error.message
  }
  if (error instanceof Error) return error.message
  return translate(locale, 'domain.collect.failUnknown')
}

export type { DataMode }
