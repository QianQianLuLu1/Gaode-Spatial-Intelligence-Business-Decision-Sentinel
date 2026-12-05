export type LicenseStatus = 'verified' | 'unverified' | 'demo'

export interface LicenseInfo {
  status: LicenseStatus
  canCommercialExport: boolean
  watermarkRequired: boolean
}

/** 不可信输入与接口失败的统一兜底：未验许可 = 不能商用导出 + 必须打水印。 */
export const UNVERIFIED_LICENSE: LicenseInfo = Object.freeze({
  status: 'unverified',
  canCommercialExport: false,
  watermarkRequired: true,
})

const STATUSES: LicenseStatus[] = ['verified', 'unverified', 'demo']

/**
 * 服务端返回值不可信：只认白名单状态，其余一律降级为 unverified。
 * 降级方向永远是「更保守」，避免因解析失败放出商用导出。
 */
export function normalizeLicense(input: unknown): LicenseInfo {
  if (!input || typeof input !== 'object') return UNVERIFIED_LICENSE
  const raw = (input as { status?: unknown }).status
  if (typeof raw !== 'string' || !STATUSES.includes(raw as LicenseStatus)) return UNVERIFIED_LICENSE
  const status = raw as LicenseStatus
  return {
    status,
    canCommercialExport: status === 'verified',
    watermarkRequired: status !== 'verified',
  }
}

/** 拉许可状态；网络错误、非 200、JSON 非法都按 unverified 处理，不让页面白屏。 */
export async function fetchLicense(fetchImpl: typeof fetch = fetch): Promise<LicenseInfo> {
  try {
    const res = await fetchImpl('/api/license', { headers: { Accept: 'application/json' } })
    if (!res.ok) return UNVERIFIED_LICENSE
    return normalizeLicense(await res.json())
  } catch {
    return UNVERIFIED_LICENSE
  }
}
