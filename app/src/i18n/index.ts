import { ref } from 'vue'
import en from './messages/en'
import zh from './messages/zh'

export const SUPPORTED_LOCALES = ['zh', 'en'] as const
export type Locale = (typeof SUPPORTED_LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'zh'
export const LOCALE_STORAGE_KEY = 'sentinel.locale'

export const MESSAGES = { zh, en } as const

/** 存储不可信：只接受白名单值，其余一律回中文。 */
export function normalizeLocale(value: unknown): Locale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value)
    ? (value as Locale)
    : DEFAULT_LOCALE
}

export function readStoredLocale(): Locale {
  try {
    return normalizeLocale(typeof localStorage === 'undefined' ? null : localStorage.getItem(LOCALE_STORAGE_KEY))
  } catch {
    return DEFAULT_LOCALE
  }
}

function applyDocumentLang(locale: Locale): void {
  try {
    if (typeof document !== 'undefined') document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'
  } catch {
    /* 文档环境异常只影响可访问性标注，不影响渲染。 */
  }
}

/** 当前语言是全局唯一状态；翻译本身走纯函数，不需要 i18n 运行时。 */
export const localeState = ref<Locale>(readStoredLocale())

/** 切换语言：先落盘，再更新运行时与 <html lang>；任何一步失败都保留当前可用状态。 */
export function setLocale(next: Locale): Locale {
  const locale = normalizeLocale(next)
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    /* 私密模式 / file:// 可能禁用存储，语言仍应在本次会话生效。 */
  }
  localeState.value = locale
  applyDocumentLang(locale)
  return locale
}

export function initLocale(): Locale {
  const locale = readStoredLocale()
  localeState.value = locale
  applyDocumentLang(locale)
  return locale
}

export function currentLocale(): Locale {
  return normalizeLocale(localeState.value)
}
