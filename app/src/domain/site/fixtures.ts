import { DEMO_AS_OF } from './constants'
import { hashPayload } from './evidence'
import { routeTask } from './route-task'
import type { CandidateSite, Evidence, EvidenceGeometry, EvidencePoi, SiteTask, StepId, StepResult } from './types'

const SOURCE = '高德 MCP 实测样例'
const SOURCE_EN = 'AMap MCP measured sample'
const NOTE = '演示数据，不是实时结论'
const NOTE_EN = 'Demo data; not a real-time conclusion'

function evidence(
  id: string,
  stepId: StepId,
  tool: string,
  label: string,
  payload: unknown,
  geometry?: EvidenceGeometry,
  proxy = false,
  labelEn = '',
  pois?: EvidencePoi[],
): Evidence {
  return {
    id,
    stepId,
    source: SOURCE,
    sourceEn: SOURCE_EN,
    tool,
    label,
    labelEn,
    asOf: DEMO_AS_OF,
    dataMode: 'frozen-sample',
    proxy,
    geometry,
    pois,
    payloadHash: hashPayload(payload),
    note: NOTE,
    noteEn: NOTE_EN,
  }
}

/** 演示 POI 摘要：坐标为长沙真实商圈的近似点位（GCJ-02），仅用于业态图表与热力图演示。 */
function poi(name: string, type: string, lng: number, lat: number): EvidencePoi {
  return { name, type, lngLat: [lng, lat] }
}

function withStep(
  steps: StepResult[],
  id: StepId,
  status: StepResult['status'],
  summary: string,
  evidenceList: Evidence[] = [],
  summaryEn = '',
): StepResult[] {
  const target = steps.find((step) => step.id === id)
  if (!target) throw new Error(`routeTask 未生成步骤 ${id}`)
  target.status = status
  target.summary = summary
  target.summaryEn = summaryEn
  target.evidence = evidenceList
  return steps
}

function siteA(): CandidateSite {
  const steps = routeTask('street_new')
  withStep(
    steps,
    'anchor',
    'pass',
    '地理编码命中五一广场；800 m 内有地铁站',
    [
      evidence('ev-a-geo', 'anchor', 'maps_geo', '五一广场坐标', { lng: 112.987363, lat: 28.194129 }, {
        type: 'Point',
        coordinates: [112.987363, 28.194129],
      }, false, 'Wuyi Square coordinates'),
      evidence('ev-a-hub', 'anchor', 'maps_around_search', '芙蓉广场地铁站 320 m', { distance: 320 }, undefined, false, 'Furong Square subway station, 320 m', [
        poi('芙蓉广场地铁站', '交通设施服务;地铁站点', 112.9847, 28.1949),
      ]),
    ],
    'Geocoded to Wuyi Square; subway station within 800 m',
  )
  withStep(
    steps,
    'trade_area',
    'pass',
    '1,000 m 内 3 个商场，最近 180 m',
    [
      evidence('ev-a-mall', 'trade_area', 'maps_around_search', '商场 3 个（密度代理）', { count: 3 }, undefined, true, '3 malls (density proxy)', [
        poi('长沙IFS国金中心', '购物服务;商场;购物中心', 112.9855, 28.1918),
        poi('平和堂百货', '购物服务;商场;百货商场', 112.9845, 28.1945),
        poi('王府井百货', '购物服务;商场;百货商场', 112.9838, 28.1952),
      ]),
      evidence('ev-a-mall-dist', 'trade_area', 'maps_around_search', '最近商场 180 m', { distance: 180 }, undefined, false, 'Nearest mall 180 m'),
    ],
    '3 malls within 1,000 m; nearest 180 m',
  )
  withStep(
    steps,
    'competition',
    'pass',
    '1,000 m 内同类门店 6 家，低于阈值 12',
    [evidence('ev-a-comp', 'competition', 'maps_around_search', '咖啡门店 6 家', { count: 6 }, undefined, false, 'Coffee stores: 6', [
      poi('星巴克（IFS店）', '餐饮服务;咖啡厅', 112.9858, 28.1922),
      poi('瑞幸咖啡（黄兴路店）', '餐饮服务;咖啡厅', 112.9862, 28.1951),
      poi('太平街咖啡', '餐饮服务;咖啡厅', 112.9821, 28.1932),
      poi('Manner Coffee（五一店）', '餐饮服务;咖啡厅', 112.9849, 28.1938),
      poi('库迪咖啡（平和堂店）', '餐饮服务;咖啡厅', 112.9846, 28.1944),
      poi('漫咖啡（王府井店）', '餐饮服务;咖啡厅', 112.9840, 28.1949),
    ])],
    '6 similar stores within 1,000 m, below threshold 12',
  )
  withStep(
    steps,
    'access',
    'pass',
    '步行 420 m / 6 min 到地铁站',
    [
      evidence('ev-a-walk', 'access', 'maps_direction_walking', '步行 420 m / 6 min', { distance: 420, duration: 6 }, {
        type: 'LineString',
        coordinates: [
          [112.984666, 28.194886],
          [112.987363, 28.194129],
        ],
      }, false, 'Walk 420 m / 6 min'),
    ],
    '420 m / 6 min walk to subway',
  )
  withStep(
    steps,
    'climate',
    'pass',
    '高温日数 18 天，热岛强度中等',
    [evidence('ev-a-heat', 'climate', 'climate/heat', '高温日数 18 天', { days: 18 }, undefined, false, '18 heat days')],
    '18 heat days; medium heat-island intensity',
  )
  withStep(steps, 'cost', 'pass', '租金 38,000 元/月；面积 45 ㎡；租期 3 年', [], 'Rent CNY 38,000/month; area 45 sqm; lease 3 years')
  withStep(steps, 'conclusion', 'pass', '硬门槛全过，进入谈判', [], 'All hard gates passed; proceed to negotiation')
  return {
    id: 'site-a',
    name: '五一广场 A 铺',
    nameEn: 'Wuyi Square A',
    address: '长沙市芙蓉区五一广场',
    addressEn: 'Wuyi Square, Furong District, Changsha',
    lngLat: [112.987363, 28.194129],
    rent: 38_000,
    area: 45,
    leaseYears: 3,
    mallName: '',
    floor: '',
    entrance: '',
    steps,
  }
}

