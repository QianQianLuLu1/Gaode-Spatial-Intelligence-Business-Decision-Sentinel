import type { DataMode } from '@/domain/site/types'
import { markRestFailure, markRestSuccess, type CapabilityReason } from '@/map/capabilities'
import { isRecord, requestJson } from './http'
import { loadAmapKeys } from './keys'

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

/**
 * 无后端架构：浏览器直调高德 Web 服务 REST API（restapi.amap.com）。
 * 原服务端 MCP 代理（/api/amap/*）不再依赖；工具名保留 MCP 口径，
 * 内部映射到等价 REST 端点，并把 REST 响应归一化为原有 data 形状，
 * 上层 collect.ts / 测试对 data 形状的依赖零改动。
 */
const REST_HOST = 'https://restapi.amap.com/v3'

/** MCP 工具名 → REST 端点与参数映射；未登记的工具名拒绝，不透传。 */
const REST_TOOLS: Record<string, (args: Record<string, unknown>, key: string) => string> = {
  maps_geo: (args, key) => {
    const query = new URLSearchParams({ key })
    if (typeof args.address === 'string' && args.address) query.set('address', args.address)
    if (typeof args.city === 'string' && args.city) query.set('city', args.city)
    return `${REST_HOST}/geocode/geo?${query.toString()}`
  },
  maps_around_search: (args, key) => {
    const query = new URLSearchParams({ key })
    if (typeof args.keywords === 'string' && args.keywords) query.set('keywords', args.keywords)
    if (typeof args.location === 'string' && args.location) query.set('location', args.location)
    if (typeof args.radius === 'string' && args.radius) query.set('radius', args.radius)
    if (typeof args.types === 'string' && args.types) query.set('types', args.types)
    /* 竞争计数按页累加：只有调用方显式给了分页参数才透传，其它调用维持单页语义。 */
    if (typeof args.page_num === 'number' || typeof args.page_num === 'string') {
      query.set('page_num', String(args.page_num))
    }
    if (typeof args.page_size === 'number' || typeof args.page_size === 'string') {
      query.set('page_size', String(args.page_size))
    }
    return `${REST_HOST}/place/around?${query.toString()}`
  },
  maps_direction_walking: (args, key) => {
    const query = new URLSearchParams({ key })
    if (typeof args.origin === 'string' && args.origin) query.set('origin', args.origin)
    if (typeof args.destination === 'string' && args.destination) query.set('destination', args.destination)
    return `${REST_HOST}/direction/walking?${query.toString()}`
  },
  maps_direction_driving: (args, key) => {
    const query = new URLSearchParams({ key })
    if (typeof args.origin === 'string' && args.origin) query.set('origin', args.origin)
    if (typeof args.destination === 'string' && args.destination) query.set('destination', args.destination)
    /* 应急驾车只取第一方案（策略 0，最快），与步行证据同口径：距离 + 耗时 + polyline。 */
    query.set('strategy', '0')
    return `${REST_HOST}/direction/driving?${query.toString()}`
  },
  maps_weather: (args, key) => {
    const query = new URLSearchParams({ key })
    if (typeof args.city === 'string' && args.city) query.set('city', args.city)
    /* 实况（base）即可满足气候步骤的交叉验证；预报（all）留 P1。 */
    query.set('extensions', 'base')
    return `${REST_HOST}/weather/weatherInfo?${query.toString()}`
  },
  maps_district_search: (args, key) => {
    const query = new URLSearchParams({ key })
    if (typeof args.keywords === 'string' && args.keywords) query.set('keywords', args.keywords)
    /* 只取本级边界（subdistrict=0）并要求返回 polyline（extensions=all）。 */
    query.set('subdistrict', '0')
    query.set('extensions', 'all')
    return `${REST_HOST}/config/district?${query.toString()}`
  },
  /* ── P1 扩面（2026-12-09）：输入提示 / 关键字 / 详情 / 距离矩阵 / 逆地理 / 多边形 ──
     参数口径对照官方 Web 服务文档；只透传已声明的键，不把内部字段漏进 query。 */
  maps_input_tips: (args, key) => {
    const query = new URLSearchParams({ key })
    if (typeof args.keywords === 'string' && args.keywords) query.set('keywords', args.keywords)
    if (typeof args.city === 'string' && args.city) query.set('city', args.city)
    /* 同城限制是默认：跨城提示会把「长沙五一广场」提示成别的城市同名地点。 */
    query.set('citylimit', args.citylimit === false ? 'false' : 'true')
    if (typeof args.datatype === 'string' && args.datatype) query.set('datatype', args.datatype)
    return `${REST_HOST}/assistant/inputtips?${query.toString()}`
  },
  maps_text_search: (args, key) => {
    const query = new URLSearchParams({ key })
    if (typeof args.keywords === 'string' && args.keywords) query.set('keywords', args.keywords)
    if (typeof args.types === 'string' && args.types) query.set('types', args.types)
    if (typeof args.city === 'string' && args.city) query.set('city', args.city)
    query.set('citylimit', args.citylimit === false ? 'false' : 'true')
    query.set('extensions', 'all')
    if (typeof args.page_num === 'number' || typeof args.page_num === 'string') {
      query.set('page_num', String(args.page_num))
    }
    if (typeof args.page_size === 'number' || typeof args.page_size === 'string') {
      query.set('page_size', String(args.page_size))
    }
    return `${REST_HOST}/place/text?${query.toString()}`
  },
  maps_place_detail: (args, key) => {
    const query = new URLSearchParams({ key })
    if (typeof args.id === 'string' && args.id) query.set('id', args.id)
    query.set('extensions', 'all')
    return `${REST_HOST}/place/detail?${query.toString()}`
  },
  maps_distance: (args, key) => {
    const query = new URLSearchParams({ key })
    if (typeof args.origins === 'string' && args.origins) query.set('origins', args.origins)
    if (typeof args.destination === 'string' && args.destination) query.set('destination', args.destination)
    /* type=1 直线（球面距离），type=3 驾车；只接受这两个值，避免拼错被上游静默按默认算。 */
    const type = String(args.type ?? '1')
    query.set('type', type === '3' ? '3' : '1')
    return `${REST_HOST}/distance?${query.toString()}`
  },
  maps_regeocode: (args, key) => {
    const query = new URLSearchParams({ key })
    if (typeof args.location === 'string' && args.location) query.set('location', args.location)
    query.set('extensions', 'all')
    if (typeof args.radius === 'number' || typeof args.radius === 'string') {
      query.set('radius', String(args.radius))
    }
    return `${REST_HOST}/geocode/regeo?${query.toString()}`
  },
  maps_polygon_search: (args, key) => {
    const query = new URLSearchParams({ key })
    if (typeof args.polygon === 'string' && args.polygon) query.set('polygon', args.polygon)
    if (typeof args.keywords === 'string' && args.keywords) query.set('keywords', args.keywords)
    if (typeof args.types === 'string' && args.types) query.set('types', args.types)
    query.set('extensions', 'all')
    if (typeof args.page_num === 'number' || typeof args.page_num === 'string') {
      query.set('page_num', String(args.page_num))
    }
    if (typeof args.page_size === 'number' || typeof args.page_size === 'string') {
      query.set('page_size', String(args.page_size))
    }
    return `${REST_HOST}/place/polygon?${query.toString()}`
  },
}

