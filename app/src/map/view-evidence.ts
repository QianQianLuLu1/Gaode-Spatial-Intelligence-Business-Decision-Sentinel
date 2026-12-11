import { recordGeEvent } from '@/debug'
import { record } from '@/telemetry'
import type { Camera } from '@/composables/viewMachine'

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

/**
 * 四个业务镜头：不是「几个好看的角度」，而是四种判读问题。
 * - overview：商圈格局（平视、不旋转）
 * - street：临街面（45° 俯视，镜头沿主轴向）
 * - entrance：进店动线（60° 俯视，镜头朝入口/主轴）
 * - rivals：竞品对照（30° 俯视，只留点位/热力）
 */
export interface CameraPreset {
  id: 'overview' | 'street' | 'entrance' | 'rivals'
  zoom: number
  pitch: number
  /** 旋转角来源：fixed 固定 0；bearing 取步行主轴方位角（无几何时回落 0 并标 proxy）。 */
  rotation: 'fixed' | 'bearing'
  layers: { poi: boolean; heat: boolean; prism: boolean; path: boolean }
}

export const CAMERA_PRESETS: readonly CameraPreset[] = [
  { id: 'overview', zoom: 14, pitch: 0, rotation: 'fixed', layers: { poi: true, heat: true, prism: false, path: true } },
  { id: 'street', zoom: 17, pitch: 45, rotation: 'bearing', layers: { poi: true, heat: true, prism: true, path: true } },
  { id: 'entrance', zoom: 18, pitch: 60, rotation: 'bearing', layers: { poi: true, heat: false, prism: true, path: true } },
  { id: 'rivals', zoom: 16, pitch: 30, rotation: 'fixed', layers: { poi: true, heat: true, prism: false, path: false } },
]

/**
 * 起终点方位角（0°=正北，顺时针）：用于把镜头转到「沿主轴看向目的地」。
 * 同点（或坐标非法）返回 0：这是「没有主轴」的合法表示，调用方另标 proxy。
 */
export function bearing(from: [number, number], to: [number, number]): number {
  const [lng1, lat1] = from
  const [lng2, lat2] = to
  if (![lng1, lat1, lng2, lat2].every((value) => Number.isFinite(value))) return 0
  if (lng1 === lng2 && lat1 === lat2) return 0
  const rad = Math.PI / 180
  const dLng = (lng2 - lng1) * rad
  const y = Math.sin(dLng) * Math.cos(lat2 * rad)
  const x = Math.cos(lat1 * rad) * Math.sin(lat2 * rad) - Math.sin(lat1 * rad) * Math.cos(lat2 * rad) * Math.cos(dLng)
  const deg = (Math.atan2(y, x) / rad + 360) % 360
  return Math.round(deg)
}

/** 从候选的步行 LineString 取主轴方位角；无几何返回 null（调用方按 proxy 处理）。 */
export function accessBearing(candidate: { steps: Array<{ id: string; evidence: Array<{ geometry?: { type: string; coordinates: unknown } }> }> } | null): number | null {
  if (!candidate) return null
  const step = candidate.steps.find((item) => item.id === 'access')
  const line = step?.evidence.find((item) => item.geometry?.type === 'LineString')
  if (!line?.geometry) return null
  const coordinates = line.geometry.coordinates
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null
  const first = coordinates[0]
  const last = coordinates[coordinates.length - 1]
  if (!Array.isArray(first) || !Array.isArray(last)) return null
  const from: [number, number] = [Number(first[0]), Number(first[1])]
  const to: [number, number] = [Number(last[0]), Number(last[1])]
  if (!from.every(Number.isFinite) || !to.every(Number.isFinite)) return null
  return bearing(from, to)
}

/** 预设 + 主轴 → 镜头参数；rotation 取不存在的主轴时回落 0，并标 rotationSource=proxy。 */
export function cameraFor(
  id: CameraPreset['id'],
  axis: number | null,
): { zoom: number; pitch: number; rotation: number; rotationSource: 'fixed' | 'geometry' | 'proxy'; layers: CameraPreset['layers'] } {
  const preset = CAMERA_PRESETS.find((item) => item.id === id) ?? CAMERA_PRESETS[0]
  if (preset.rotation === 'fixed') {
    return { zoom: preset.zoom, pitch: preset.pitch, rotation: 0, rotationSource: 'fixed', layers: preset.layers }
  }
  const hasAxis = typeof axis === 'number' && Number.isFinite(axis) && axis !== 0
  return {
    zoom: preset.zoom,
    pitch: preset.pitch,
    rotation: hasAxis ? normalizeRotation(axis) : 0,
    rotationSource: hasAxis ? 'geometry' : 'proxy',
    layers: preset.layers,
  }
}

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

let lastCamera: Camera = '2d'

/**
 * 记录一次镜头变化：调试入口只存镜头字段与预设名，不含 Key。
 *
 * `camera` 由调用方从视图状态机传入，不再由 pitch 推导：`god` 是演示舞台态，
 * 与地图俯仰无关，按 pitch 分类会把它错判成 2d/3d。载荷仍带 `pitch`，
 * 保证重分类时不丢原始观测。
 */
export function recordView(view: ViewEvidence | null, reason: string, camera: Camera): void {
  if (!view) return
  recordGeEvent('camera', {
    zoom: view.zoom,
    pitch: view.pitch,
    rotation: view.rotation,
    centerLng: view.center[0],
    centerLat: view.center[1],
    reason,
  })
  if (camera !== lastCamera) {
    record('sentinel.camera.exit', { camera: lastCamera, reason, pitch: view.pitch })
    record('sentinel.camera.enter', { camera, reason, pitch: view.pitch })
    lastCamera = camera
  }
}

/** 测试用：重置相机进出状态，避免用例间串味。 */
export function resetCameraTracking(): void {
  lastCamera = '2d'
}

/** 视角证据不得作为硬门槛证据：它没有 data_mode，只有姿态与时间。 */
export function describeView(view: ViewEvidence | null): string {
  if (!view) return ''
  return `pitch ${view.pitch}° · rotation ${view.rotation}° · zoom ${view.zoom}`
}
