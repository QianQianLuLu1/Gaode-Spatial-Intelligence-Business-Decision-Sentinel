import { DEMO_AS_OF } from './constants'
import { hashPayload } from './evidence'
import { routeTask } from './route-task'
import type { CandidateSite, Evidence, EvidenceGeometry, SiteTask, StepId, StepResult } from './types'

const SOURCE = '高德 MCP 实测样例'

function evidence(
  id: string,
  stepId: StepId,
  tool: string,
  label: string,
  payload: unknown,
  geometry?: EvidenceGeometry,
  proxy = false,
): Evidence {
  return {
    id,
    stepId,
    source: SOURCE,
    tool,
    label,
    asOf: DEMO_AS_OF,
    dataMode: 'frozen-sample',
    proxy,
    geometry,
    payloadHash: hashPayload(payload),
    note: '演示数据，不是实时结论',
  }
}

function withStep(
  steps: StepResult[],
  id: StepId,
  status: StepResult['status'],
  summary: string,
  evidenceList: Evidence[] = [],
): StepResult[] {
  const target = steps.find((step) => step.id === id)
  if (!target) throw new Error(`routeTask 未生成步骤 ${id}`)
  target.status = status
  target.summary = summary
  target.evidence = evidenceList
  return steps
}

function siteA(): CandidateSite {
  const steps = routeTask('street_new')
  withStep(steps, 'anchor', 'pass', '地理编码命中五一广场；800 m 内有地铁站', [
    evidence('ev-a-geo', 'anchor', 'maps_geo', '五一广场坐标', { lng: 112.987363, lat: 28.194129 }, {
      type: 'Point',
      coordinates: [112.987363, 28.194129],
    }),
    evidence('ev-a-hub', 'anchor', 'maps_around_search', '芙蓉广场地铁站 320 m', { distance: 320 }, undefined),
  ])
  withStep(steps, 'trade_area', 'pass', '1,000 m 内 3 个商场，最近 180 m', [
    evidence('ev-a-mall', 'trade_area', 'maps_around_search', '商场 3 个（密度代理）', { count: 3 }, undefined, true),
    evidence('ev-a-mall-dist', 'trade_area', 'maps_around_search', '最近商场 180 m', { distance: 180 }, undefined),
  ])
  withStep(steps, 'competition', 'pass', '1,000 m 内同类门店 6 家，低于阈值 12', [
    evidence('ev-a-comp', 'competition', 'maps_around_search', '咖啡门店 6 家', { count: 6 }, undefined),
  ])
  withStep(steps, 'access', 'pass', '步行 420 m / 6 min 到地铁站', [
    evidence('ev-a-walk', 'access', 'maps_direction_walking', '步行 420 m / 6 min', { distance: 420, duration: 6 }, {
      type: 'LineString',
      coordinates: [
        [112.984666, 28.194886],
        [112.987363, 28.194129],
      ],
    }),
  ])
  withStep(steps, 'climate', 'pass', '高温日数 18 天，热岛强度中等', [
    evidence('ev-a-heat', 'climate', 'climate/heat', '高温日数 18 天', { days: 18 }, undefined),
  ])
  withStep(steps, 'cost', 'pass', '租金 38,000 元/月；面积 45 ㎡；租期 3 年')
  withStep(steps, 'conclusion', 'pass', '硬门槛全过，进入谈判')
  return {
    id: 'site-a',
    name: '五一广场 A 铺',
    address: '长沙市芙蓉区五一广场',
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
  withStep(steps, 'anchor', 'pass', '地理编码命中洋湖湿地；800 m 内有公交枢纽', [
    evidence('ev-b-geo', 'anchor', 'maps_geo', '洋湖湿地坐标', { lng: 112.920564, lat: 28.133661 }, {
      type: 'Point',
      coordinates: [112.920564, 28.133661],
    }),
  ])
  withStep(steps, 'trade_area', 'pass', '1,000 m 内 1 个商场，最近 640 m', [
    evidence('ev-b-mall', 'trade_area', 'maps_around_search', '商场 1 个（密度代理）', { count: 1 }, undefined, true),
    evidence('ev-b-mall-dist', 'trade_area', 'maps_around_search', '最近商场 640 m', { distance: 640 }, undefined),
  ])
  withStep(steps, 'competition', 'unknown', '周边同类门店检索无返回，待补证')
  withStep(steps, 'access', 'pass', '步行 610 m / 9 min 到公交枢纽', [
    evidence('ev-b-walk', 'access', 'maps_direction_walking', '步行 610 m / 9 min', { distance: 610, duration: 9 }, undefined),
  ])
  withStep(steps, 'climate', 'pass', '高温日数 16 天，滨水降温明显', [
    evidence('ev-b-heat', 'climate', 'climate/heat', '高温日数 16 天', { days: 16 }, undefined),
  ])
  withStep(steps, 'cost', 'pass', '租金 22,000 元/月；面积 60 ㎡；租期 3 年')
  withStep(steps, 'conclusion', 'not_applicable', '待竞争补证后生成')
  return {
    id: 'site-b',
    name: '洋湖 B 铺',
    address: '长沙市岳麓区洋湖国家湿地公园',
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
  withStep(steps, 'anchor', 'pass', '地理编码命中梅溪湖；800 m 内有地铁站', [
    evidence('ev-c-geo', 'anchor', 'maps_geo', '梅溪湖坐标', { lng: 112.892936, lat: 28.19254 }, {
      type: 'Point',
      coordinates: [112.892936, 28.19254],
    }),
  ])
  withStep(steps, 'trade_area', 'pass', '1,000 m 内 2 个商场，最近 420 m', [
    evidence('ev-c-mall', 'trade_area', 'maps_around_search', '商场 2 个（密度代理）', { count: 2 }, undefined, true),
  ])
  withStep(steps, 'competition', 'fail', '1,000 m 内同类门店 14 家，超过阈值 12', [
    evidence('ev-c-comp', 'competition', 'maps_around_search', '咖啡门店 14 家', { count: 14 }, undefined),
  ])
  withStep(steps, 'access', 'pass', '步行 380 m / 5 min 到地铁站', [
    evidence('ev-c-walk', 'access', 'maps_direction_walking', '步行 380 m / 5 min', { distance: 380, duration: 5 }, undefined),
  ])
  withStep(steps, 'climate', 'pass', '高温日数 17 天，热岛强度中等', [
    evidence('ev-c-heat', 'climate', 'climate/heat', '高温日数 17 天', { days: 17 }, undefined),
  ])
  withStep(steps, 'cost', 'pass', '租金 18,000 元/月；面积 40 ㎡；租期 3 年')
  withStep(steps, 'conclusion', 'fail', '竞争密度超阈值，放弃')
  return {
    id: 'site-c',
    name: '梅溪湖 C 铺',
    address: '长沙市岳麓区梅溪湖',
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

export function emptyCandidate(index: number): CandidateSite {
  return {
    id: `site-${Date.now()}-${index}`,
    name: `候选点 ${index + 1}`,
    address: '',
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