function siteB(): CandidateSite {
  const steps = routeTask('street_new')
  withStep(
    steps,
    'anchor',
    'pass',
    '地理编码命中洋湖湿地；800 m 内有公交枢纽',
    [
      evidence('ev-b-geo', 'anchor', 'maps_geo', '洋湖湿地坐标', { lng: 112.920564, lat: 28.133661 }, {
        type: 'Point',
        coordinates: [112.920564, 28.133661],
      }, false, 'Yanghu Wetland coordinates'),
    ],
    'Geocoded to Yanghu Wetland; transit hub within 800 m',
  )
  withStep(
    steps,
    'trade_area',
    'pass',
    '1,000 m 内 1 个商场，最近 640 m',
    [
      evidence('ev-b-mall', 'trade_area', 'maps_around_search', '商场 1 个（密度代理）', { count: 1 }, undefined, true, '1 mall (density proxy)', [
        poi('洋湖时代里', '购物服务;商场;购物中心', 112.9182, 28.1351),
      ]),
      evidence('ev-b-mall-dist', 'trade_area', 'maps_around_search', '最近商场 640 m', { distance: 640 }, undefined, false, 'Nearest mall 640 m'),
    ],
    '1 mall within 1,000 m; nearest 640 m',
  )
  withStep(steps, 'competition', 'unknown', '周边同类门店检索无返回，待补证', [], 'No competitor search result nearby; evidence needed')
  withStep(
    steps,
    'access',
    'pass',
    '步行 610 m / 9 min 到公交枢纽',
    [evidence('ev-b-walk', 'access', 'maps_direction_walking', '步行 610 m / 9 min', { distance: 610, duration: 9 }, undefined, false, 'Walk 610 m / 9 min')],
    '610 m / 9 min walk to transit hub',
  )
  withStep(
    steps,
    'climate',
    'pass',
    '高温日数 16 天，滨水降温明显',
    [evidence('ev-b-heat', 'climate', 'climate/heat', '高温日数 16 天', { days: 16 }, undefined, false, '16 heat days')],
    '16 heat days; clear waterside cooling',
  )
  withStep(steps, 'cost', 'pass', '租金 22,000 元/月；面积 60 ㎡；租期 3 年', [], 'Rent CNY 22,000/month; area 60 sqm; lease 3 years')
  withStep(steps, 'conclusion', 'not_applicable', '待竞争补证后生成', [], 'Generated after competition evidence is collected')
  return {
    id: 'site-b',
    name: '洋湖 B 铺',
    nameEn: 'Yanghu B',
    address: '长沙市岳麓区洋湖国家湿地公园',
    addressEn: 'Yanghu National Wetland Park, Yuelu District, Changsha',
    lngLat: [112.920564, 28.133661],
    rent: 22_000,
    area: 60,
    leaseYears: 3,
    mallName: '',
    floor: '',
    entrance: '',
    steps,
  }
}

