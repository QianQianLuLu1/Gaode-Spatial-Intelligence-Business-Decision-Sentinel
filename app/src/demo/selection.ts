import type { CandidateSite, SiteTask } from '@/domain/site/types'
import type { DemoCity } from './types'
import { clusterCenter } from './globe/markers'

export type DemoSelection =
  | { kind: 'city'; id: string }
  | { kind: 'task'; id: string }
  | { kind: 'site'; id: string }

function finiteOrNull(pair: [number, number] | undefined): [number, number] | null {
  if (!pair) return null
  return Number.isFinite(pair[0]) && Number.isFinite(pair[1]) ? pair : null
}

/** 选中态 → 相机落点。查不到返回 null，调用方保持不动，不猜坐标。 */
export function focusFor(
  selection: DemoSelection | null,
  task: SiteTask,
  cities: DemoCity[],
): [number, number] | null {
  if (!selection) return null
  if (selection.kind === 'city') {
    const city = cities.find((item) => item.id === selection.id)
    return city ? finiteOrNull([city.lon, city.lat]) : null
  }
  if (selection.kind === 'task') {
    return selection.id === task.id ? clusterCenter(task.candidates) : null
  }
  const candidate: CandidateSite | undefined = task.candidates.find((item) => item.id === selection.id)
  return candidate ? finiteOrNull(candidate.lngLat) : null
}
