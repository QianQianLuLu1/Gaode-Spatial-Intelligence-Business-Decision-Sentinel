/* 商业评估模型单元用例（第 4 阶段 · 换工具不换骨架）
   运行：node --test work/business-model.test.mjs   （或 npm run check:business）

   覆盖三条硬性规则的可执行形态：
   · 每个指标必须有可追溯证据链（inputs），无证据不给数值分；
   · 缺失权重 ≥ 0.30 只输出「证据不足」，不输出 0 分或低风险；
   · 高德平台自带评分/热度只登记，不进任何分档计算；
   另覆盖 unreachable 维度不计权并单列、cached/stale 与 frozen-sample 标注、SDG 恒 0 权重。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUSINESS_INDICATORS, BUSINESS_DISTRICT, BUSINESS_MODES,
  BUSINESS_MISSING_LIMIT, BUSINESS_DISCLAIMER, createBusinessModel, businessVerdict
} from '../supabase/functions/shared/business-model.mjs';

const model = createBusinessModel();
const AT = '2026-12-01T02:00:00.000Z';

/* ── 构造器：与 /api/amap/* 和 /api/climate/* 的真实响应同形 ── */
const amap = (tool, data, args) => ({
  tool, args: args || {}, ms: 1,
  result: {
    ok: true, data_mode: 'realtime', stale: false,
    source: { name: '高德地图 MCP Server', license: '高德开放平台服务条款' },
    sources: [{ name: '高德地图 MCP Server' }],
    as_of: AT, fetched_at: AT, coordsys: 'GCJ-02', data
  }
});
const dead = (tool, args) => ({
  tool, args: args || {}, ms: 1,
  result: { ok: false, error: 'amap_unreachable', data_mode: 'unreachable', reason: 'amap_unreachable', sources: [], fetched_at: null }
});
const climate = (tool, level, extra) => ({
  tool, args: {}, ms: 1,
  result: Object.assign({
    ok: true, data_mode: 'live', assessment_status: 'rated', risk_level: level,
    evidence: { threshold: '高温：≥35℃ 中 / ≥37℃ 高 / ≥40℃ 严重', as_of: AT }, sources: [{ name: 'Open-Meteo' }]
  }, extra || {})
});
const pois = (n, typecode) => ({ pois: Array.from({ length: n }, (_v, i) => ({ id: 'P' + i, name: 'POI' + i, typecode })) });
const SDG = { tool: 'climate_sdg', args: {}, ms: 1, result: { ok: true, data_mode: 'snapshot', assessment_status: 'background', risk_level: null, evidence: { indicators: [], as_of: AT } } };

const BASE = [
  amap('maps_geo', { results: [{ location: '116.397428,39.90923', level: '门牌号', adcode: '110101' }] }, { address: '北京', city: '北京' }),
  amap('maps_around_search', pois(200, '050500'), { keywords: '咖啡', location: '116.397428,39.90923', radius: '1500' }),
  amap('maps_around_search', pois(4, '150500'), { keywords: '地铁站', location: '116.397428,39.90923', radius: '1500' }),
  amap('maps_around_search', pois(3, '090100'), { keywords: '医院', location: '116.397428,39.90923', radius: '1500' }),
  amap('maps_direction_walking', { route: { paths: [{ distance: 880, duration: 800 }] } }, { origin: '116.397428,39.90923', destination: '116.427281,39.903719' }),
  amap('maps_direction_transit_integrated', { transits: [{ duration: '2300', walking_distance: '400', segments: [{ bus: {} }, { walking: {} }] }] }, { origin: '116.397428,39.90923', destination: '116.427281,39.903719', city: '北京', cityd: '北京' }),
  climate('climate_heat', 'high'),
  climate('climate_air', 'moderate'),
  climate('climate_flood', null, { assessment_status: 'insufficient', risk_level: null, missing: ['缺少基线'] }),
  SDG
];

const assess = (results, extra) => model.assess(Object.assign({
  city: '北京', anchor: { name: '北京', adcode: '110101', lng: 116.397428, lat: 39.90923 },
  results, keywords: { target: '咖啡', transit: '地铁站', emergency: '医院' }, now: AT
}, extra || {}));

