/**
 * P1 parity 对照：同一演示点位，旧五维评分模型（business-model.mjs） vs 工作台 evaluateSite。
 *
 * 只做形状适配与结论对照，不改任何一侧的规则：
 * · 事实来自 `demoTask()` 的同一批 step/evidence，数字从步骤摘要解析；解析失败直接抛错，不用 0 兜底；
 * · `now` 固定为 DEMO_AS_OF，避免“7 天新鲜度”让结论随运行日期漂移；
 * · 旧模型 `insufficient` ↔ 新 `supplement`；旧模型 `scored` 只用 60 分做临时方向映射（≥60 go，<60 drop），
 *   这是 parity 对照口径，不是产品规则；
 * · 差异必须归入已登记原因码（硬门槛 fail / 硬门槛 unknown / 置信度过低），否则视为未解释差异。
 */
import { describe, expect, it } from 'vitest'
import { demoTask } from '@/domain/site/fixtures'
import { evaluateSite } from '@/domain/site/evaluate-site'
import { DEMO_AS_OF, STEP_LABEL } from '@/domain/site/constants'
import type { CandidateSite } from '@/domain/site/types'

/* 共享模型是 .mjs、无类型声明；parity 只读 assess/返回值，用 ts-ignore 隔离类型噪音 */
// @ts-ignore
import { createBusinessModel } from '../../../supabase/functions/shared/business-model.mjs'

const AT = DEMO_AS_OF
const NOW = new Date(AT)
const model = createBusinessModel()

function pois(n: number, typecode: string) {
  return { pois: Array.from({ length: n }, (_, i) => ({ id: `P${i}`, name: `POI${i}`, typecode })) }
}

function amap(tool: string, data: unknown, args: Record<string, unknown> = {}) {
  return {
    tool, args, ms: 1,
    result: {
      ok: true, data_mode: 'frozen-sample', stale: false,
      source: { name: '高德地图 MCP', license: '高德开放平台服务条款' },
      sources: [{ name: '高德地图 MCP' }],
      as_of: AT, fetched_at: AT, coordsys: 'GCJ-02', data,
    },
  }
}

function dead(tool: string, args: Record<string, unknown> = {}) {
  return {
    tool, args, ms: 1,
    result: { ok: false, error: 'amap_unreachable', data_mode: 'unreachable', reason: 'amap_unreachable', sources: [], fetched_at: null },
  }
}

function climateHeat(level: string) {
  return {
    tool: 'climate_heat', args: {}, ms: 1,
    result: {
      ok: true, data_mode: 'frozen-sample', assessment_status: 'rated', risk_level: level,
      evidence: { threshold: '高温：≥35℃ 中 / ≥37℃ 高 / ≥40℃ 严重', as_of: AT },
      sources: [{ name: 'Open-Meteo' }],
    },
  }
}

function numberFrom(text: string, pattern: RegExp, field: string, site: string): number {
  const hit = text.match(pattern)
  if (!hit) throw new Error(`${site} 的 ${field} 无法从步骤摘要解析：${text}`)
  return Number(hit[1])
}

/* step → 旧模型认识的 results；unknown 的竞争检索发 unreachable，不伪装成“0 家” */
function resultsOf(candidate: CandidateSite): any[] {
  const step = (id: string) => candidate.steps.find((item) => item.id === id)
  const summary = (id: string) => step(id)?.summary ?? ''
  const lngLat = candidate.lngLat.join(',')
  const out: any[] = [
    amap('maps_geo', { results: [{ location: lngLat, level: '住宅区' }] }, { address: candidate.address, city: '长沙' }),
  ]

  const trade = step('trade_area')
  if (!trade) throw new Error(`${candidate.id} 缺少 trade_area 步骤`)
  if (trade.status !== 'unknown') {
    const n = numberFrom(summary('trade_area'), /(\d+) 个商场/, 'trade_area', candidate.id)
    out.push(amap('maps_around_search', pois(n, '060100'), { keywords: '商场', radius: '1000', location: lngLat }))
  }

  const competition = step('competition')
  if (!competition) throw new Error(`${candidate.id} 缺少 competition 步骤`)
  if (competition.status === 'unknown') {
    out.push(dead('maps_around_search', { keywords: '咖啡', radius: '1000', location: lngLat }))
  } else {
    const n = numberFrom(summary('competition'), /同类门店 (\d+) 家/, 'competition', candidate.id)
    out.push(amap('maps_around_search', pois(n, '050500'), { keywords: '咖啡', radius: '1000', location: lngLat }))
  }

  const access = step('access')
  if (!access) throw new Error(`${candidate.id} 缺少 access 步骤`)
  if (access.status !== 'unknown') {
    const duration = numberFrom(summary('access'), /(\d+) min/, 'access', candidate.id) * 60
    const distance = numberFrom(summary('access'), /步行 (\d+) m/, 'access', candidate.id)
    out.push(amap('maps_direction_walking', { route: { paths: [{ distance, duration }] } }, { origin: lngLat, destination: 'hub' }))
  }

  const climate = step('climate')
  if (!climate) throw new Error(`${candidate.id} 缺少 climate 步骤`)
  if (climate.status !== 'unknown') {
    const level = climate.status === 'fail' ? 'severe' : climate.status === 'warn' ? 'moderate' : 'low'
    out.push(climateHeat(level))
  }

  return out
}

