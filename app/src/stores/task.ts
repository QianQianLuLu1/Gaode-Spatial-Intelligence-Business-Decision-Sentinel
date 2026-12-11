import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { evaluateBatch } from '@/domain/site/batch'
import { validateCost } from '@/domain/site/cost'
import { CITY_LABEL, MALL_LIMITS, SITE_BUDGET } from '@/domain/site/constants'
import { demoTask, normalizeDemoClock, normalizeDemoLocale } from '@/domain/site/fixtures'
import { evaluateTask } from '@/domain/site/task-clock'
import { assertTaskScope } from '@/domain/site/route-task'
import { routeTask } from '@/domain/site/route-task'
import type { CandidateSite, LocaleLike, SiteEvaluation, SiteTask } from '@/domain/site/types'
import { currentLocale } from '@/i18n'
import { translate } from '@/i18n/translate'
import { collectLive, type CollectResult } from '@/services/collect'
import {
  loadTasks,
  makeId,
  normalizeUnroutedInputs,
  saveTasks,
  type CandidateInput,
  type CreateTaskInput,
} from '@/services/task-store'

export class TaskStateError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TaskStateError'
  }
}

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/

function locale(): LocaleLike {
  return currentLocale()
}

function tt(key: string, params: Record<string, string | number> = {}): string {
  return translate(locale(), key, params)
}

function mallField(value: string | undefined, label: string, max: number, lang: LocaleLike): string {
  const text = (value ?? '').trim()
  if (text.length > max) throw new Error(translate(lang, 'domain.store.mallMax', { label, max }))
  if (CONTROL_CHARS.test(text)) throw new Error(translate(lang, 'domain.store.mallControl', { label }))
  return text
}

function buildCandidate(
  input: CandidateInput,
  taskType: SiteTask['taskType'],
  lang: LocaleLike,
  index: number,
): CandidateSite {
  if (!Number.isFinite(input.lng) || !Number.isFinite(input.lat)) {
    throw new Error(tt('domain.store.coordInvalid', { name: input.name }))
  }
  if (input.lng < -180 || input.lng > 180 || input.lat < -90 || input.lat > 90) {
    throw new Error(tt('domain.store.coordOut', { name: input.name }))
  }
  const cost = validateCost({
    rent: input.rent ?? null,
    area: input.area ?? null,
    leaseYears: input.leaseYears ?? null,
  }, lang)
  if (!cost.ok) throw new Error(cost.errors.map((item) => item.message).join(translate(lang, 'domain.semicolon')))

  const name = input.name.trim() || translate(lang, 'form.candidateDefault', { index: index + 1 })
  return {
    id: makeId('site'),
    name,
    nameEn: input.name.trim() || translate('en', 'form.candidateDefault', { index: index + 1 }),
    address: input.address.trim(),
    addressEn: input.address.trim(),
    lngLat: [input.lng, input.lat],
    rent: cost.values.rent,
    area: cost.values.area,
    leaseYears: cost.values.leaseYears,
    mallName: mallField(input.mallName, translate(lang, 'domain.store.mallName'), MALL_LIMITS.mallName, lang),
    floor: mallField(input.floor, translate(lang, 'domain.store.floor'), MALL_LIMITS.floor, lang),
    entrance: mallField(input.entrance, translate(lang, 'domain.store.entrance'), MALL_LIMITS.entrance, lang),
    steps: routeTask(taskType),
  }
}

