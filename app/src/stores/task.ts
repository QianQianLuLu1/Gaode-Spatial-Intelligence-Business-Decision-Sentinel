import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { evaluateBatch } from '@/domain/site/batch'
import { validateCost } from '@/domain/site/cost'
import { evaluateSite } from '@/domain/site/evaluate-site'
import { demoTask } from '@/domain/site/fixtures'
import { assertTaskScope } from '@/domain/site/route-task'
import { routeTask } from '@/domain/site/route-task'
import type { CandidateSite, SiteEvaluation, SiteTask } from '@/domain/site/types'
import { collectLive, type CollectResult } from '@/services/collect'
import {
  loadTasks,
  makeId,
  saveTasks,
  type CandidateInput,
  type CreateTaskInput,
} from '@/services/task-store'

function buildCandidate(input: CandidateInput, taskType: SiteTask['taskType']): CandidateSite {
  if (!Number.isFinite(input.lng) || !Number.isFinite(input.lat)) {
    throw new Error(`候选点「${input.name}」坐标无效`)
  }
  if (input.lng < -180 || input.lng > 180 || input.lat < -90 || input.lat > 90) {
    throw new Error(`候选点「${input.name}」坐标越界`)
  }
  const cost = validateCost({
    rent: input.rent ?? null,
    area: input.area ?? null,
    leaseYears: input.leaseYears ?? null,
  })
  if (!cost.ok) throw new Error(cost.errors.map((item) => item.message).join('；'))

  return {
    id: makeId('site'),
    name: input.name.trim() || '未命名候选',
    address: input.address.trim(),
    lngLat: [input.lng, input.lat],
    rent: cost.values.rent,
    area: cost.values.area,
    leaseYears: cost.values.leaseYears,
    steps: routeTask(taskType),
  }
}

export const useTaskStore = defineStore('task', () => {
  const tasks = ref<SiteTask[]>([])
  const currentTaskId = ref('')
  const dataMode = ref<'live' | 'demo'>('live')
  const loaded = ref(false)

  const currentTask = computed(() => tasks.value.find((task) => task.id === currentTaskId.value) ?? null)

  const evaluations = computed<Record<string, SiteEvaluation>>(() => {
    const task = currentTask.value
    if (!task) return {}
    const now = new Date()
    return Object.fromEntries(task.candidates.map((candidate) => [candidate.id, evaluateSite(candidate, now)]))
  })

  const batch = computed(() => {
    const task = currentTask.value
    if (!task) return evaluateBatch([])
    return evaluateBatch(
      task.candidates.map((candidate) => ({
        candidate,
        evaluation: evaluations.value[candidate.id],
      })),
    )
  })

  function persist(): void {
    saveTasks(tasks.value)
  }

  function load(): void {
    if (loaded.value) return
    tasks.value = loadTasks()
    if (tasks.value.length === 0) tasks.value = [demoTask()]
    currentTaskId.value = tasks.value[0].id
    loaded.value = true
    persist()
  }

  function seedDemo(): void {
    const demo = demoTask()
    tasks.value = [demo, ...tasks.value.filter((task) => task.id !== demo.id)]
    currentTaskId.value = demo.id
    persist()
  }

  function createTask(input: CreateTaskInput): SiteTask {
    assertTaskScope(input.city, input.category)
    if (!input.name.trim()) throw new Error('任务名不能为空')
    if (input.candidates.length < 1 || input.candidates.length > 3) {
      throw new Error('候选点数量需为 1–3 个')
    }
    const task: SiteTask = {
      id: makeId('task'),
      name: input.name.trim(),
      city: input.city,
      category: input.category,
      taskType: input.taskType,
      brand: input.brand.trim(),
      createdAt: new Date().toISOString(),
      status: 'routed',
      candidates: input.candidates.map((candidate) => buildCandidate(candidate, input.taskType)),
    }
    tasks.value = [task, ...tasks.value]
    currentTaskId.value = task.id
    persist()
    return task
  }

  function updateCandidateCost(
    taskId: string,
    candidateId: string,
    input: { rent: number | null; area: number | null; leaseYears: number | null },
  ): void {
    const task = tasks.value.find((item) => item.id === taskId)
    const candidate = task?.candidates.find((item) => item.id === candidateId)
    if (!task || !candidate) throw new Error('任务或候选点不存在')
    const cost = validateCost(input)
    if (!cost.ok) throw new Error(cost.errors.map((item) => item.message).join('；'))
    candidate.rent = cost.values.rent
    candidate.area = cost.values.area
    candidate.leaseYears = cost.values.leaseYears
    task.status = 'ready'
    persist()
  }

  async function collect(taskId: string, candidateId: string): Promise<CollectResult> {
    const task = tasks.value.find((item) => item.id === taskId)
    const candidate = task?.candidates.find((item) => item.id === candidateId)
    if (!task || !candidate) throw new Error('任务或候选点不存在')
    if (dataMode.value === 'demo') {
      return { steps: candidate.steps, calls: 0, notes: ['演示模式不发起网络请求'], budgetExceeded: false }
    }
    task.status = 'collecting'
    persist()
    const result = await collectLive(candidate, task.taskType, task.category, { budgetPerSite: 8 })
    task.candidates = task.candidates.map((item) =>
      item.id === candidateId ? { ...item, steps: result.steps } : item,
    )
    task.status = 'ready'
    persist()
    return result
  }

  function selectTask(taskId: string): void {
    if (tasks.value.some((task) => task.id === taskId)) currentTaskId.value = taskId
  }

  function resetAll(): void {
    tasks.value = [demoTask()]
    currentTaskId.value = tasks.value[0].id
    persist()
  }

  return {
    tasks,
    currentTaskId,
    dataMode,
    loaded,
    currentTask,
    evaluations,
    batch,
    load,
    seedDemo,
    createTask,
    updateCandidateCost,
    collect,
    selectTask,
    resetAll,
    persist,
  }
})
