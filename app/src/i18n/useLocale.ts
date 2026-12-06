import { computed } from 'vue'
import { localeState, setLocale, type Locale } from './index'
import { translate } from './translate'

/**
 * 直接读全局语言状态：不依赖组件注入，单测 mount 组件也能工作。
 */
export function useLocale() {
  const locale = computed(() => localeState.value as Locale)

  return {
    locale,
    t: (key: string, params?: Record<string, string | number>) =>
      params ? translate(locale.value, key, params) : translate(locale.value, key),
    setLocale,
    isEnglish: computed(() => locale.value === 'en'),
  }
}