type Verdict = 'go' | 'supplement' | 'drop'

/* 旧模型没有决策层：insufficient 视为“无结论”，scored 用 60 分做临时方向映射 */
function oldVerdictOf(assessment: any): Verdict {
  if (assessment.status === 'insufficient' || assessment.selection?.score == null) return 'supplement'
  return assessment.selection.score >= 60 ? 'go' : 'drop'
}

function explain(verdict: Verdict, blockers: string[], unknowns: string[], confidence: string): string {
  const label = (id: string) => (STEP_LABEL as Record<string, string>)[id] ?? id
  if (verdict === 'drop' && blockers.length) {
    return `hard_fail_gate：${blockers.map(label).join('、')} 硬门槛不通过，工作台直接放弃；旧模型无硬门槛，只给分数`
  }
  if (verdict === 'supplement' && unknowns.length) {
    return `hard_unknown_gate：${unknowns.map(label).join('、')} 待补证，工作台直接补证；旧模型按缺失权重（<0.30）仍给分`
  }
  if (verdict === 'supplement' && confidence === 'low') {
    return 'confidence_low：工作台置信度过低直接补证；旧模型只按缺失权重判定'
  }
  return 'UNEXPLAINED'
}

interface Row {
  site: string
  name: string
  oldStatus: string
  oldScore: number | null
  oldVerdict: Verdict
  newVerdict: Verdict
  same: boolean
  reason: string
  explained: boolean
}

describe('parity: old business model vs evaluateSite', () => {
  it('三个演示点位结论一致或差异可解释', () => {
    const rows: Row[] = demoTask().candidates.map((candidate) => {
      const oldAssessment = model.assess({
        city: '长沙',
        anchor: { name: candidate.name, lng: candidate.lngLat[0], lat: candidate.lngLat[1] },
        results: resultsOf(candidate),
        keywords: { target: '咖啡', transit: '地铁站', emergency: '医院' },
        now: AT,
      })
      const evaluation = evaluateSite(candidate, NOW)
      const oldVerdict = oldVerdictOf(oldAssessment)
      const blockers = candidate.steps.filter((s) => s.gate === 'hard' && s.status === 'fail').map((s) => s.id)
      const unknowns = candidate.steps.filter((s) => s.gate === 'hard' && s.status === 'unknown').map((s) => s.id)
      const same = oldVerdict === evaluation.verdict
      const reason = same ? '' : explain(evaluation.verdict, blockers, unknowns, evaluation.confidence)
      return {
        site: candidate.id,
        name: candidate.name,
        oldStatus: String(oldAssessment.status),
        oldScore: oldAssessment.selection?.score ?? null,
        oldVerdict,
        newVerdict: evaluation.verdict,
        same,
        reason,
        explained: same || reason !== 'UNEXPLAINED',
      }
    })

    const header = '点位 | 旧模型 | 新判定 | 一致 | 差异原因'
    console.log('\n' + header)
    console.log('-'.repeat(header.length))
    for (const row of rows) {
      console.log([
        `${row.site} ${row.name}`,
        `${row.oldStatus}${row.oldScore == null ? '' : '/' + row.oldScore}`,
        row.newVerdict,
        row.same ? '是' : '否',
        row.explained ? (row.reason || '-') : 'UNEXPLAINED',
      ].join(' | '))
    }

    const unexplained = rows.filter((row) => !row.explained)
    expect(unexplained, '存在未解释的 parity 差异').toEqual([])

    /* --strict：P2 收口语义后启用，任何差异都失败 */
    if (process.env.PARITY_STRICT === '1') {
      expect(rows.filter((row) => !row.same), 'strict 模式下不允许任何差异').toEqual([])
    }
  })
})
