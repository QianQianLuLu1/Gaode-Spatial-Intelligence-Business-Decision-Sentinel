import { describe, expect, it } from 'vitest'
import { assertTaskScope, OutOfScopeError, routeTask } from '@/domain/site/route-task'

describe('routeTask', () => {
  it('街边新店路由为 7 步且顺序固定', () => {
    const steps = routeTask('street_new')
    expect(steps.map((step) => step.id)).toEqual([
      'anchor',
      'trade_area',
      'competition',
      'access',
      'climate',
      'cost',
      'conclusion',
    ])
    expect(steps.every((step) => step.status === 'unknown' || step.id === 'conclusion')).toBe(true)
  })

  it('商场店多出父级商场与楼层/入口', () => {
    const steps = routeTask('mall_inline')
    expect(steps).toHaveLength(8)
    expect(steps.map((step) => step.id)).toContain('mall_parent')
    expect(steps.map((step) => step.id)).toContain('floor_entrance')
  })

  it('未知任务类型被拒绝', () => {
    expect(() => routeTask('popup' as never)).toThrow(OutOfScopeError)
  })

  it('超出城市/品类范围被拒绝', () => {
    expect(() => assertTaskScope('wuhan' as never, 'coffee')).toThrow(OutOfScopeError)
    expect(() => assertTaskScope('changsha', 'snack' as never)).toThrow(OutOfScopeError)
  })
})
