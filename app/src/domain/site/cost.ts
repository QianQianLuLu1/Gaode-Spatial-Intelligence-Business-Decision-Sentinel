import { COST_LIMITS } from './constants'

export type CostField = keyof typeof COST_LIMITS
export type CostRaw = number | string | null | undefined

export interface CostInput {
  rent: CostRaw
  area: CostRaw
  leaseYears: CostRaw
}

export interface CostValues {
  rent: number | null
  area: number | null
  leaseYears: number | null
}

export interface CostIssue {
  field: CostField
  message: string
}

export interface CostResult {
  ok: boolean
  values: CostValues
  missing: CostField[]
  errors: CostIssue[]
}

const FIELD_LABEL: Record<CostField, string> = {
  rent: '租金',
  area: '面积',
  leaseYears: '租期',
}

function parseField(raw: CostRaw, field: CostField): { value: number | null; missing: boolean; error?: string } {
  const limits = COST_LIMITS[field]
  if (raw === null || raw === undefined) return { value: null, missing: true }
  const text = typeof raw === 'string' ? raw.replace(/[,，\s]/g, '') : raw
  if (text === '') return { value: null, missing: true }
  const value = typeof text === 'number' ? text : Number(text)
  if (!Number.isFinite(value)) return { value: null, missing: false, error: `${FIELD_LABEL[field]}必须是数字` }
  if (value < limits.min || value > limits.max) {
    return {
      value: null,
      missing: false,
      error: `${FIELD_LABEL[field]}需在 ${limits.min}–${limits.max} ${limits.unit}`,
    }
  }
  if (limits.integer && !Number.isInteger(value)) {
    return { value: null, missing: false, error: `${FIELD_LABEL[field]}必须是整数` }
  }
  return { value, missing: false }
}

/** 缺失不是错误：进入「补证」；非法值才是错误。 */
export function validateCost(input: CostInput): CostResult {
  const values: CostValues = { rent: null, area: null, leaseYears: null }
  const missing: CostField[] = []
  const errors: CostIssue[] = []

  for (const field of Object.keys(COST_LIMITS) as CostField[]) {
    const parsed = parseField(input[field], field)
    values[field] = parsed.value
    if (parsed.missing) missing.push(field)
    if (parsed.error) errors.push({ field, message: parsed.error })
  }

  return { ok: errors.length === 0, values, missing, errors }
}
