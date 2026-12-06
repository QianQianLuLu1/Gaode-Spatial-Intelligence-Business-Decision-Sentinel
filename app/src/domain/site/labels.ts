import type { Locale } from '@/i18n'
import { translate } from '@/i18n/translate'
import type {
  Category,
  CityCode,
  DataMode,
  StepId,
  StepStatus,
  TaskStatus,
  TaskType,
  Verdict,
} from './types'

/** 字段级回退：英文缺失一律回中文，避免切换语言后出现空串。 */
export function pick(zh: string | null | undefined, en: string | null | undefined, locale: Locale): string {
  if (locale === 'en' && en && en.trim()) return en
  return zh ?? ''
}

export function cityLabel(id: CityCode, locale: Locale = 'zh'): string {
  return translate(locale, `domain.city.${id}`)
}

export function categoryLabel(id: Category, locale: Locale = 'zh'): string {
  return translate(locale, `domain.category.${id}`)
}

export function taskTypeLabel(id: TaskType, locale: Locale = 'zh'): string {
  return translate(locale, `domain.taskType.${id}`)
}

export function stepLabel(id: StepId, locale: Locale = 'zh'): string {
  return translate(locale, `domain.step.${id}`)
}

export function statusLabel(id: StepStatus, locale: Locale = 'zh'): string {
  return translate(locale, `domain.status.${id}`)
}

export function taskStatusLabel(id: TaskStatus, locale: Locale = 'zh'): string {
  return translate(locale, `domain.taskStatus.${id}`)
}

export function verdictLabel(id: Verdict, locale: Locale = 'zh'): string {
  return translate(locale, `domain.verdict.${id}`)
}

export function verdictShort(id: Verdict, locale: Locale = 'zh'): string {
  return translate(locale, `domain.verdictShort.${id}`)
}

export function dataModeLabel(id: DataMode, locale: Locale = 'zh'): string {
  return translate(locale, `domain.dataMode.${id}`)
}

export function confidenceLabel(id: 'high' | 'medium' | 'low', locale: Locale = 'zh'): string {
  return translate(locale, `domain.confidence.${id}`)
}

/** 步骤列表：中文顿号、英文逗号，由消息字典统一。 */
export function joinSteps(ids: StepId[], locale: Locale = 'zh'): string {
  const sep = translate(locale, 'domain.listSeparator')
  return ids.map((id) => stepLabel(id, locale)).join(sep)
}

export function stepTextOf(steps: Array<{ id: StepId; label?: string; labelEn?: string }>, locale: Locale = 'zh'): string {
  const sep = translate(locale, 'domain.listSeparator')
  return steps
    .map((step) => pick(step.label, step.labelEn, locale) || stepLabel(step.id, locale))
    .join(sep)
}
