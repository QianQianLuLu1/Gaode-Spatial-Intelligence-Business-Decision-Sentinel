import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useTaskStore, TaskStateError } from '@/stores/task'
import { loadTasks } from '@/services/task-store'
import { demoTask } from '@/domain/site/fixtures'

vi.mock('@/services/collect', () => ({
  collectLive: vi.fn(async (base: { steps: unknown[] }) => ({
    steps: base.steps,
    calls: 0,
    notes: [],
    budgetExceeded: false,
  })),
}))

const INPUT = {
  name: '状态机任务',
  city: 'changsha' as const,
  category: 'coffee' as const,
  taskType: 'street_new' as const,
  brand: 'QianLu',
  candidates: [
    { name: 'A', address: '五一广场', lng: 112.987363, lat: 28.194129, rent: 30000, area: 40, leaseYears: 3 },
  ],
}

describe('六态状态机', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('草稿创建后可采集并进入待判定', async () => {
    const store = useTaskStore()
    store.load()
    const task = store.createTask({ ...INPUT, saveAsDraft: true })
    expect(task.status).toBe('draft')

    await store.collect(task.id, task.candidates[0].id)
    expect(store.tasks.find((item) => item.id === task.id)?.status).toBe('ready')
  })

  it('待判定 → 已决策 → 已归档，刷新后状态保留', () => {
    const store = useTaskStore()
    store.load()
    const task = store.createTask(INPUT)
    store.updateCandidateCost(task.id, task.candidates[0].id, { rent: 30000, area: 40, leaseYears: 3 })
    expect(store.tasks[0].status).toBe('ready')

    store.markDecided(task.id)
    expect(store.tasks[0].status).toBe('decided')
    store.archiveTask(task.id)
    expect(store.tasks[0].status).toBe('archived')

    setActivePinia(createPinia())
    const reloaded = useTaskStore()
    reloaded.load()
    expect(reloaded.tasks.find((item) => item.id === task.id)?.status).toBe('archived')
  })

  it('非法流转被拒绝且状态不变', () => {
    const store = useTaskStore()
    store.load()
    const task = store.createTask(INPUT)
    expect(task.status).toBe('routed')
    expect(() => store.markDecided(task.id)).toThrow(TaskStateError)
    expect(() => store.archiveTask(task.id)).toThrow(TaskStateError)
    expect(store.tasks[0].status).toBe('routed')
  })

  it('重复确认结论被拒绝', () => {
    const store = useTaskStore()
    store.load()
    const task = store.createTask(INPUT)
    store.updateCandidateCost(task.id, task.candidates[0].id, { rent: 30000, area: 40, leaseYears: 3 })
    store.markDecided(task.id)
    expect(() => store.markDecided(task.id)).toThrow(/只有「待判定」/)
  })

  it('已决策任务不能改成本或重采', async () => {
    const store = useTaskStore()
    store.load()
    const task = store.createTask(INPUT)
    store.updateCandidateCost(task.id, task.candidates[0].id, { rent: 30000, area: 40, leaseYears: 3 })
    store.markDecided(task.id)
    expect(() =>
      store.updateCandidateCost(task.id, task.candidates[0].id, { rent: 31000, area: 40, leaseYears: 3 }),
    ).toThrow(/不能修改成本/)
    await expect(store.collect(task.id, task.candidates[0].id)).rejects.toThrow(/不能重新采集/)
  })

  it('旧库缺少商场与未纳输入字段仍可加载', () => {
    const demo = demoTask()
    const stripped = {
      ...demo,
      unroutedInputs: undefined,
      candidates: demo.candidates.map((candidate) => ({
        ...candidate,
        mallName: undefined,
        floor: undefined,
        entrance: undefined,
      })),
    }
    localStorage.setItem('site-workbench.v1', JSON.stringify({ version: 1, tasks: [stripped] }))
    const loaded = loadTasks()
    expect(loaded).toHaveLength(1)
    expect(loaded[0].status).toBe('decided')
    expect(loaded[0].unroutedInputs).toEqual([])
    expect(loaded[0].candidates[0].mallName).toBe('')
  })
})