/**
 * REST 响应 → 原代理归一化形状：
 * - geocode/geo 的 geocodes → results（collect.ts 的 geoPoint 解析 data.results[0].location/district）
 * - place/around 的 pois 原样（firstPoi/poiCount 解析 data.pois；REST 的 pois 自带 location，比 MCP 归一化多坐标，兼容）
 * - direction/walking|driving 的 route 原样（routeMetrics 解析 data.route.paths[0].distance/duration）
 * - weather/weatherInfo 的 lives 原样（collect.ts 解析 data.lives[0].weather/temperature）
 * - config/district 的 districts 原样（collect.ts 解析 data.districts[0].polyline/center/adcode）
 */
function normalizeRest(tool: string, body: Record<string, unknown>): unknown {
  if (tool === 'maps_geo') {
    const geocodes = Array.isArray(body.geocodes) ? body.geocodes : []
    return {
      results: geocodes
        .filter(isRecord)
        .map((item) => ({
          name: typeof item.formatted_address === 'string' ? item.formatted_address : '',
          location: typeof item.location === 'string' ? item.location : '',
          district: typeof item.district === 'string' ? item.district : '',
        })),
    }
  }
  if (tool === 'maps_around_search') {
    return { pois: Array.isArray(body.pois) ? body.pois.filter(isRecord) : [] }
  }
  if (tool === 'maps_direction_walking' || tool === 'maps_direction_driving') {
    return isRecord(body.route) ? { route: body.route } : { route: null }
  }
  if (tool === 'maps_weather') {
    return { lives: Array.isArray(body.lives) ? body.lives.filter(isRecord) : [] }
  }
  if (tool === 'maps_district_search') {
    return { districts: Array.isArray(body.districts) ? body.districts.filter(isRecord) : [] }
  }
  if (tool === 'maps_input_tips') {
    return { tips: Array.isArray(body.tips) ? body.tips.filter(isRecord) : [] }
  }
  if (tool === 'maps_text_search' || tool === 'maps_place_detail' || tool === 'maps_polygon_search') {
    return { pois: Array.isArray(body.pois) ? body.pois.filter(isRecord) : [] }
  }
  if (tool === 'maps_distance') {
    return { durations: Array.isArray(body.results) ? body.results.filter(isRecord) : [] }
  }
  if (tool === 'maps_regeocode') {
    return { regeocode: isRecord(body.regeocode) ? body.regeocode : null }
  }
  return body
}

