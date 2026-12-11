import { describe, expect, it } from 'vitest'
import {
  AMAP_ATTRIBUTION,
  MAP_APPROVAL_CODE,
  MAP_APPROVAL_LABEL,
  TERRAIN_EXPERIMENT_ENABLED,
  approvalLabel,
  attributionLine,
  withAttribution,
} from '@/map/compliance'

describe('地图合规常量（P2-2）', () => {
  it('归因固定为官方口径', () => {
    expect(AMAP_ATTRIBUTION).toBe('© 高德地图(AutoNavi)')
    expect(attributionLine().startsWith(AMAP_ATTRIBUTION)).toBe(true)
  })

  it('审图号无来源时保持 null，界面只显示待核实', () => {
    expect(MAP_APPROVAL_CODE).toBeNull()
    expect(approvalLabel()).toBe(MAP_APPROVAL_LABEL)
    expect(attributionLine()).toContain('待核实')
  })

  it('导出件尾部强制补归因，正文不被改写', () => {
    const body = '第一段\n第二段\n'
    const exported = withAttribution(body)
    expect(exported.startsWith('第一段\n第二段')).toBe(true)
    expect(exported.endsWith(attributionLine())).toBe(true)
    expect(exported).not.toBe(body)
  })

  it('空正文导出只剩归因，不产生空行噪音', () => {
    expect(withAttribution('   ')).toBe(attributionLine())
  })

  it('地形实验开关默认关', () => {
    expect(TERRAIN_EXPERIMENT_ENABLED).toBe(false)
  })

  it('英文界面归因不含中文，仍保留 AutoNavi 商标', () => {
    const line = attributionLine('en')
    /* 英文界面残留中文是 GUI 审计 6 个会话的失败原因；CJK 一律不得出现。 */
    expect(/[\u4e00-\u9fff]/.test(line)).toBe(false)
    expect(line).toContain('AutoNavi')
    expect(line).toContain(approvalLabel('en'))
    expect(withAttribution('body', 'en')).not.toMatch(/[\u4e00-\u9fff]/)
  })

  it('非法语言值回落中文，不出现空归因', () => {
    expect(attributionLine('fr' as never)).toBe(attributionLine())
  })
})
