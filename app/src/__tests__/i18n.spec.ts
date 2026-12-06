import { beforeEach, describe, expect, it, vi } from 'vitest'
import en from '@/i18n/messages/en'
import zh from '@/i18n/messages/zh'
import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  currentLocale,
  localeState,
  normalizeLocale,
  readStoredLocale,
  setLocale,
} from '@/i18n'
import { translate } from '@/i18n/translate'

function flatten(value: unknown, prefix = ''): Array<[string, string]> {
  if (typeof value === 'string') return [[prefix, value]]
  if (!value || typeof value !== 'object') return []
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  )
}

const zhKeys = flatten(zh)
const enKeys = flatten(en)

describe('i18n foundation', () => {
  beforeEach(() => {
    localStorage.clear()
    setLocale('zh')
  })

  it('zh / en 键集合一致且无空值', () => {
    expect(enKeys.map(([key]) => key).sort()).toEqual(zhKeys.map(([key]) => key).sort())
    expect(zhKeys.every(([, value]) => value.trim().length > 0)).toBe(true)
    expect(enKeys.every(([, value]) => value.trim().length > 0)).toBe(true)
  })

  it('默认中文，非法存储值回落中文', () => {
    expect(DEFAULT_LOCALE).toBe('zh')
    expect(normalizeLocale('xx')).toBe('zh')
    expect(normalizeLocale(null)).toBe('zh')
    localStorage.setItem(LOCALE_STORAGE_KEY, 'xx')
    expect(readStoredLocale()).toBe('zh')
  })

  it('切换英文立即生效、持久化并更新 html lang', () => {
    expect(setLocale('en')).toBe('en')
    expect(currentLocale()).toBe('en')
    expect(localeState.value).toBe('en')
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(translate('zh', 'app.title')).toBe('选址工作台')
    expect(translate('en', 'app.title')).toBe('Site Selection Workbench')

    setLocale('zh')
    expect(document.documentElement.lang).toBe('zh-CN')
  })

  it('插值保留未知占位符，缺键回退键名', () => {
    expect(translate('en', 'taskList.candidates', { count: 3 })).toBe('3 candidates')
    expect(translate('en', 'taskList.candidates', {})).toBe('{count} candidates')
    expect(translate('en', 'missing.key')).toBe('missing.key')
  })

  it('localStorage 不可写时仍然切语言，不抛异常', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect(() => setLocale('en')).not.toThrow()
    expect(currentLocale()).toBe('en')
    spy.mockRestore()
  })
})