function siteC(): CandidateSite {
  const steps = routeTask('street_new')
  withStep(
    steps,
    'anchor',
    'pass',
    '地理编码命中梅溪湖；800 m 内有地铁站',
    [
      evidence('ev-c-geo', 'anchor', 'maps_geo', '梅溪湖坐标', { lng: 112.892936, lat: 28.19254 }, {
        type: 'Point',
        coordinates: [112.892936, 28.19254],
      }, false, 'Meixi Lake coordinates'),
    ],
    'Geocoded to Meixi Lake; subway station within 800 m',
  )
  withStep(
    steps,
    'trade_area',
    'pass',
    '1,000 m 内 2 个商场，最近 420 m',
    [evidence('ev-c-mall', 'trade_area', 'maps_around_search', '商场 2 个（密度代理）', { count: 2 }, undefined, true, '2 malls (density proxy)', [
      poi('步步高梅溪新天地', '购物服务;商场;购物中心', 112.8952, 28.1912),
      poi('金茂览秀城', '购物服务;商场;购物中心', 112.8912, 28.1902),
    ])],
    '2 malls within 1,000 m; nearest 420 m',
  )
  withStep(
    steps,
    'competition',
    'fail',
    '1,000 m 内同类门店 14 家，超过阈值 12',
    [evidence('ev-c-comp', 'competition', 'maps_around_search', '咖啡门店 14 家', { count: 14 }, undefined, false, 'Coffee stores: 14', [
      poi('星巴克（梅溪湖店）', '餐饮服务;咖啡厅', 112.8955, 28.1915),
      poi('瑞幸咖啡（步步高店）', '餐饮服务;咖啡厅', 112.8948, 28.1908),
      poi('Manner Coffee（览秀城店）', '餐饮服务;咖啡厅', 112.8915, 28.1905),
      poi('库迪咖啡（梅溪湖店）', '餐饮服务;咖啡厅', 112.8932, 28.1932),
      poi('挪瓦咖啡（环湖路店）', '餐饮服务;咖啡厅', 112.8968, 28.1942),
      poi('幸运咖（梅溪湖东店）', '餐饮服务;咖啡厅', 112.8992, 28.1925),
      poi('星巴克（金茂店）', '餐饮服务;咖啡厅', 112.8908, 28.1898),
      poi('瑞幸咖啡（环湖店）', '餐饮服务;咖啡厅', 112.8975, 28.1958),
      poi('两岸咖啡（梅溪湖店）', '餐饮服务;咖啡厅', 112.8925, 28.1948),
      poi('漫咖啡（梅溪湖店）', '餐饮服务;咖啡厅', 112.8942, 28.1962),
      poi('Tim Hortons（梅溪湖店）', '餐饮服务;咖啡厅', 112.8962, 28.1895),
      poi('皮爷咖啡（览秀城店）', '餐饮服务;咖啡厅', 112.8905, 28.1912),
      poi('M Stand（梅溪湖店）', '餐饮服务;咖啡厅', 112.8938, 28.1888),
      poi('咖啡之翼（梅溪湖店）', '餐饮服务;咖啡厅', 112.8985, 28.1902),
    ])],
    '14 similar stores within 1,000 m, above threshold 12',
  )
  withStep(
    steps,
    'access',
    'pass',
    '步行 380 m / 5 min 到地铁站',
    [evidence('ev-c-walk', 'access', 'maps_direction_walking', '步行 380 m / 5 min', { distance: 380, duration: 5 }, undefined, false, 'Walk 380 m / 5 min')],
    '380 m / 5 min walk to subway',
  )
  withStep(
    steps,
    'climate',
    'pass',
    '高温日数 17 天，热岛强度中等',
    [evidence('ev-c-heat', 'climate', 'climate/heat', '高温日数 17 天', { days: 17 }, undefined, false, '17 heat days')],
    '17 heat days; medium heat-island intensity',
  )
  withStep(steps, 'cost', 'pass', '租金 18,000 元/月；面积 40 ㎡；租期 3 年', [], 'Rent CNY 18,000/month; area 40 sqm; lease 3 years')
  withStep(steps, 'conclusion', 'fail', '竞争密度超阈值，放弃', [], 'Competition density above threshold; drop')
  return {
    id: 'site-c',
    name: '梅溪湖 C 铺',
    nameEn: 'Meixi Lake C',
    address: '长沙市岳麓区梅溪湖',
    addressEn: 'Meixi Lake, Yuelu District, Changsha',
    lngLat: [112.892936, 28.19254],
    rent: 18_000,
    area: 40,
    leaseYears: 3,
    mallName: '',
    floor: '',
    entrance: '',
    steps,
  }
}

