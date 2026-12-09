import type { DataMode, Evidence, StepResult } from './types'

const DATA_MODES: readonly DataMode[] = ['realtime', 'cached', 'frozen-sample', 'unreachable']

const REQUIRED: Array<keyof Evidence> = ['source', 'tool', 'asOf', 'dataMode', 'proxy', 'payloadHash']

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
  return `{${entries.join(',')}}`
}

/** FNV-1a 32 位：完整性校验，不是安全签名。 */
export function hashPayload(payload: unknown): string {
  const text = typeof payload === 'string' ? payload : stableStringify(payload)
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return `h-${hash.toString(16).padStart(8, '0')}`
}

export function isValidEvidence(value: Evidence): boolean {
  for (const key of REQUIRED) {
    const field = value[key]
    if (field === null || field === undefined || field === '') return false
  }
  if (!DATA_MODES.includes(value.dataMode)) return false
  if (typeof value.proxy !== 'boolean') return false
  if (typeof value.asOf !== 'string' || Number.isNaN(Date.parse(value.asOf))) return false
  return true
}

function validEvidence(steps: StepResult[]): Evidence[] {
  return steps.flatMap((step) => step.evidence).filter(isValidEvidence)
}

/** 硬门槛中「有直接证据且状态为 pass/warn」的比例。 */
export function evidenceCoverage(steps: StepResult[]): number {
  const hard = steps.filter((step) => step.gate === 'hard')
  if (hard.length === 0) return 0
  const covered = hard.filter(
    (step) =>
      (step.status === 'pass' || step.status === 'warn') &&
      step.evidence.some((ev) => isValidEvidence(ev) && !ev.proxy),
  )
  return covered.length / hard.length
}

export function proxyRatio(steps: StepResult[]): number {
  const all = validEvidence(steps)
  if (all.length === 0) return 0
  return all.filter((ev) => ev.proxy).length / all.length
}

export function newestAsOf(steps: StepResult[]): string | null {
  const times = validEvidence(steps)
    .map((ev) => Date.parse(ev.asOf as string))
    .filter((n) => Number.isFinite(n))
  if (times.length === 0) return null
  return new Date(Math.max(...times)).toISOString()
}

export function countDataModes(steps: StepResult[]): Record<DataMode, number> {
  const out: Record<DataMode, number> = {
    realtime: 0,
    cached: 0,
    'frozen-sample': 0,
    unreachable: 0,
  }
  for (const ev of validEvidence(steps)) out[ev.dataMode] += 1
  return out
}

/** 越靠前越「不当成实时」：混合口径时按最弱的一档展示，避免把冻结样例说成实时。 */
const MODE_WEAKNESS: readonly DataMode[] = ['frozen-sample', 'unreachable', 'cached', 'realtime']

/** 候选级单一来源口径：取存在的模式里最弱的一档；无有效证据返回 null（界面显示「模式未知」）。 */
export function dominantMode(steps: StepResult[]): DataMode | null {
  const counts = countDataModes(steps)
  for (const mode of MODE_WEAKNESS) {
    if (counts[mode] > 0) return mode
  }
  return null
}