const dim = (sel, id) => sel.dimensions.find((d) => d.id === id);

test('1. 全实时证据：输出三类结果且分数落在 0–100', () => {
  const a = assess(BASE);
  assert.equal(a.status, 'scored');
  assert.equal(typeof a.selection.score, 'number');
  assert.ok(a.selection.score >= 0 && a.selection.score <= 100);
  assert.equal(a.selection.missing_weight, 0);
  assert.equal(a.selection.coverage, 1);
  assert.ok(['A', 'B', 'C', 'D'].includes(a.district.grade));
  assert.ok(Array.isArray(a.playbook.scenarios) && a.playbook.scenarios.length >= 1);
  assert.ok(a.playbook.scenarios.every((s) => s.trigger && s.trigger.threshold && s.trigger.as_of));
  assert.equal(a.playbook.scenarios[0].hazard, 'climate_heat');
  assert.ok(a.evidence.length >= 5 && a.evidence.every((e) => e.source && e.as_of && e.mode && e.raw));
});

test('2. 证据缺失（核心用例）：缺失权重 ≥ 0.30 只给「证据不足」，不给数值分', () => {
  /* 去掉经营韧性（0.26）与可达性（0.22）= 0.48 */
  const a = assess(BASE.filter((r) => !/climate_|maps_direction_/.test(r.tool)));
  assert.equal(a.status, 'insufficient');
  assert.equal(a.selection.score, null);
  assert.equal(a.district.grade, null);
  assert.ok(a.selection.missing_weight >= BUSINESS_MISSING_LIMIT);
  assert.equal(a.selection.status, 'insufficient');
  assert.deepEqual(a.playbook.scenarios, []);
  assert.ok(a.playbook.unavailable.length >= 1);
  assert.equal(JSON.stringify(a.selection.score), 'null');
});

test('3. 边界：0.30 触发「证据不足」；0.29 仍给分但置信度降级', () => {
  assert.equal(businessVerdict(0.29), 'scored');
  assert.equal(businessVerdict(0.30), 'insufficient');
  assert.equal(businessVerdict(0.31), 'insufficient');

  /* 只缺经营韧性 0.26：仍给分，覆盖度 0.74 → 置信度不高于 medium */
  const below = assess(BASE.filter((r) => !r.tool.startsWith('climate_')));
  assert.equal(below.selection.missing_weight, 0.26);
  assert.equal(below.status, 'scored');
  assert.equal(below.selection.coverage, 0.74);
  assert.notEqual(below.selection.confidence, 'high');

  /* 缺气候 + 路径 0.48：证据不足，且 district 一并降级 */
  const above = assess(BASE.filter((r) => !/climate_|maps_direction_/.test(r.tool)));
  assert.equal(above.selection.missing_weight, 0.48);
  assert.equal(above.status, 'insufficient');
});

test('4. 平台评分不入分：只有高德自带 rating 时拿不到任何分数', () => {
  const a = assess([amap('maps_search_detail', { pois: [{ id: 'B0', name: '某商场', biz_ext: { rating: '4.9', cost: '120' }, typecode: '060100' }] }, { id: 'B0' })]);
  assert.equal(a.status, 'insufficient');
  assert.equal(a.selection.score, null);
  assert.ok(a.selection.dimensions.every((d) => d.score === null));
  assert.ok(a.observed.some((o) => o.field === 'biz_ext.rating' && o.value === '4.9'));
  assert.ok(!JSON.stringify(a.selection.dimensions).includes('4.9'));
});

test('5. unreachable 维度：不计权、计入缺失、并单列排除项', () => {
  const a = assess(BASE.map((r) => (r.tool === 'maps_around_search' && r.args.keywords === '咖啡'
    ? dead('maps_around_search', r.args) : r)));
  const f = dim(a.selection, 'footfall');
  const d = dim(a.selection, 'demand');
  assert.equal(f.status, 'unreachable');
  assert.equal(f.contributed, false);
  assert.equal(f.score, null);
  assert.equal(d.status, 'unreachable');
  assert.ok(a.excluded.some((x) => x.tool === 'maps_around_search' && x.data_mode === 'unreachable'));
  assert.ok(a.selection.missing_weight >= 0.34);
  assert.equal(a.status, 'insufficient');
});

