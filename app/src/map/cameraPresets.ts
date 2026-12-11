/**
 * 镜头预设（S2）。
 *
 * 为什么要有这一层：镜头数值原先散落在 `MapPanel.vue` 的 `setZoom/setPitch/setRotation`
 * 调用里，每次调都是盲操——用户不知道当前是「城区」还是「街区」，报告段落也无法
 * 与镜头联动。把数值收成枚举后，模式切换与报告段落都能「摆到某个预设」而不是「猜一组数」。
 *
 * 硬约束：pitch 不得越出高德官方 0–83 范围（超出后地图不报错但俯仰失效，
 * 表现为「点了没反应」）。下面的数值全部落在该区间内，测试会逐项断言。
 */
export type CameraPreset = 'city' | 'street' | 'overview' | 'demo'

export interface CameraPresetValue {
  /** 俯仰角，官方有效范围 0–83。 */
  pitch: number
  /** 缩放级别。 */
  zoom: number
  /** 旋转角，官方有效范围 0–360。 */
  rotation: number
}

export const PITCH_MIN = 0
export const PITCH_MAX = 83
export const ROTATION_MIN = 0
export const ROTATION_MAX = 360

export const CAMERA_PRESETS: Record<CameraPreset, CameraPresetValue> = {
  /* 城区：俯视整个商圈，用于看竞争密度与候选分布。 */
  city: { pitch: 45, zoom: 13, rotation: 0 },
  /* 街区：街级可读性，用于看临街可见性、楼层与楼体遮挡。 */
  street: { pitch: 60, zoom: 17, rotation: 0 },
  /* 全局：接近正射，用于看全城尺度下的相对位置。 */
  overview: { pitch: 15, zoom: 11, rotation: 0 },
  /* 演示：演示模式的俯冲终点，与工作台预设刻意不同，切换模式时能明显感知。 */
  demo: { pitch: 55, zoom: 12, rotation: 0 },
}

/** 每个模式各自的默认预设：切换模式时镜头重置到这里。 */
export const DEFAULT_PRESET: Record<'workbench' | 'demo', CameraPreset> = {
  workbench: 'city',
  demo: 'demo',
}

export function isCameraPreset(value: unknown): value is CameraPreset {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(CAMERA_PRESETS, value)
}

/** 数值越界检查：供 reducer 与测试共用，避免两处各写一份范围判断。 */
export function isPresetWithinOfficialRange(preset: CameraPresetValue): boolean {
  return (
    preset.pitch >= PITCH_MIN &&
    preset.pitch <= PITCH_MAX &&
    preset.rotation >= ROTATION_MIN &&
    preset.rotation <= ROTATION_MAX
  )
}
