export type CityCode = 'changsha'
export type Category = 'coffee' | 'tea'
export type TaskType = 'street_new' | 'mall_inline'

export type StepId =
  | 'anchor'
  | 'trade_area'
  | 'mall_parent'
  | 'floor_entrance'
  | 'competition'
  | 'access'
  | 'climate'
  | 'cost'
  | 'conclusion'

export type StepStatus = 'pass' | 'warn' | 'fail' | 'unknown' | 'not_applicable' | 'out_of_scope'
export type GateKind = 'hard' | 'soft'
export type DataMode = 'realtime' | 'cached' | 'frozen-sample' | 'unreachable'
export type Verdict = 'go' | 'supplement' | 'drop'
export type Confidence = 'high' | 'medium' | 'low'

export interface EvidenceGeometry {
  type: 'Point' | 'LineString' | 'Polygon'
  coordinates: unknown
}

export interface Evidence {
  id: string
  stepId: StepId
  source: string
  tool: string
  label: string
  asOf: string | null
  dataMode: DataMode
  proxy: boolean
  geometry?: EvidenceGeometry
  payloadHash: string
  note?: string
}

export interface StepResult {
  id: StepId
  label: string
  gate: GateKind
  status: StepStatus
  summary: string
  evidence: Evidence[]
  blocker?: string
}

export interface CandidateSite {
  id: string
  name: string
  address: string
  lngLat: [number, number]
  rent: number | null
  area: number | null
  leaseYears: number | null
  steps: StepResult[]
}

export type TaskStatus = 'draft' | 'routed' | 'collecting' | 'ready' | 'decided' | 'archived'

export interface SiteTask {
  id: string
  name: string
  city: CityCode
  category: Category
  taskType: TaskType
  brand: string
  createdAt: string
  status: TaskStatus
  candidates: CandidateSite[]
}

export interface SiteEvaluation {
  verdict: Verdict
  confidence: Confidence
  coverage: number
  proxyRatio: number
  blockers: StepId[]
  missing: StepId[]
  conditions: string[]
  headline: string
}

export type BatchKind = 'portfolio' | 'batch_invalid' | 'batch_supplement' | 'batch_insufficient' | 'mixed'

export interface BatchOutcome {
  kind: BatchKind
  headline: string
  detail: string
  ranked?: Array<{ id: string; name: string; score: number }>
}

export interface ReportSection {
  title: string
  paragraphs: string[]
}

export interface ReportModel {
  reportVersion: string
  generatedAt: string
  taskName: string
  cityLabel: string
  categoryLabel: string
  taskTypeLabel: string
  dataModeSummary: Record<DataMode, number>
  sections: ReportSection[]
  demoWatermark: boolean
}
