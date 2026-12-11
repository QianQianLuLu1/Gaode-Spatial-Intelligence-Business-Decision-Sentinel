import { currentLocale } from '@/i18n'
import { translate } from '@/i18n/translate'
import { getSlot, markJsapiFailed, setCapability } from '@/map/capabilities'
import { readMapConfig } from '@/map/config'
import { MapDisabledError, loadAmap } from '@/map/loader'
import { normalizePoiList, type PoiFact } from '@/services/poi-facts'
import { timeSearch } from '@/telemetry'

/**
 * PlaceSearch 交互检索封装（L1）。
 *
 * 官方口径（见 work/AMAP-CAPABILITY-MATRIX.md 第四节）：
 * - `city` + `citylimit:true` 把检索限制在本轮唯一城市（长沙），避免跨城串数据；
 * - 速览口径 `pageSize:20`、证据级口径 `pageSize:50`，硬钳制 1–100；
 * - `panel:false` 一律用回调取结果，面板渲染交给我们自己的列表（省一次 DOM 面板与样式冲突）；
 * - `map` 只在底图 `realtime` 且容器已挂载时传入，否则 Marker 会挂到不存在的图上；
 * - `autoFitView` 只在“定位到候选”时开，避免每次翻页抢镜头。
 */
export const POI_PREVIEW_SIZE = 20
export const POI_EVIDENCE_SIZE = 50
export const POI_PAGE_LIMIT = 100
export const POI_KEYWORD_LIMIT = 40
export const POI_DEFAULT_CITY = '长沙'

export type PoiSearchFailure = 'INVALID_ARG' | 'NOT_CONFIGURED' | 'NOT_READY' | 'UPSTREAM'

export class PoiSearchError extends Error {
  readonly reason: PoiSearchFailure

  constructor(reason: PoiSearchFailure, message: string) {
    super(message)
    this.name = 'PoiSearchError'
    this.reason = reason
  }
}

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/

function tt(key: string, params: Record<string, string | number> = {}): string {
  return translate(currentLocale(), key, params)
}

/** 关键词清洗：去控制字符、trim、长度上限；非法即抛，不静默截断后“假装查到了”。 */
export function normalizeKeyword(raw: unknown): string {
  const text = typeof raw === 'string' ? raw.replace(CONTROL_CHARS, '').trim() : ''
  if (text.length === 0) throw new PoiSearchError('INVALID_ARG', tt('domain.poi.keywordRequired'))
  if (text.length > POI_KEYWORD_LIMIT) {
    throw new PoiSearchError('INVALID_ARG', tt('domain.poi.keywordTooLong', { max: POI_KEYWORD_LIMIT }))
  }
  return text
}

/** 分页钳制：非正数、非整数、超上限一律收敛到合法区间，并回报实际生效值。 */
export function normalizePage(
  index: unknown,
  size: unknown,
): { pageIndex: number; pageSize: number } {
  const rawIndex = Number(index)
  const rawSize = Number(size)
  const pageIndex = Number.isFinite(rawIndex) ? Math.max(1, Math.floor(rawIndex)) : 1
  const fallbackSize = POI_EVIDENCE_SIZE
  const pageSize = Number.isFinite(rawSize)
    ? Math.min(POI_PAGE_LIMIT, Math.max(1, Math.floor(rawSize)))
    : fallbackSize
  return { pageIndex, pageSize }
}

export interface PoiSearchQuery {
  keyword: string
  city?: string
  pageIndex?: number
  pageSize?: number
  /** 六位分类码；只做分类收窄，不影响关键词本身。 */
  typecode?: string
}

export interface PoiSearchOutcome {
  facts: PoiFact[]
  /** 上游报告的命中总数（不是本页条数）。 */
  count: number
  keyword: string
  pageIndex: number
  pageSize: number
  capturedAt: string
}

interface PlaceSearchOptions {
  map?: unknown
  autoFitView?: boolean
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error ?? '')
}

/**
 * 执行一次检索。失败分类：
 * - 未配置 Web 端 Key → NOT_CONFIGURED，poi 槽落 `NO_JSAPI_KEY`；
 * - JSAPI 加载失败 → NOT_READY，走 markJsapiFailed 的原因归类；
 * - 上游 error/invalid/超时 → UPSTREAM，poi 槽落 `UPSTREAM_UNREACHABLE`；
 * 三种情况都不返回空数组冒充“查无结果”。
 */
