/**
 * 可达性的第二把尺：直线距离（`maps_distance`, type=1）。
 *
 * 为什么需要：步行路线是硬门槛，但它只有「一条路线」这一个事实 ——
 * 当路线绕行异常（例如跨江、绕路障），光看步行距离无法判断是「真的远」还是「绕得远」。
 * 直线距离只作**附加证据**（proxy），不参与判定，也不改写 `routeMetrics` 的 800/1200 阈值。
 */

export interface StraightDistance {
  distanceM: number
  /** 上游给的直线耗时（秒）；多为 0，照实保留，不补值。 */
  durationS: number | null
}

function toNumber(value: unknown): number | null {
  const num = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  return Number.isFinite(num) ? num : null
}

/**
 * 解析 `distance` 响应。兼容归一化后的 `{ durations: [...] }` 与原始 `{ results: [...] }`：
 * 两者结构相同，只是键名不同，取第一个可用条目。
 */
export function parseStraightDistance(raw: unknown): StraightDistance | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as { durations?: unknown; results?: unknown }
  const rows = Array.isArray(record.durations)
    ? record.durations
    : Array.isArray(record.results)
      ? record.results
      : []
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const distanceM = toNumber((row as { distance?: unknown }).distance)
    /* 直线距离为 0 只可能是同一点或脏值：宁可缺一条证据，也不画 0 m 的假结论。 */
    if (distanceM === null || distanceM <= 0) continue
    const durationS = toNumber((row as { duration?: unknown }).duration)
    return { distanceM, durationS }
  }
  return null
}

/** 绕行系数 = 步行距离 / 直线距离；任一缺失或直线为 0 时返回 null。 */
export function detourRatio(walkM: number | null, straightM: number | null): number | null {
  if (!Number.isFinite(walkM) || !Number.isFinite(straightM)) return null
  if (!walkM || !straightM || walkM <= 0 || straightM <= 0) return null
  return Math.round((walkM / straightM) * 100) / 100
}

export type StraightFetcher = (args: { origins: string; destination: string; type: '1' | '3' }) => Promise<unknown>

/**
 * 取候选点到目的地的直线距离。
 * 失败向上抛：调用方负责把它记成缺口说明，不在这里静默吞掉。
 */
export async function fetchStraightDistance(
  origin: [number, number],
  destination: [number, number],
  fetcher: StraightFetcher,
): Promise<StraightDistance> {
  const raw = await fetcher({
    origins: `${origin[0]},${origin[1]}`,
    destination: `${destination[0]},${destination[1]}`,
    type: '1',
  })
  const parsed = parseStraightDistance(raw)
  if (!parsed) throw new Error('直线距离无有效结果')
  return parsed
}
