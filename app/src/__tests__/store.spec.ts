import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useTaskStore } from '@/stores/task'
import { loadTasks, saveTasks } from '@/services/task-store'
import { DEMO_AS_OF } from '@/domain/site/constants'
import { demoTask } from '@/domain/site/fixtures'

describe('task store', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('首次加载种子演示任务', () => {
    const store = useTaskStore()
    store.load()
    expect(store.tasks).toHaveLength(1)
    expect(store.currentTask?.id).toBe(demoTask().id)
    expect(store.evaluations['site-a'].verdict).toBe('go')
  })

  it('旧演示任务读回时补冻结时钟，真实任务不受影响', () => {
    const legacy = { ...demoTask(), asOf: undefined }
    saveTasks([legacy])
    const store = useTaskStore()
    store.load()
    expect(store.tasks[0].asOf).toBe(DEMO_AS_OF)
    expect(store.evaluations['site-a'].verdict).toBe('go')

    const real = { ...demoTask(), id: 'user-task', asOf: undefined }
    saveTasks([real])
    const fresh = createPinia()
    setActivePinia(fresh)
    const second = useTaskStore()
    second.load()
    expect(second.tasks[0].asOf).toBeUndefined()
  })

  it('创建任务并持久化恢复', () => {
    const store = useTaskStore()
    store.load()
    const task = store.createTask({
      name: '新任务',
      city: 'changsha',
      category: 'tea',
      taskType: 'mall_inline',
      brand: 'QianLu',
      candidates: [
        { name: 'A', address: '五一广场', lng: 112.987363, lat: 28.194129, rent: 30000, area: 40, leaseYears: 3 },
      ],
    })
    expect(task.candidates[0].steps).toHaveLength(8)
    expect(loadTasks().some((item) => item.id === task.id)).toBe(true)
  })

  it('非法成本拒绝创建', () => {
    const store = useTaskStore()
    store.load()
    expect(() =>
      store.createTask({
        name: '坏成本',
        city: 'changsha',
        category: 'coffee',
        taskType: 'street_new',
        brand: 'QianLu',
        candidates: [{ name: 'A', address: '五一广场', lng: 112.98, lat: 28.19, rent: 300000 }],
      }),
    ).toThrow(/租金/)
  })

  it('坏 JSON 回退空库', () => {
    localStorage.setItem('site-workbench.v1', '{bad json')
    expect(loadTasks()).toEqual([])
  })

  it('演示模式采集不发网络请求', async () => {
    const store = useTaskStore()
    store.load()
    store.dataSourceMode = 'demo'
    const result = await store.collect(store.currentTaskId, 'site-a')
    expect(result.calls).toBe(0)
    expect(result.notes[0]).toContain('演示模式')
  })

  it('保存失败显式抛错', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    expect(() => saveTasks([demoTask()])).toThrow(/quota/)
    spy.mockRestore()
  })
})