export const useTaskStore = defineStore('task', () => {
  const tasks = ref<SiteTask[]>([])
  const currentTaskId = ref('')
  const dataSourceMode = ref<'live' | 'demo'>('live')
  const loaded = ref(false)

  const currentTask = computed(() => tasks.value.find((task) => task.id === currentTaskId.value) ?? null)

  const evaluations = computed<Record<string, SiteEvaluation>>(() => {
    const task = currentTask.value
    if (!task) return {}
    return evaluateTask(task)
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
    tasks.value = loadTasks().map(normalizeDemoClock).map(normalizeDemoLocale)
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
    if (!input.name.trim()) throw new Error(tt('domain.store.nameRequired'))
    if (input.candidates.length < 1 || input.candidates.length > 3) {
      throw new Error(tt('domain.store.candidateCount'))
    }
    const task: SiteTask = {
      id: makeId('task'),
      name: input.name.trim(),
      nameEn: input.name.trim(),
      city: input.city,
      category: input.category,
      taskType: input.taskType,
      brand: input.brand.trim(),
      createdAt: new Date().toISOString(),
      status: input.saveAsDraft ? 'draft' : 'routed',
      candidates: input.candidates.map((candidate, index) => buildCandidate(candidate, input.taskType, locale(), index)),
      unroutedInputs: normalizeUnroutedInputs(input.unroutedInputs),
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
    if (!task || !candidate) throw new Error(tt('domain.store.taskMissing'))
    if (task.status === 'collecting') throw new TaskStateError(tt('domain.store.collectingCost'))
    if (task.status === 'decided' || task.status === 'archived') {
      throw new TaskStateError(tt('domain.store.decidedCost'))
    }
    const cost = validateCost(input, locale())
    if (!cost.ok) throw new Error(cost.errors.map((item) => item.message).join(translate(locale(), 'domain.semicolon')))
    candidate.rent = cost.values.rent
    candidate.area = cost.values.area
    candidate.leaseYears = cost.values.leaseYears
    task.status = 'ready'
    persist()
  }

  async function collect(
    taskId: string,
    candidateId: string,
    onProgress?: (info: { calls: number; budget: number }) => void,
  ): Promise<CollectResult> {
    const task = tasks.value.find((item) => item.id === taskId)
    const candidate = task?.candidates.find((item) => item.id === candidateId)
    if (!task || !candidate) throw new Error(tt('domain.store.taskMissing'))
    if (dataSourceMode.value === 'demo') {
      return {
        steps: candidate.steps,
        calls: 0,
        notes: [translate('zh', 'domain.store.demoNoRequest')],
        notesEn: [translate('en', 'domain.store.demoNoRequest')],
        budgetExceeded: false,
      }
    }
    if (task.status === 'collecting') throw new TaskStateError(tt('domain.store.collecting'))
    if (task.status === 'decided') throw new TaskStateError(tt('domain.store.decidedCollect'))
    if (task.status === 'archived') throw new TaskStateError(tt('domain.store.archivedCollect'))
    const previous = task.status
    task.status = 'collecting'
    persist()
    try {
      const result = await collectLive(candidate, task.taskType, task.category, {
        budgetPerSite: SITE_BUDGET,
        /* 城市是任务参数：不把「长沙」写死进采集链，换城市只改任务数据。 */
        city: CITY_LABEL[task.city],
        onProgress,
      })
      task.candidates = task.candidates.map((item) =>
        item.id === candidateId ? { ...item, steps: result.steps } : item,
      )
      task.status = 'ready'
      persist()
      return result
    } catch (err) {
      task.status = previous
      persist()
      throw err
    }
  }

  function markDecided(taskId: string): void {
    const task = tasks.value.find((item) => item.id === taskId)
    if (!task) throw new TaskStateError(tt('domain.store.taskNotFound'))
    if (task.status !== 'ready') throw new TaskStateError(tt('domain.store.onlyReadyDecide'))
    task.status = 'decided'
    persist()
  }

  function archiveTask(taskId: string): void {
    const task = tasks.value.find((item) => item.id === taskId)
    if (!task) throw new TaskStateError(tt('domain.store.taskNotFound'))
    if (task.status !== 'decided') throw new TaskStateError(tt('domain.store.onlyDecidedArchive'))
    task.status = 'archived'
    persist()
  }

  function selectTask(taskId: string): void {
    if (tasks.value.some((task) => task.id === taskId)) currentTaskId.value = taskId
  }

  /**
   * POI 检索回灌：把一个检中点位提升为候选（≤3）。
   * 只做“加候选 + 走既有 routeTask 生成步骤 + 落盘”，不写任何判定逻辑；
   * 已有 uid 时拒绝重复提升，避免同一点被连点两次变成两个候选。
   */
  function promotePoiToCandidate(
    taskId: string,
    poi: { name: string; address?: string; lngLat: [number, number]; uid?: string },
  ): string {
    const task = tasks.value.find((item) => item.id === taskId)
    if (!task) throw new TaskStateError(tt('domain.store.taskNotFound'))
    if (task.status === 'archived' || task.status === 'decided') {
      throw new TaskStateError(tt('domain.store.decidedCollect'))
    }
    const uid = (poi.uid ?? '').trim()
    if (uid && task.candidates.some((candidate) => candidate.poiUid === uid)) {
      throw new TaskStateError(tt('domain.store.poiDuplicate'))
    }
    if (task.candidates.length >= 3) throw new TaskStateError(tt('domain.store.candidateLimit'))
    const candidate = buildCandidate(
      {
        name: poi.name,
        address: poi.address ?? '',
        lng: poi.lngLat[0],
        lat: poi.lngLat[1],
      },
      task.taskType,
      locale(),
      task.candidates.length,
    )
    if (uid) candidate.poiUid = uid
    task.candidates = [...task.candidates, candidate]
    if (task.status === 'draft') task.status = 'routed'
    currentTaskId.value = task.id
    persist()
    return candidate.id
  }

  function resetAll(): void {
    tasks.value = [demoTask()]
    currentTaskId.value = tasks.value[0].id
    persist()
  }

  return {
    tasks,
    currentTaskId,
    dataSourceMode,
    loaded,
    currentTask,
    evaluations,
    batch,
    load,
    seedDemo,
    createTask,
    updateCandidateCost,
    collect,
    markDecided,
    archiveTask,
    selectTask,
    promotePoiToCandidate,
    resetAll,
    persist,
  }
})
