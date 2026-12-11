/**
 * 地图合规常量（P2-2）：归因、审图号状态、实验开关。
 *
 * 三条硬规矩：
 * 1) 归因只认官方口径「© 高德地图(AutoNavi)」，不写成自造品牌；
 * 2) 审图号没有可核实来源时保持 null，界面只显示「待核实」，绝不填号；
 * 3) 3D 地形 v2.1Beta 属未核实参数，开关默认关且不接线。
 */
import type { LocaleLike } from '@/domain/site/types'

export const AMAP_ATTRIBUTION = '© 高德地图(AutoNavi)'

/** 英文界面用同一商标的拉丁写法；官方中文口径只用于中文界面。 */
export const AMAP_ATTRIBUTION_EN = '© Amap(AutoNavi)'

/** 审图号：官方审图号需人工核实后写入这里，单一常量是唯一来源。 */
export const MAP_APPROVAL_CODE: string | null = null

export const MAP_APPROVAL_LABEL = '审图号待核实'
export const MAP_APPROVAL_LABEL_EN = 'Map approval code pending'

/** 3D 地形实验开关：默认关；官方参数未逐字核实前不接入渲染链路。 */
export const TERRAIN_EXPERIMENT_ENABLED = false

/** 非英文一律回落中文：语言值异常时不能出现空归因。 */
function isEn(locale?: LocaleLike): boolean {
  return locale === 'en'
}

export function approvalLabel(locale: LocaleLike = 'zh'): string {
  if (MAP_APPROVAL_CODE) return isEn(locale) ? `Map approval code ${MAP_APPROVAL_CODE}` : `审图号 ${MAP_APPROVAL_CODE}`
  return isEn(locale) ? MAP_APPROVAL_LABEL_EN : MAP_APPROVAL_LABEL
}

export function attributionLine(locale: LocaleLike = 'zh'): string {
  const attribution = isEn(locale) ? AMAP_ATTRIBUTION_EN : AMAP_ATTRIBUTION
  return `${attribution} · ${approvalLabel(locale)}`
}

/** 导出件（PDF/截图）尾部强制叠加归因与审图号状态，避免导出后丢失来源。 */
export function withAttribution(body: string, locale: LocaleLike = 'zh'): string {
  const trimmed = body.trimEnd()
  return trimmed ? `${trimmed}\n\n${attributionLine(locale)}` : attributionLine(locale)
}