/**
 * REST 上游明确拒绝时的原因码分类。
 *
 * 口径与 `map/capabilities.ts` 的 `markJsapiFailed` 一致：平台不匹配必须独立成码，
 * 因为它的修复动作是「换 Key / 改平台」，与「重试」和「重配安全密钥」都不同。
 * 认不出的 info 一律回落 UPSTREAM_UNREACHABLE——不凭空给用户一个可能错的归因。
 */
function restFailureReason(info: string): CapabilityReason {
  if (/INVALID_USER_KEY|USERKEY_PLAT/i.test(info)) return 'KEY_PLATFORM_MISMATCH'
  if (/INVALID_USER_SCODE|USERKEY_PLAT_NOMATCH/i.test(info)) return 'SECURITY_FAILED'
  return 'UPSTREAM_UNREACHABLE'
}

export async function callAmapTool<T = unknown>(tool: string, args: Record<string, unknown>): Promise<AmapToolResult<T>> {  const build = REST_TOOLS[tool]
  if (!build) throw new AmapError(tool, '未登记的 REST 工具名')
  const keys = loadAmapKeys()
  if (!keys.webServiceKey) {
    markRestFailure('NO_SERVICE_KEY')
    throw new AmapError(tool, '未配置高德 Web 服务 Key（设置页可填）')
  }
  let body: unknown
  try {
    const response = await requestJson(build(args, keys.webServiceKey))
    body = response.body
  } catch (err) {
    /* 网络层失败（断网/CORS/超时）不冒充上游拒绝，槽位只说明“不可达”。 */
    markRestFailure('UPSTREAM_UNREACHABLE')
    throw err
  }
  if (!isRecord(body)) {
    markRestFailure('UPSTREAM_UNREACHABLE')
    throw new AmapError(tool, '响应不是对象')
  }
  /* REST 以 status:"1" 表示成功；"0" 时 info/infocode 是唯一线索，不伪造数据。 */
  if (String(body.status) !== '1') {
    const info = typeof body.info === 'string' ? body.info : '上游拒绝'
    const infocode = typeof body.infocode === 'string' ? body.infocode : '?'
    /* 上游**明确拒绝**与网络不可达是两回事：前者有 info 可归类，用户有动作可做
       （换 Key / 改平台）；后者只能重试。一律归 UPSTREAM_UNREACHABLE 会让
       「Key 填错平台」显示成「高德挂了」，用户只能干等。 */
    markRestFailure(restFailureReason(info))
    throw new AmapError(tool, `${info}（infocode ${infocode}）`)
  }
  markRestSuccess()
  return {
    tool,
    dataMode: 'realtime',
    data: normalizeRest(tool, body) as T,
    fetchedAt: new Date().toISOString(),
    raw: body,
  }
}

export interface AmapStatus {
  ok: boolean
  configured: boolean
  mode: string
  tools: number
}

/** 无后端下的本地状态：configured 只看 Web 服务 Key 是否已填，不再探测服务端。 */
export async function fetchAmapStatus(): Promise<AmapStatus> {
  const keys = loadAmapKeys()
  const configured = keys.webServiceKey.length > 0
  return {
    ok: configured,
    configured,
    mode: configured ? 'static-rest' : 'unconfigured',
    tools: Object.keys(REST_TOOLS).length,
  }
}

export { asMode }
