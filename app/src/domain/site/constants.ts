import type {
  Category,
  CityCode,
  DataMode,
  GateKind,
  StepId,
  StepStatus,
  TaskStatus,
  TaskType,
  Verdict,
} from './types'

export const CITY_SCOPE: readonly CityCode[] = ['changsha']
export const CATEGORY_SCOPE: readonly Category[] = ['coffee', 'tea']

export const CITY_LABEL: Record<CityCode, string> = { changsha: '长沙' }
export const CATEGORY_LABEL: Record<Category, string> = { coffee: '咖啡', tea: '茶饮' }
export const TASK_TYPE_LABEL: Record<TaskType, string> = {
  street_new: '街边新店',
  mall_inline: '商场店',
}

export const STEP_LABEL: Record<StepId, string> = {
  anchor: '锚点',
  trade_area: '商圈',
  mall_parent: '父级商场',
  floor_entrance: '楼层/入口',
  competition: '竞争',
  access: '可达',
  climate: '气候',
  cost: '成本',
  conclusion: '结论',
}

export const HARD_STEPS: readonly StepId[] = [
  'anchor',
  'trade_area',
  'mall_parent',
  'floor_entrance',
  'competition',
  'access',
  'climate',
]

export const STEP_TABLE: Record<TaskType, StepId[]> = {
  street_new: ['anchor', 'trade_area', 'competition', 'access', 'climate', 'cost', 'conclusion'],
  mall_inline: [
    'anchor',
    'mall_parent',
    'floor_entrance',
    'competition',
    'access',
    'climate',
    'cost',
    'conclusion',
  ],
}

export const STEP_GATE: Record<StepId, GateKind> = {
  anchor: 'hard',
  trade_area: 'hard',
  mall_parent: 'hard',
  floor_entrance: 'hard',
  competition: 'hard',
  access: 'hard',
  climate: 'hard',
  cost: 'soft',
  conclusion: 'soft',
}

export const COST_LIMITS = {
  rent: { min: 0, max: 200_000, unit: '元/月', integer: false },
  area: { min: 10, max: 2_000, unit: '㎡', integer: false },
  leaseYears: { min: 1, max: 10, unit: '年', integer: true },
} as const

export const MALL_LIMITS = { mallName: 60, floor: 20, entrance: 30 } as const
export const MALL_DISTANCE = { pass: 300, warn: 1_000, searchRadius: 3_000 } as const
export const UNROUTED_LIMITS = { maxItems: 5, maxLength: 120 } as const
/** 单点 10 次：街边/商场正常 8 次，未填商场名最坏 9 次，留 1 次余量。 */
export const SITE_BUDGET = 10

/**
 * 竞争口径：1,000 m 内同类门店数。阈值为实验值（n=3 样本），
 * 改动后必须重跑 `node work/calibrate-thresholds.mjs`。
 */
export const COMPETITION = {
  radius: 1_000,
  pageCap: 20,
  thresholds: { coffee: 12, tea: 10 } as Record<Category, number>,
} as const

/** 商圈口径：`biz_area` 多边形未打通（W2b 探针），先用 1,000 m 代理圆，必须标 proxy。 */
export const TRADE_AREA = { radius: 1_000, proxy: true } as const

/** 可达口径：地铁/枢纽检索半径 800 m。 */
export const ACCESS = { hubRadius: 800 } as const

export const CONFIDENCE_RULES = {
  minCoverage: 0.8,
  maxProxyRatio: 0.2,
  freshnessDays: 7,
} as const

export const STATUS_LABEL: Record<StepStatus, string> = {
  pass: '通过',
  warn: '有条件',
  fail: '不通过',
  unknown: '待补证',
  not_applicable: '不适用',
  out_of_scope: '超出范围',
}

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  draft: '草稿',
  routed: '待采集',
  collecting: '采集中',
  ready: '待判定',
  decided: '已决策',
  archived: '已归档',
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  go: '可进入谈判',
  supplement: '补证',
  drop: '放弃',
}

export const DATA_MODE_LABEL: Record<DataMode, string> = {
  realtime: '实时',
  cached: '缓存',
  'frozen-sample': '冻结样例',
  unreachable: '不可达',
}

export const DEMO_AS_OF = '2026-12-03T17:25:57.226Z'
