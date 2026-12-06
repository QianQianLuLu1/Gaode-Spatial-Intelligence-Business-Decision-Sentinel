import { describe, expect, it } from 'vitest'
import { demoTask } from '@/domain/site/fixtures'
import { focusFor } from '@/demo/selection'
import type { DemoCity } from '@/demo/types'

const cities: DemoCity[] = [
  { id: 'beijing', zh: '北京', en: 'Beijing', country: '中国', lat: 39.9042, lon: 116.4074 },
  { id: 'tokyo', zh: '东京', en: 'Tokyo', country: '日本', lat: 35.6762, lon: 139.6503 },
]

describe('演示选中态 → 相机落点', () => {
  it('城市用城市坐标，任务用聚合中心，站点用候选坐标', () => {
    const task = demoTask()
    expect(focusFor({ kind: 'city', id: 'tokyo' }, task, cities)).toEqual([139.6503, 35.6762])
    expect(focusFor({ kind: 'site', id: 'site-c' }, task, cities)).toEqual([112.892936, 28.19254])
    const center = focusFor({ kind: 'task', id: task.id }, task, cities)
    expect(center?.[0]).toBeCloseTo(112.9336, 3)
    expect(center?.[1]).toBeCloseTo(28.1734, 3)
  })

  it('未选中、未知 id、非法坐标都返回 null，不移动相机', () => {
    const task = demoTask()
    expect(focusFor(null, task, cities)).toBeNull()
    expect(focusFor({ kind: 'city', id: 'nope' }, task, cities)).toBeNull()
    expect(focusFor({ kind: 'task', id: 'other-task' }, task, cities)).toBeNull()
    expect(focusFor({ kind: 'site', id: 'nope' }, task, cities)).toBeNull()

    const bad = { ...cities[0], lon: Number.NaN }
    expect(focusFor({ kind: 'city', id: 'beijing' }, task, [bad])).toBeNull()
  })
})
