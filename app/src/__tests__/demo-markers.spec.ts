import { describe, expect, it } from 'vitest'
import { demoTask } from '@/domain/site/fixtures'
import { clusterCenter, verdictColor } from '@/demo/globe/markers'

describe('演示信标辅助函数', () => {
  it('三候选聚合中心落在长沙范围，且只取有限坐标', () => {
    const task = demoTask()
    const center = clusterCenter(task.candidates)
    expect(center[0]).toBeGreaterThan(112.8)
    expect(center[0]).toBeLessThan(113.1)
    expect(center[1]).toBeGreaterThan(28.0)
    expect(center[1]).toBeLessThan(28.3)

    const broken = [{ ...task.candidates[0], lngLat: [Number.NaN, 28] }, task.candidates[1]]
    expect(clusterCenter(broken as typeof task.candidates)).toEqual(task.candidates[1].lngLat)
  })

  it('空数组 / 非法坐标回退长沙默认中心；判定色三档稳定', () => {
    expect(clusterCenter([])).toEqual([112.95, 28.18])
    expect(verdictColor('go')).toBe('#1f8f5f')
    expect(verdictColor('supplement')).toBe('#c6861a')
    expect(verdictColor('drop')).toBe('#b9473f')
  })
})
