import { CATEGORY_SCOPE, CITY_SCOPE, STEP_GATE, STEP_LABEL, STEP_TABLE } from './constants'
import type { Category, CityCode, StepResult, TaskType } from './types'

export class OutOfScopeError extends Error {
  readonly code = 'out_of_scope'

  constructor(message: string) {
    super(message)
    this.name = 'OutOfScopeError'
  }
}

export function assertTaskScope(city: CityCode, category: Category): void {
  if (!CITY_SCOPE.includes(city)) {
    throw new OutOfScopeError(`城市「${city}」不在 MVP 范围（仅长沙）`)
  }
  if (!CATEGORY_SCOPE.includes(category)) {
    throw new OutOfScopeError(`品类「${category}」不在 MVP 范围（仅咖啡/茶饮）`)
  }
}

/**
 * 路由式步骤：任务类型 + 输入画像决定步骤，不写死六步。
 * 返回的是待采集骨架；证据与状态由 collect/evaluate 填充。
 */
export function routeTask(taskType: TaskType): StepResult[] {
  const ids = STEP_TABLE[taskType]
  if (!ids) throw new OutOfScopeError(`任务类型「${taskType}」不在 MVP 范围`)

  return ids.map((id) => ({
    id,
    label: STEP_LABEL[id],
    gate: STEP_GATE[id],
    status: id === 'conclusion' ? 'not_applicable' : 'unknown',
    summary:
      id === 'cost'
        ? '等待录入租金、面积与租期'
        : id === 'conclusion'
          ? '待前置步骤完成后生成'
          : '待采集',
    evidence: [],
  }))
}
