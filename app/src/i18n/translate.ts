import { MESSAGES, normalizeLocale, type Locale } from './index'

type Params = Record<string, string | number>

function lookup(tree: unknown, key: string): string | undefined {
  const parts = key.split('.')
  let node: unknown = tree
  for (const part of parts) {
    if (!node || typeof node !== 'object' || !(part in node)) return undefined
    node = (node as Record<string, unknown>)[part]
  }
  return typeof node === 'string' ? node : undefined
}

function interpolate(template: string, params: Params): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  )
}

/**
 * 域层纯函数：不依赖组件实例，也能按指定语言生成摘要。
 * 缺英文键回中文，再缺回键名；绝不返回 undefined 让 UI 出现空洞。
 */
export function translate(locale: Locale | string, key: string, params: Params = {}): string {
  const lang = normalizeLocale(locale)
  const template = lookup(MESSAGES[lang], key) ?? lookup(MESSAGES.zh, key) ?? key
  return interpolate(template, params)
}

/** 一次性生成中英两份，供采集与判定同时落库，避免切语言后重新请求。 */
export function dual(key: string, params: Params = {}): { zh: string; en: string } {
  return { zh: translate('zh', key, params), en: translate('en', key, params) }
}
