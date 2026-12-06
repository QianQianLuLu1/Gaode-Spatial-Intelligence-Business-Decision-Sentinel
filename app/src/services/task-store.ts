import { z } from 'zod'
import { MALL_LIMITS, UNROUTED_LIMITS } from '@/domain/site/constants'
import type { Category, CityCode, SiteTask, TaskType } from '@/domain/site/types'

const STORAGE_KEY = 'site-workbench.v1'
const DB_VERSION = 1

const evidenceSchema = z.object({
  id: z.string(),
  stepId: z.string(),
  source: z.string(),
  sourceEn: z.string().optional(),
  tool: z.string(),
  label: z.string(),
  labelEn: z.string().optional(),
  asOf: z.string().nullable(),
  dataMode: z.enum(['realtime', 'cached', 'frozen-sample', 'unreachable']),
  proxy: z.boolean(),
  geometry: z
    .object({ type: z.enum(['Point', 'LineString', 'Polygon']), coordinates: z.unknown() })
    .optional(),
  payloadHash: z.string(),
  note: z.string().optional(),
  noteEn: z.string().optional(),
})

const stepSchema = z.object({
  id: z.string(),
  label: z.string(),
  labelEn: z.string().optional(),
  gate: z.enum(['hard', 'soft']),
  status: z.enum(['pass', 'warn', 'fail', 'unknown', 'not_applicable', 'out_of_scope']),
  summary: z.string(),
  summaryEn: z.string().optional(),
  evidence: z.array(evidenceSchema),
  blocker: z.string().optional(),
  blockerEn: z.string().optional(),
})

const candidateSchema = z.object({
  id: z.string(),
  name: z.string(),
  nameEn: z.string().optional(),
  address: z.string(),
  addressEn: z.string().optional(),
  lngLat: z.tuple([z.number(), z.number()]),
  rent: z.number().nullable(),
  area: z.number().nullable(),
  leaseYears: z.number().nullable(),
  mallName: z.string().max(MALL_LIMITS.mallName).default(''),
  floor: z.string().max(MALL_LIMITS.floor).default(''),
  entrance: z.string().max(MALL_LIMITS.entrance).default(''),
  steps: z.array(stepSchema),
})

const taskSchema = z.object({
  id: z.string(),
  name: z.string(),
  nameEn: z.string().optional(),
  city: z.enum(['changsha']),
  category: z.enum(['coffee', 'tea']),
  taskType: z.enum(['street_new', 'mall_inline']),
  brand: z.string(),
  createdAt: z.string(),
  asOf: z.string().optional(),
  status: z.enum(['draft', 'routed', 'collecting', 'ready', 'decided', 'archived']),
  candidates: z.array(candidateSchema),
  unroutedInputs: z.array(z.string().max(UNROUTED_LIMITS.maxLength)).default([]),
})

const dbSchema = z.object({
  version: z.literal(DB_VERSION),
  tasks: z.array(taskSchema),
})

export class StorageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'StorageError'
  }
}

/** 读取失败（无数据、坏 JSON、schema 不匹配）一律回退空库，不把坏数据带进判定。 */
export function loadTasks(): SiteTask[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = dbSchema.safeParse(JSON.parse(raw))
    if (!parsed.success) return []
    return parsed.data.tasks as SiteTask[]
  } catch {
    return []
  }
}

export function saveTasks(tasks: SiteTask[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: DB_VERSION, tasks }))
  } catch (err) {
    throw new StorageError(err instanceof Error ? err.message : '本地存储失败')
  }
}

export function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`
  }
  return `${prefix}-${Date.now().toString(36)}`
}

export interface CandidateInput {
  name: string
  address: string
  lng: number
  lat: number
  rent?: number | null
  area?: number | null
  leaseYears?: number | null
  mallName?: string
  floor?: string
  entrance?: string
}

export interface CreateTaskInput {
  name: string
  city: CityCode
  category: Category
  taskType: TaskType
  brand: string
  candidates: CandidateInput[]
  unroutedInputs?: string[]
  saveAsDraft?: boolean
}

/** 按行输入只做清洗、去重与上限校验，不做语义改写；超限抛错而不是静默截断。 */
export function normalizeUnroutedInputs(input: string[] = []): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of input) {
    const text = item.trim()
    if (!text || seen.has(text)) continue
    if (text.length > UNROUTED_LIMITS.maxLength) {
      throw new Error(`未纳输入单条不能超过 ${UNROUTED_LIMITS.maxLength} 字：${text.slice(0, 20)}…`)
    }
    seen.add(text)
    out.push(text)
  }
  if (out.length > UNROUTED_LIMITS.maxItems) {
    throw new Error(`未纳输入最多 ${UNROUTED_LIMITS.maxItems} 条，当前 ${out.length} 条`)
  }
  return out
}

export type { SiteTask }
