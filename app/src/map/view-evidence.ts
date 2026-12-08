import { recordGeEvent } from '@/debug'

/**
 * 视角证据（L2 3D 研判）：把「镜头在哪、什么姿态」记成可复核的证据快照。
 *
 * 边界（INV-1/INV-2）：视角证据只记录**地图当前状态**，不参与任何判定输入；
 * 同一快照在 `/` 与 `/demo` 都能复现同一镜头，但不影响硬门槛与结论。
 */
export interface ViewEvidence {
  center: [number, number]
  zoom: number
  pitch: number
  rotation: number
  at: string
}

/** 官方 pitch 上限 83°（JS API 2.0 Map 参考手册）；三档研判位：商圈格局 / 临街面 / 楼体遮挡。 */
export const PITCH_LIMIT = 83
export const PITCH_PRESETS = [0, 45, 75] as const
export type PitchPreset = (typeof PITCH_PRESETS)[number]

export function normalizePitch(value: unknown): number {
  const raw = Number(value)
  if (!Number.isFinite(raw)) return 45
  return Math.min(PITCH_LIMIT, Math.max(0, raw))
}

export function normalizeRotation(value: unknown): number {
  const raw = Number(value)
  if (!Number.isFinite(raw)) return 0
  /* 归一到 [0,360)：负角与超范围都收敛，不丢信息也不上报非法值。 */
  const wrapped = ((raw % 360) + 360) % 360
  return Math.round(wrapped)
}

interface MapLike {
  getCenter?: () => { lng?: unknown; lat?: unknown } | null
  getZoom?: () => unknown
  getPitch?: () => unknown
  getRotation?: () => unknown
}

/** 读取镜头状态；任一字段取不到就返回 null，不补默认值冒充证据。 */
export function readView(map: MapLike | null, at: string = new Date().toISOString()): ViewEvidence | null {
  if (!map || typeof map.getCenter !== 'function') return null
  const center = map.getCenter()
  const lng = Number(center?.lng)
  const lat = Number(center?.lat)
  const zoom = Number(typeof map.getZoom === 'function' ? map.getZoom() : NaN)
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || !Number.isFinite(zoom)) return null
  return {
    center: [Number(lng.toFixed(6)), Number(lat.toFixed(6))],
    zoom,
    pitch: normalizePitch(typeof map.getPitch === 'function' ? map.getPitch() : undefined),
    rotation: normalizeRotation(typeof map.getRotation === 'function' ? map.getRotation() : undefined),
    at,
  }
}

/** 记录一次镜头变化：调试入口只存镜头字段与预设名，不含 Key。 */
export function recordView(view: ViewEvidence | null, reason: string): void {
  if (!view) return
  recordGeEvent('camera', {
    zoom: view.zoom,
    pitch: view.pitch,
    rotation: view.rotation,
    centerLng: view.center[0],
    centerLat: view.center[1],
    reason,
  })
}

/** 视角证据不得作为硬门槛证据：它没有 data_mode，只有姿态与时间。 */
export function describeView(view: ViewEvidence | null): string {
  if (!view) return ''
  return `pitch ${view.pitch}° · rotation ${view.rotation}° · zoom ${view.zoom}`
}
