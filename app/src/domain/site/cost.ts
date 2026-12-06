import { COST_LIMITS } from './constants'
import { translate } from '@/i18n/translate'
import type { LocaleLike } from './types'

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

const UNIT_KEYS: Record<CostField, string> = {
  rent: 'domain.cost.unitRent',
  area: 'domain.cost.unitArea',
  leaseYears: 'domain.cost.unitYears',
}

function fieldLabel(field: CostField, locale: LocaleLike): string {
  return translate(locale, `domain.cost.${field}`)
}

function parseField(
  raw: CostRaw,
  field: CostField,
  locale: LocaleLike,
): { value: number | null; missing: boolean; error?: string } {
  const limits = COST_LIMITS[field]
  const label = fieldLabel(field, locale)
  if (raw === null || raw === undefined) return { value: null, missing: true }
  const text = typeof raw === 'string' ? raw.replace(/[,，\s]/g, '') : raw
  if (text === '') return { value: null, missing: true }
  const value = typeof text === 'number' ? text : Number(text)
  if (!Number.isFinite(value)) {
    return { value: null, missing: false, error: translate(locale, 'domain.cost.mustNumber', { field: label }) }
  }
  if (value < limits.min || value > limits.max) {
    return {
      value: null,
      missing: false,
      error: translate(locale, 'domain.cost.range', {
        field: label,
        min: limits.min,
        max: limits.max,
        unit: translate(locale, UNIT_KEYS[field]),
      }),
    }
  }
  if (limits.integer && !Number.isInteger(value)) {
    return { value: null, missing: false, error: translate(locale, 'domain.cost.integer', { field: label }) }
  }
  return { value, missing: false }
}

/** 缺失不是错误：进入「补证」；非法值才是错误。 */
export function validateCost(input: CostInput, locale: LocaleLike = 'zh'): CostResult {
  const values: CostValues = { rent: null, area: null, leaseYears: null }
  const missing: CostField[] = []
  const errors: CostIssue[] = []

  for (const field of Object.keys(COST_LIMITS) as CostField[]) {
    const parsed = parseField(input[field], field, locale)
    values[field] = parsed.value
    if (parsed.missing) missing.push(field)
    if (parsed.error) errors.push({ field, message: parsed.error })
  }

  return { ok: errors.length === 0, values, missing, errors }
}