export function demoTask(): SiteTask {
  return {
    id: 'demo-changsha-001',
    name: '长沙茶咖首店三选一',
    nameEn: 'Changsha coffee/tea first store: three-site choice',
    city: 'changsha',
    category: 'coffee',
    taskType: 'street_new',
    brand: 'QianLu',
    createdAt: '2026-12-05T00:00:00.000Z',
    asOf: DEMO_AS_OF,
    status: 'decided',
    candidates: [siteA(), siteB(), siteC()],
    unroutedInputs: [],
  }
}

/** 旧 localStorage 里的演示任务没有 asOf，读回时补齐；真实任务原样返回，不误改用户数据。 */
export function normalizeDemoClock(task: SiteTask): SiteTask {
  if (task.id !== 'demo-changsha-001' || task.asOf) return task
  return { ...task, asOf: DEMO_AS_OF }
}

/**
 * 旧演示任务缺英文字段：按 candidate / step / evidence id 从最新 fixtures 合并英文。
 * 只补空字段，不覆盖用户后来改过的中文与数值；真实任务原样返回。
 */
export function normalizeDemoLocale(task: SiteTask): SiteTask {
  if (task.id !== 'demo-changsha-001') return task
  const fresh = demoTask()
  return {
    ...task,
    nameEn: task.nameEn || fresh.nameEn,
    candidates: task.candidates.map((candidate) => {
      const source = fresh.candidates.find((item) => item.id === candidate.id)
      if (!source) return candidate
      return {
        ...candidate,
        nameEn: candidate.nameEn || source.nameEn,
        addressEn: candidate.addressEn || source.addressEn,
        steps: candidate.steps.map((step) => {
          const sourceStep = source.steps.find((item) => item.id === step.id)
          if (!sourceStep) return step
          return {
            ...step,
            labelEn: step.labelEn || sourceStep.labelEn,
            summaryEn: step.summaryEn || sourceStep.summaryEn,
            evidence: step.evidence.map((ev) => {
              const sourceEv = sourceStep.evidence.find((item) => item.id === ev.id)
              if (!sourceEv) return ev
              return {
                ...ev,
                sourceEn: ev.sourceEn || sourceEv.sourceEn,
                labelEn: ev.labelEn || sourceEv.labelEn,
                noteEn: ev.noteEn || sourceEv.noteEn,
                /* 旧演示任务缺 POI 摘要：按证据 id 从最新 fixtures 补齐，供业态图表与热力图使用。 */
                pois: ev.pois || sourceEv.pois,
              }
            }),
          }
        }),
      }
    }),
  }
}

export function emptyCandidate(index: number): CandidateSite {
  return {
    id: `site-${Date.now()}-${index}`,
    name: `候选点 ${index + 1}`,
    nameEn: `Candidate ${index + 1}`,
    address: '',
    addressEn: '',
    lngLat: [112.987363, 28.194129],
    rent: null,
    area: null,
    leaseYears: null,
    mallName: '',
    floor: '',
    entrance: '',
    steps: routeTask('street_new'),
  }
}