test('6. cached + stale：计入权重但标注来源与基准模式', () => {
  const a = assess(BASE.map((r) => (r.tool === 'maps_around_search'
    ? Object.assign({}, r, { result: Object.assign({}, r.result, { data_mode: 'cached', stale: true }) }) : r)));
  /* 高德侧缓存 + 气候实时 → 混合模式必须显式标注（不得笼统写成实时） */
  assert.equal(a.selection.basis_mode, 'mixed');
  const f = dim(a.selection, 'footfall');
  assert.equal(f.inputs[0].mode, 'cached');
  assert.equal(f.inputs[0].stale, true);
  assert.ok(a.warnings.some((w) => w.code === 'stale'));
});

test('7. frozen-sample：标注样例口径，不当实时结论', () => {
  const a = assess(BASE.map((r) => (r.result.ok
    ? Object.assign({}, r, { result: Object.assign({}, r.result, { data_mode: 'frozen-sample', captured_at: AT }) }) : r)));
  assert.equal(a.selection.basis_mode, 'frozen-sample');
  assert.ok(dim(a.selection, 'footfall').inputs[0].mode === 'frozen-sample');
  assert.ok(a.warnings.some((w) => w.code === 'frozen'));
});

test('8. 无证据链即无分数：任何带分/带级的维度都必须有可追溯 inputs', () => {
  const a = assess(BASE);
  for (const d of a.selection.dimensions.concat(a.district.dimensions)) {
    if (typeof d.score === 'number' || d.grade) assert.ok(d.inputs.length > 0, d.id + ' 有结论但无证据链');
    if (!d.inputs.length) assert.equal(d.status === 'missing' || d.status === 'unreachable', true);
    for (const i of d.inputs) {
      assert.ok(i.tool && i.source && i.as_of && i.mode, d.id + ' 证据缺来源/时间/模式');
    }
  }
});

test('9. 经营韧性：仅 rated 项参与；SDG 背景恒为 0 权重、不入任何维度', () => {
  const noClimate = BASE.filter((r) => !r.tool.startsWith('climate_')).concat(
    ['heat', 'air', 'flood', 'cyclones', 'earthquakes', 'wildfire', 'disasters'].map((h) => climate('climate_' + h, null, { assessment_status: 'insufficient', risk_level: null, missing: ['缺口'] })),
    [SDG]
  );
  const a = assess(noClimate);
  assert.equal(dim(a.selection, 'resilience').status, 'missing');
  assert.equal(dim(a.selection, 'resilience').score, null);
  assert.equal(a.selection.missing_weight, 0.26);
  assert.ok(!a.selection.dimensions.some((d) => /sdg/.test(d.id)));
  assert.ok(!JSON.stringify(a.selection.dimensions).includes('climate_sdg'));
  assert.ok(a.playbook.scenarios.length === 0);
});

test('10. 契约常量：权重和为 1.00、四态登记齐全、三类输出齐备', () => {
  const sum = BUSINESS_INDICATORS.reduce((s, i) => s + i.weight, 0);
  assert.equal(Math.round(sum * 100), 100);
  const dsum = BUSINESS_DISTRICT.reduce((s, i) => s + i.weight, 0);
  assert.equal(Math.round(dsum * 100), 100);
  assert.deepEqual(BUSINESS_MODES.slice(), ['realtime', 'cached', 'frozen-sample', 'unreachable']);
  assert.equal(BUSINESS_MISSING_LIMIT, 0.30);
  assert.ok(BUSINESS_DISCLAIMER.length > 10);
  const a = assess(BASE);
  assert.ok(a.selection && a.district && a.playbook);
  assert.equal(a.schema, 'business.assessment/1');
  assert.equal(a.generated_at, AT);
});
