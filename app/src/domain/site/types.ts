export type CityCode = 'changsha'
export type Category = 'coffee' | 'tea'
export type TaskType = 'street_new' | 'mall_inline'
export type LocaleLike = 'zh' | 'en'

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

/**
 * 周边检索返回的 POI 摘要：业态图表与热力图的唯一数据源。
 * 只存展示与统计所需字段（名称/高德分类/GCJ-02 坐标），不存原始响应；
 * 数量与判定口径一致（poiCount 即 pois.length，受单页 20 条上限约束）。
 */
export interface EvidencePoi {
  name: string
  /** 高德分类串，如「餐饮服务;咖啡厅;星巴克」，一级分类取分号前段。 */
  type: string
  lngLat: [number, number]
  /** 高德 POI id，用于与 PlaceSearch 结果按 uid 去重；缺失时留空，不伪造。 */
  uid?: string
  /** 该条事实的来源通道（rest / placesearch），只作溯源标注，不参与判定。 */
  sources?: string[]
  /* 以下字段只供证据下钻展示（单条 POI 展开），判定链路一律不读。 */
  address?: string
  distanceM?: number
  typecode?: string
  adcode?: string
  tag?: string[]
  tel?: string
  photos?: string[]
  rating?: number
  cost?: number
  openTime?: string
  bizType?: string
}

export interface Evidence {
  id: string
  stepId: StepId
  source: string
  sourceEn?: string
  tool: string
  label: string
  labelEn?: string
  asOf: string | null
  dataMode: DataMode
  proxy: boolean
  geometry?: EvidenceGeometry
  /** 周边检索命中的 POI 摘要（≤20 条，单页上限）；无命中或缺坐标时缺省。 */
  pois?: EvidencePoi[]
  payloadHash: string
  note?: string
  noteEn?: string
}

export interface StepResult {
  id: StepId
  label: string
  labelEn?: string
  gate: GateKind
  status: StepStatus
  summary: string
  summaryEn?: string
  evidence: Evidence[]
  blocker?: string
  blockerEn?: string
  /** 计数类步骤未穷尽（如竞争分页取到上限）：count 是下界，判定层据此降置信。 */
  truncated?: boolean
}

export interface CandidateSite {
  id: string
  name: string
  nameEn?: string
  address: string
  addressEn?: string
  lngLat: [number, number]
  rent: number | null
  area: number | null
  leaseYears: number | null
  /** 商场店必填；街边店留空。空串表示未填写，避免 null 分支。 */
  mallName: string
  floor: string
  entrance: string
  steps: StepResult[]
  /** 由 POI 检索回灌的候选带上游 uid，用于阻止同一点被重复提升；手填候选无此字段。 */
  poiUid?: string
}

export type TaskStatus = 'draft' | 'routed' | 'collecting' | 'ready' | 'decided' | 'archived'

export interface SiteTask {
  id: string
  name: string
  nameEn?: string
  city: CityCode
  category: Category
  taskType: TaskType
  brand: string
  createdAt: string
  /** 判定基准时刻：缺省=实时；演示任务固定为 DEMO_AS_OF，避免新鲜度规则让结论随日期漂移。 */
  asOf?: string
  status: TaskStatus
  candidates: CandidateSite[]
  /** 客户提供但未进入自动路由的输入，只进报告第五段，不参与判定。 */
  unroutedInputs: string[]
}

export interface SiteEvaluation {
  verdict: Verdict
  confidence: Confidence
  coverage: number
  proxyRatio: number
  blockers: StepId[]
  missing: StepId[]
  conditions: string[]
  conditionsEn?: string[]
  headline: string
  headlineEn?: string
}

export type BatchKind = 'portfolio' | 'batch_invalid' | 'batch_supplement' | 'batch_insufficient' | 'mixed'

export interface BatchOutcome {
  kind: BatchKind
  headline: string
  headlineEn?: string
  detail: string
  detailEn?: string
  ranked?: Array<{ id: string; name: string; nameEn?: string; score: number }>
}

export interface ReportChip {
  /** 展示名：已按当前语言取证据标签；有 POI 名时中文界面优先显示店名。 */
  label: string
  /** 证据标签的英文原文，供界面按语言切换时复用。 */
  labelEn?: string
  evidenceId: string
  /** 第三方专有名词（店名）保留源语言：仅中文界面展示，不机翻。 */
  poi?: string
}

export interface ReportSection {
  title: string
  paragraphs: string[]
  /** 该段可回指的证据 id（P1-4 锚定用）；只作跳转索引，不改段落文字与判定。 */
  evidenceIds?: string[]
  /** 该段证据里最弱的一档数据模式；该段没有证据时缺省。 */
  dataMode?: DataMode
  /** 该段证据中最新的取数时刻；无证据或缺时间戳时缺省（不补当前时间）。 */
  asOf?: string | null
  /** 可供点击的 chip：展示名与锚点分离，编号变了 chip 也跟着走。 */
  chips?: ReportChip[]
}

export interface ReportModel {
  reportVersion: string
  generatedAt: string
  /** 当前报告语言；旧调用缺省按中文，保持 PDF 模板兼容。 */
  locale?: 'zh' | 'en'
  taskName: string
  cityLabel: string
  categoryLabel: string
  taskTypeLabel: string
  dataModeSummary: Record<DataMode, number>
  sections: ReportSection[]
  demoWatermark: boolean
}
