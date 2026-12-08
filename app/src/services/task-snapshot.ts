/**
 * POI 检索快照：把「任务 + 关键词 + 页码 + 每页 + 选中点位」写进 URL query，
 * 复制链接即可复现同一组检索参数。**只写这几项白名单**，绝不含 Key、响应或调试信息。
 */
export const POI_SNAPSHOT_KEYS = ['poiTask', 'poiKw', 'poiPage', 'poiSize', 'poiCity', 'poiSel'] as const

export interface PoiSnapshot {
  taskId: string
  keyword: string
  city: string
  pageIndex: number
  pageSize: number
  selectedUid: string
}

const ALLOWED_SIZES = [20, 50] as const
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

function clean(value: string | null, max: number): string {
  if (typeof value !== 'string') return ''
  const text = value.replace(CONTROL_CHARS, '').trim()
  return text.length > max ? '' : text
}

function cleanId(value: string | null): string {
  const text = clean(value, 64)
  return ID_PATTERN.test(text) ? text : ''
}

/**
 * 读取并校验快照：任何字段不合法都丢弃该字段（而不是整条失败），
 * 让链接在被手工改坏时仍能打开工作台。
 */
export function readPoiSnapshot(search: string): Partial<PoiSnapshot> {
  const params = new URLSearchParams(search || '')
  const taskId = cleanId(params.get('poiTask'))
  const keyword = clean(params.get('poiKw'), 40)
  const city = clean(params.get('poiCity'), 16)
  const selectedUid = cleanId(params.get('poiSel'))
  const pageRaw = Number(params.get('poiPage'))
  const pageIndex = Number.isFinite(pageRaw) ? Math.max(1, Math.floor(pageRaw)) : 1
  const sizeRaw = Number(params.get('poiSize'))
  const pageSize = (ALLOWED_SIZES as readonly number[]).includes(sizeRaw) ? sizeRaw : 20
  return {
    ...(taskId ? { taskId } : {}),
    ...(keyword ? { keyword } : {}),
    ...(city ? { city } : {}),
    pageIndex,
    pageSize,
    ...(selectedUid ? { selectedUid } : {}),
  }
}

export function buildPoiSnapshotQuery(snapshot: Partial<PoiSnapshot>): string {
  const params = new URLSearchParams()
  const taskId = cleanId(snapshot.taskId ?? null)
  if (taskId) params.set('poiTask', taskId)
  const keyword = clean(snapshot.keyword ?? null, 40)
  if (keyword) params.set('poiKw', keyword)
  const city = clean(snapshot.city ?? null, 16)
  if (city) params.set('poiCity', city)
  if (snapshot.pageIndex && snapshot.pageIndex > 1) params.set('poiPage', String(snapshot.pageIndex))
  if (snapshot.pageSize) params.set('poiSize', String(snapshot.pageSize))
  const selectedUid = cleanId(snapshot.selectedUid ?? null)
  if (selectedUid) params.set('poiSel', selectedUid)
  return params.toString()
}

/**
 * 原地替换 query（不新增历史记录），避免用户每翻一页都要多点一次返回。
 * 非浏览器环境或历史 API 不可用时静默跳过：快照是辅助能力，不得阻塞检索。
 */
export function writePoiSnapshot(snapshot: Partial<PoiSnapshot>): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return
  try {
    const query = buildPoiSnapshotQuery(snapshot)
    /* 路由是 hash 模式：必须原样带回 hash，否则会把当前任务页替换成任务列表。 */
    const hash = window.location.hash || ''
    const url = `${window.location.pathname}${query ? `?${query}` : ''}${hash}`
    window.history.replaceState(window.history.state, '', url)
  } catch {
    /* 快照写入失败不影响主链路。 */
  }
}
