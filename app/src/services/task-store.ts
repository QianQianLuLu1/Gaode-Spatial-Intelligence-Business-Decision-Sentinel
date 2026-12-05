import { z } from 'zod'
import type { Category, CityCode, SiteTask, TaskType } from '@/domain/site/types'

const STORAGE_KEY = 'site-workbench.v1'
const DB_VERSION = 1

const evidenceSchema = z.object({
  id: z.string(),
  stepId: z.string(),
  source: z.string(),
  tool: z.string(),
  label: z.string(),
  asOf: z.string().nullable(),
  dataMode: z.enum(['realtime', 'cached', 'frozen-sample', 'unreachable']),
  proxy: z.boolean(),
  geometry: z
    .object({ type: z.enum(['Point', 'LineString', 'Polygon']), coordinates: z.unknown() })
    .optional(),
  payloadHash: z.string(),
  note: z.string().optional(),
})

const stepSchema = z.object({
  id: z.string(),
  label: z.string(),
  gate: z.enum(['hard', 'soft']),
  status: z.enum(['pass', 'warn', 'fail', 'unknown', 'not_applicable', 'out_of_scope']),
  summary: z.string(),
  evidence: z.array(evidenceSchema),
  blocker: z.string().optional(),
})

const candidateSchema = z.object({
  id: z.string(),
  name: z.string(),
  address: z.string(),
  lngLat: z.tuple([z.number(), z.number()]),
  rent: z.number().nullable(),
  area: z.number().nullable(),
  leaseYears: z.number().nullable(),
  steps: z.array(stepSchema),
})

const taskSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.enum(['changsha']),
  category: z.enum(['coffee', 'tea']),
  taskType: z.enum(['street_new', 'mall_inline']),
  brand: z.string(),
  createdAt: z.string(),
  status: z.enum(['draft', 'routed', 'collecting', 'ready', 'decided', 'archived']),
  candidates: z.array(candidateSchema),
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
}

export interface CreateTaskInput {
  name: string
  city: CityCode
  category: Category
  taskType: TaskType
  brand: string
  candidates: CandidateInput[]
}

export type { SiteTask }
