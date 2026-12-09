/**
 * 证据时间展示：`MM-DD HH:mm`（本地时区）。
 *
 * 为什么单独抽纯函数：报告、徽标、图例三处都要显示采集时间，
 * 各自 `new Date().toLocaleString()` 会出现「有的带年份、有的带秒」的口径漂移。
 * 不可解析一律返回 null，由调用方显示「时间未知」，绝不伪造当前时间。
 */
export function formatShortTime(iso: string | null | undefined): string | null {
  if (typeof iso !== 'string' || !iso.trim()) return null
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return null
  const date = new Date(ms)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}
