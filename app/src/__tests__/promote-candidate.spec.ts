import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useTaskStore } from '@/stores/task'
import { readPoiSnapshot, buildPoiSnapshotQuery } from '@/services/task-snapshot'

const TASK = {
  name: '测试任务',
  city: 'changsha' as const,
  category: 'coffee' as const,
  taskType: 'street_new' as const,
  brand: '',
  candidates: [{ name: '候选 A', address: '五一大道', lng: 112.98, lat: 28.19 }],
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

describe('POI → 候选回灌', () => {
  it('提升后追加候选并走既有路由，不新增判定逻辑', () => {
    const store = useTaskStore()
    store.load()
    const task = store.createTask(TASK)
    const id = store.promotePoiToCandidate(task.id, {
      name: '星巴克',
      address: '五一大道 1 号',
      lngLat: [112.99, 28.2],
      uid: 'B001',
    })
    expect(task.candidates).toHaveLength(2)
    const added = task.candidates.find((item) => item.id === id)
    expect(added?.name).toBe('星巴克')
    expect(added?.poiUid).toBe('B001')
    expect(added?.steps.length).toBe(task.candidates[0].steps.length)
  })

  it('同 uid 不重复提升', () => {
    const store = useTaskStore()
    store.load()
    const task = store.createTask(TASK)
    const poi = { name: '星巴克', lngLat: [112.99, 28.2] as [number, number], uid: 'B001' }
    store.promotePoiToCandidate(task.id, poi)
    expect(() => store.promotePoiToCandidate(task.id, poi)).toThrow()
    expect(task.candidates).toHaveLength(2)
  })

  it('候选上限 3 个，第 4 个被拒绝', () => {
    const store = useTaskStore()
    store.load()
    const task = store.createTask(TASK)
    store.promotePoiToCandidate(task.id, { name: 'B', lngLat: [112.98, 28.19] })
    store.promotePoiToCandidate(task.id, { name: 'C', lngLat: [112.97, 28.18] })
    expect(task.candidates).toHaveLength(3)
    expect(() => store.promotePoiToCandidate(task.id, { name: 'D', lngLat: [112.96, 28.17] })).toThrow()
  })
})

describe('POI 快照 query', () => {
  it('只写白名单字段，页码 1 与空选中不落进链接', () => {
    const query = buildPoiSnapshotQuery({
      taskId: 'task-123',
      keyword: '星巴克',
      pageIndex: 1,
      pageSize: 20,
      selectedUid: '',
      city: '长沙',
    })
    expect(query).toContain('poiKw=')
    expect(query).toContain('poiTask=task-123')
    expect(query).toContain('poiSize=20')
    expect(query).not.toContain('poiPage')
    expect(query).not.toContain('poiSel')
  })

  it('读取时逐字段校验：非法值丢弃，不整条失败', () => {
    const snapshot = readPoiSnapshot('?poiTask=bad task!&poiKw=%E5%92%96%E5%95%A1&poiPage=-2&poiSize=999&poiSel=<script>')
    expect(snapshot.taskId).toBeUndefined()
    expect(snapshot.keyword).toBe('咖啡')
    expect(snapshot.pageIndex).toBe(1)
    expect(snapshot.pageSize).toBe(20)
    expect(snapshot.selectedUid).toBeUndefined()
  })
})
