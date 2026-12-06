import type { CandidateSite, Verdict } from '@/domain/site/types'

/** 长沙默认中心：三候选取不到时给一个可解释的落点，不让相机对 NaN。 */
const FALLBACK: [number, number] = [112.95, 28.18]

/** 三候选在球面尺度上几乎重合，聚合为一个信标；只取有限坐标，避免一个坏点拉偏均值。 */
export function clusterCenter(candidates: CandidateSite[]): [number, number] {
  if (!Array.isArray(candidates) || candidates.length === 0) return FALLBACK
  const valid = candidates.filter(
    (item) => Array.isArray(item.lngLat) && Number.isFinite(item.lngLat[0]) && Number.isFinite(item.lngLat[1]),
  )
  if (valid.length === 0) return FALLBACK
  let lon = 0
  let lat = 0
  for (const item of valid) {
    lon += item.lngLat[0]
    lat += item.lngLat[1]
  }
  return [Number((lon / valid.length).toFixed(6)), Number((lat / valid.length).toFixed(6))]
}

export function verdictColor(verdict?: Verdict): string {
  if (verdict === 'go') return '#1f8f5f'
  if (verdict === 'drop') return '#b9473f'
  return '#c6861a'
}