export async function searchPoi(
  query: PoiSearchQuery,
  options: PlaceSearchOptions = {},
): Promise<PoiSearchOutcome> {
  return timeSearch('placesearch', () => runSearchPoi(query, options))
}

async function runSearchPoi(
  query: PoiSearchQuery,
  options: PlaceSearchOptions = {},
): Promise<PoiSearchOutcome> {
  const keyword = normalizeKeyword(query.keyword)
  const { pageIndex, pageSize } = normalizePage(query.pageIndex, query.pageSize)
  const city = (query.city ?? '').trim() || POI_DEFAULT_CITY

  const config = readMapConfig()
  if (!config.enabled) {
    setCapability('poi', 'unreachable', 'NO_JSAPI_KEY')
    throw new PoiSearchError('NOT_CONFIGURED', tt('domain.poi.needJsapiKey'))
  }

  let AMapApi: typeof AMap
  try {
    AMapApi = await loadAmap(config)
  } catch (error) {
    if (error instanceof MapDisabledError) {
      throw new PoiSearchError('NOT_CONFIGURED', tt('domain.poi.needJsapiKey'))
    }
    markJsapiFailed(reasonOf(error))
    throw new PoiSearchError('NOT_READY', tt('domain.poi.loadFailed'))
  }

  const canUseMap = Boolean(options.map) && getSlot('basemap').mode === 'realtime'

  return new Promise<PoiSearchOutcome>((resolve, reject) => {
    let settled = false
    const timer = window.setTimeout(() => {
      if (settled) return
      settled = true
      setCapability('poi', 'unreachable', 'UPSTREAM_UNREACHABLE')
      reject(new PoiSearchError('UPSTREAM', tt('domain.poi.timeout')))
    }, 20_000)

    const finish = (): void => {
      window.clearTimeout(timer)
      settled = true
    }

    const run = (): void => {
      const searchOptions: Record<string, unknown> = {
        city,
        citylimit: true,
        pageSize,
        pageIndex,
        panel: false,
        extensions: 'all',
      }
      /* 分类码只在调用方显式给出时下发：写错码会把「0 家」变成假结论。 */
      if (query.typecode && /^\d{6}$/.test(query.typecode)) searchOptions.type = query.typecode
      if (canUseMap) {
        searchOptions.map = options.map
        searchOptions.autoFitView = options.autoFitView === true
      }
      const ctor = (AMapApi as unknown as {
        PlaceSearch: new (opts: Record<string, unknown>) => {
          search: (kw: string, cb: (status: string, result: unknown) => void) => void
        }
      }).PlaceSearch
      const service = new ctor(searchOptions)
      service.search(keyword, (status: string, result: unknown) => {
        if (settled) return
        finish()
        if (status === 'no_data') {
          setCapability('poi', 'realtime', 'OK')
          resolve({
            facts: [],
            count: 0,
            keyword,
            pageIndex,
            pageSize,
            capturedAt: new Date().toISOString(),
          })
          return
        }
        if (status !== 'complete') {
          setCapability('poi', 'unreachable', 'UPSTREAM_UNREACHABLE')
          reject(new PoiSearchError('UPSTREAM', tt('domain.poi.upstreamFailed')))
          return
        }
        const poiList = (result as { poiList?: { pois?: unknown; count?: unknown } } | null)?.poiList
        const capturedAt = new Date().toISOString()
        const facts = normalizePoiList(poiList?.pois, 'placesearch', capturedAt)
        setCapability('poi', 'realtime', 'OK')
        resolve({
          facts,
          count: Number.isFinite(Number(poiList?.count)) ? Number(poiList?.count) : facts.length,
          keyword,
          pageIndex,
          pageSize,
          capturedAt,
        })
      })
    }

    try {
      AMapApi.plugin(['AMap.PlaceSearch'], run)
    } catch (error) {
      finish()
      setCapability('poi', 'unreachable', 'UPSTREAM_UNREACHABLE')
      reject(new PoiSearchError('UPSTREAM', reasonOf(error) || tt('domain.poi.upstreamFailed')))
    }
  })
}
