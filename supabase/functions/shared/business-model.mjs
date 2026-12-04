/* 商业评估模型（第 4 阶段 · 换工具不换骨架）
   单一事实源：指标权重、分档阈值、缺失判定、三类输出结构与预案表都在这里。
   Node 单测与前端（HTTP 动态 import / file:// 预览内联）共用同一份代码，禁止另抄一份。

   设计约束（与需求逐条对应）：
   · 自包含：无 import、只用 Web 标准 API、纯计算（不发请求、不读时钟，时间由入参 now 传入）；
     预览版要求核心可内联，故不得引用 Node/Deno 专有对象。
   · 每个指标必须绑定可追溯证据链 inputs（tool / source / as_of / mode / raw），缺证据不给数值分。
   · 缺失权重 ≥ BUSINESS_MISSING_LIMIT(0.30) 只输出「证据不足」，绝不输出 0 分或低风险。
   · 高德 POI 自带评分/热度（biz_ext.rating、cost 等）只登记到 observed，不参与任何分档计算。
   · data_mode=unreachable 的维度不计权、计入缺失、并在 excluded 单列。
   · 气候七类只作为「经营韧性」子工具参与；SDG 国家背景恒为 0 权重，不产生任何维度。

   口径备注：高德返回的是空间事实（POI/路径/距离/行政区划），客流、等时圈、商业评分均由本项目自算，
   因此每个分档都在 bands 里公开阈值，简报必须随附「本项目自算」标注。 */

export const BUSINESS_MISSING_LIMIT = 0.30;

export const BUSINESS_MODES = ['realtime', 'cached', 'frozen-sample', 'unreachable'];

export const BUSINESS_DISCLAIMER = '商业评估由本项目规则模型自算：空间事实来自高德地图 MCP（GCJ-02），气候背景来自公开数据源；'
  + '分档阈值全部公开，平台自带评分不参与计算；结论为经营参考，不构成投资建议、选址承诺或官方指令。';

/* 门店选址分：五维，权重和 = 1.00 */
export const BUSINESS_INDICATORS = [
  { id: 'footfall', weight: 0.22, nameKey: 'business.dim.footfall.name', descKey: 'business.dim.footfall.desc' },
  { id: 'competition', weight: 0.18, nameKey: 'business.dim.competition.name', descKey: 'business.dim.competition.desc' },
  { id: 'access', weight: 0.22, nameKey: 'business.dim.access.name', descKey: 'business.dim.access.desc' },
  { id: 'resilience', weight: 0.26, nameKey: 'business.dim.resilience.name', descKey: 'business.dim.resilience.desc' },
  { id: 'demand', weight: 0.12, nameKey: 'business.dim.demand.name', descKey: 'business.dim.demand.desc' }
];

/* 商圈韧性：五维，权重和 = 1.00（等级取木桶最低，逐维公开） */
export const BUSINESS_DISTRICT = [
  { id: 'climate', weight: 0.35, nameKey: 'business.dist.climate.name' },
  { id: 'redundancy', weight: 0.20, nameKey: 'business.dist.redundancy.name' },
  { id: 'emergency', weight: 0.20, nameKey: 'business.dist.emergency.name' },
  { id: 'transit', weight: 0.15, nameKey: 'business.dist.transit.name' },
  { id: 'substitute', weight: 0.10, nameKey: 'business.dist.substitute.name' }
];

/* 运营预案：七类灾种 × 四级（动作文案复用既有 ma.advice.* 六语键，追加通用经营动作键） */
export const BUSINESS_HAZARDS = ['climate_heat', 'climate_air', 'climate_flood', 'climate_cyclones', 'climate_earthquakes', 'climate_wildfire', 'climate_disasters'];
export const BUSINESS_LEVELS = ['low', 'moderate', 'high', 'severe'];
export const BUSINESS_LEVEL_SCORE = { low: 85, moderate: 65, high: 45, severe: 25 };
export const BUSINESS_GRADE_OF_LEVEL = { low: 'A', moderate: 'B', high: 'C', severe: 'D' };
export const BUSINESS_GRADE_RANK = { A: 0, B: 1, C: 2, D: 3 };

/* 高德 POI 分类大类前缀（公开编码，样例已实测 050000/050500=餐饮）：只用于分组，不臆造新类别 */
const TC_HUB = '15';   /* 交通设施服务：地铁站、公交站、停车场 */
const TC_CARE = '09';  /* 医疗保健服务：医院、诊所 */
const TC_GOV = '13';   /* 政府机构及社会团体：公安、消防、政务 */

const num = (v) => {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const n = parseFloat(v.replace(/[^\d.\-]/g, ''));
  return isFinite(n) ? n : null;
};
const round2 = (n) => Math.round(n * 100) / 100;
const uniq = (arr) => arr.filter((x, i) => x != null && arr.indexOf(x) === i);

/* 缺失权重 → 结论：>= 0.30 一律「证据不足」，不做 0 分兜底 */
export function businessVerdict(missingWeight) {
  return num(missingWeight) != null && missingWeight >= BUSINESS_MISSING_LIMIT ? 'insufficient' : 'scored';
}

/* 四态归一：把气候子工具的 live/sample/snapshot 与高德四态统一到一套 vocabulary。
   原始词另存 source_mode，简报标注「气候原口径」，避免两套口径混写。 */
function modeOf(res) {
  if (!res || res.ok === false) return 'unreachable';
  const m = res.data_mode;
  if (BUSINESS_MODES.indexOf(m) >= 0) return m;
  if (m === 'live') return 'realtime';
  if (m === 'sample') return 'frozen-sample';
  if (m === 'snapshot') return 'snapshot';
  if (res.sample === true) return 'frozen-sample';
  return 'none';
}

function sourceOf(res) {
  if (!res) return '';
  const s = res.source || (Array.isArray(res.sources) ? res.sources[0] : null);
  return (s && s.name) || '';
}

function clip(value, max) {
  let text = '';
  try { text = typeof value === 'string' ? value : JSON.stringify(value); } catch (_e) { text = ''; }
  return String(text || '').slice(0, max || 480);
}

/* 单条工具结果 → 证据记录（来源/时间/模式/原始片段四件套） */
function entryOf(r, now) {
  const res = (r && r.result) || {};
  const mode = modeOf(res);
  const ev = res.evidence || {};
  const asOf = String(ev.as_of || res.as_of || res.fetched_at || res.captured_at || '');
  return {
    tool: r.tool,
    args: (r.args && typeof r.args === 'object') ? r.args : {},
    mode,
    sourceMode: String(res.data_mode || ''),
    ok: mode !== 'unreachable' && mode !== 'none',
    source: sourceOf(res),
    as_of: asOf,
    fetched_at: String(res.fetched_at || ''),
    captured_at: String(res.captured_at || ''),
    stale: !!res.stale,
    coordsys: res.coordsys || null,
    reason: String(res.reason || res.error || res.note || ''),
    raw: clip(mode === 'unreachable' ? { error: res.error, reason: res.reason } : (res.data != null ? res.data : ev), 480),
    data: res.data,
    result: res
  };
}

function isAlive(e) { return !!e && e.ok && e.mode !== 'unreachable' && e.mode !== 'snapshot'; }

function poiArray(e) {
  const d = e && e.data;
  if (!d) return [];
  if (Array.isArray(d.pois)) return d.pois;
  if (Array.isArray(d.results)) return d.results;
  return [];
}

function typecodeOf(poi) { return String((poi && (poi.typecode || poi.type)) || ''); }
function isHubPoi(poi) { return typecodeOf(poi).slice(0, 2) === TC_HUB; }
function isCarePoi(poi) { return [TC_CARE, TC_GOV].indexOf(typecodeOf(poi).slice(0, 2)) >= 0; }

/* 按关键词取条目：不过滤存活状态——不可达的调用也要能被认出来并单列，
   否则会静默回落到别的关键词结果，把「没取到」伪装成「有证据」。 */
function pickAround(entries, keyword) {
  if (!keyword) return null;
  const word = String(keyword).trim().toLowerCase();
  const byWord = entries.filter((e) => String(e.args.keywords || '').trim().toLowerCase() === word);
  return byWord.length ? byWord[byWord.length - 1] : null;
}
function pickAroundAll(entries) { return entries.filter(isAlive); }

function routeSeconds(e) {
  if (!isAlive(e)) return null;
  const d = e.data || {};
  const p = d.route && Array.isArray(d.route.paths) ? d.route.paths[0] : null;
  if (p) {
    const dur = num(p.duration);
    return dur == null ? null : { duration: dur, distance: num(p.distance) };
  }
  const t = d.transits && d.transits[0];
  if (t) return { duration: num(t.duration), distance: num(d.distance), segments: Array.isArray(t.segments) ? t.segments.length : 0, lines: Array.isArray(t.segments) ? t.segments.filter((s) => s && s.bus).length : 0 };
  const r = d.results && d.results[0];
  if (r) return { duration: num(r.duration), distance: num(r.distance) };
  return null;
}

/* 分数分档：全部公开阈值，落在简报「口径」行里 */
function bandScore(value, bands) {
  if (value == null) return null;
  for (const b of bands) if (value < b.lt) return b.score;
  return bands[bands.length - 1].score;
}

function gradeOf(climateWorst) { return climateWorst ? BUSINESS_GRADE_OF_LEVEL[climateWorst] || null : null; }

/* 一个维度：要么有分（带证据链），要么 missing/unreachable（带原因） */
function dimResult(ind, o) {
  const base = {
    id: ind.id, weight: ind.weight, nameKey: ind.nameKey,
    status: o.status, contributed: o.status === 'scored',
    score: o.status === 'scored' ? o.score : null,
    bands: o.bands || '', basis: o.basis || [], inputs: o.inputs || [], reason: o.reason || ''
  };
  return base;
}

function inputsOf(entries) {
  return entries.filter(Boolean).map((e) => ({
    tool: e.tool, args: e.args, mode: e.mode, source_mode: e.sourceMode,
    source: e.source, as_of: e.as_of, fetched_at: e.fetched_at, captured_at: e.captured_at,
    stale: !!e.stale, raw: e.raw, coordsys: e.coordsys
  }));
}

function worstLevel(a, b) {
  const order = { low: 0, moderate: 1, high: 2, severe: 3 };
  if (a == null) return b == null ? null : b;
  if (b == null) return a;
  return order[a] >= order[b] ? a : b;
}

export function createBusinessModel() {
  function climateSummary(entries) {
    let worst = null, rated = 0;
    const ratedEntries = [];
    for (const tool of BUSINESS_HAZARDS) {
      const e = entries.filter((x) => x.tool === tool).pop();
      if (!e) continue;
      const res = e.result || {};
      if (e.mode === 'unreachable') continue;
      if (res.assessment_status !== 'rated') continue;
      if (!BUSINESS_LEVELS.includes(res.risk_level)) continue;
      rated += 1;
      ratedEntries.push(e);
      worst = worstLevel(worst, res.risk_level);
    }
    return { worst, rated, entries: ratedEntries };
  }

  function assess(input) {
    const i = input || {};
    const now = String(i.now || new Date().toISOString());
    const entries = (Array.isArray(i.results) ? i.results : []).filter((r) => r && r.tool).map((r) => entryOf(r, now));
    const kw = i.keywords || {};
    const excluded = entries.filter((e) => e.mode === 'unreachable')
      .map((e) => ({ tool: e.tool, args: e.args, data_mode: 'unreachable', reason: e.reason || 'unreachable' }));
    const warnings = [];
    for (const e of entries) {
      if (!isAlive(e)) continue;
      if (e.mode === 'frozen-sample' && !warnings.some((w) => w.code === 'frozen')) {
        warnings.push({ code: 'frozen', tool: e.tool, at: e.captured_at || e.as_of, text: '冻结样例口径，非实时观测' });
      }
      if (e.stale && !warnings.some((w) => w.code === 'stale')) {
        warnings.push({ code: 'stale', tool: e.tool, at: e.fetched_at, text: '上游暂不可达，使用旧缓存' });
      }
    }

    const around = entries.filter((e) => e.tool === 'maps_around_search');
    const mainEntry = pickAround(around, kw.target) || pickAroundAll(around).sort((a, b) => poiArray(b).length - poiArray(a).length)[0] || null;
    const hubEntry = pickAround(around, kw.transit) || pickAroundAll(around).filter((e) => poiArray(e).some(isHubPoi))[0] || null;
    const careEntry = pickAround(around, kw.emergency) || pickAroundAll(around).filter((e) => poiArray(e).some(isCarePoi))[0] || null;
    const walkEntry = entries.filter((e) => e.tool === 'maps_direction_walking').pop() || null;
    const transitEntry = entries.filter((e) => e.tool === 'maps_direction_transit').pop() || null;
    const driveEntry = entries.filter((e) => e.tool === 'maps_direction_driving').pop() || null;
    const distEntry = entries.filter((e) => e.tool === 'maps_distance').pop() || null;
    const geoEntry = entries.filter((e) => e.tool === 'maps_geo' || e.tool === 'maps_regeocode').pop() || null;

    const mainPois = poiArray(mainEntry);
    const carePois = poiArray(careEntry);
    const hubPois = poiArray(hubEntry);
    const mainDead = mainEntry && mainEntry.mode === 'unreachable';
    const mainMissing = !mainEntry;

    /* ── 输出一：门店选址分 ── */
    const footfall = (() => {
      if (mainDead) return dimResult(BUSINESS_INDICATORS[0], { status: 'unreachable', reason: 'around_unreachable', inputs: inputsOf([mainEntry]) });
      if (mainMissing) return dimResult(BUSINESS_INDICATORS[0], { status: 'missing', reason: 'no_around', inputs: [] });
      const n = mainPois.length;
      const bands = 'POI 数 <50 → 30；50–149 → 50；150–299 → 70；≥300 → 85（本项目自算密度分档，非高德评分）';
      return dimResult(BUSINESS_INDICATORS[0], {
        status: 'scored', score: bandScore(n, [{ lt: 50, score: 30 }, { lt: 150, score: 50 }, { lt: 300, score: 70 }, { lt: Infinity, score: 85 }]),
        bands, basis: [{ n, unitKey: 'business.unit.poi' }], inputs: inputsOf([mainEntry])
      });
    })();

    const competition = (() => {
      if (mainDead) return dimResult(BUSINESS_INDICATORS[1], { status: 'unreachable', reason: 'around_unreachable', inputs: inputsOf([mainEntry]) });
      if (mainMissing) return dimResult(BUSINESS_INDICATORS[1], { status: 'missing', reason: 'no_around', inputs: [] });
      const n = mainPois.length;
      const nearest = num((distEntry && distEntry.data && distEntry.data.results && distEntry.data.results[0] && distEntry.data.results[0].distance)
        || (mainPois[0] && mainPois[0].distance));
      const bands = '同业态 ≥8 且 <300m → 25；≥8 → 45；3–7 → 65；≤2 且 ≥1km → 85（负向指标，距离可选）';
      let score;
      if (n >= 8) score = (nearest != null && nearest < 300) ? 25 : 45;
      else if (n >= 3) score = 65;
      else score = (nearest == null || nearest >= 1000) ? 85 : 70;
      const basis = [{ n, unitKey: 'business.unit.sameTrade' }].concat(nearest != null ? [{ n: Math.round(nearest), unitKey: 'business.unit.meter' }] : []);
      return dimResult(BUSINESS_INDICATORS[1], { status: 'scored', score, bands, basis, inputs: inputsOf([mainEntry, nearest != null ? distEntry : null]) });
    })();

    const access = (() => {
      const walk = routeSeconds(walkEntry);
      const transit = routeSeconds(transitEntry);
      const drive = routeSeconds(driveEntry);
      const mins = (sec) => (sec == null ? null : Math.round(sec / 60));
      if (!walk && !transit && !drive) {
        const anyDead = [walkEntry, transitEntry, driveEntry].some((e) => e && e.mode === 'unreachable');
        return dimResult(BUSINESS_INDICATORS[2], { status: anyDead ? 'unreachable' : 'missing', reason: anyDead ? 'route_unreachable' : 'no_route', inputs: inputsOf([walkEntry, transitEntry, driveEntry]) });
      }
      const scores = [];
      const basis = [];
      if (walk && walk.duration != null) { scores.push(walk.duration <= 900 ? 85 : walk.duration <= 1200 ? 65 : walk.duration <= 1800 ? 45 : 25); basis.push({ n: mins(walk.duration), unitKey: 'business.unit.minuteWalk' }); }
      if (transit && transit.duration != null) { scores.push(transit.duration <= 2400 ? 85 : transit.duration <= 3600 ? 65 : transit.duration <= 4800 ? 45 : 25); basis.push({ n: mins(transit.duration), unitKey: 'business.unit.minuteTransit' }); }
      if (drive && drive.duration != null) { scores.push(drive.duration <= 1200 ? 85 : drive.duration <= 1800 ? 65 : 50); basis.push({ n: mins(drive.duration), unitKey: 'business.unit.minuteDrive' }); }
      return dimResult(BUSINESS_INDICATORS[2], {
        status: 'scored', score: Math.round(scores.reduce((s, x) => s + x, 0) / scores.length),
        bands: '步行 ≤15min→85 / ≤20→65 / ≤30→45；公交 ≤40min→85 / ≤60→65 / ≤80→45；驾车 ≤20min→85 / ≤30→65；取可用方式均值',
        basis, inputs: inputsOf([walkEntry, transitEntry, driveEntry])
      });
    })();

    const climate = climateSummary(entries);
    const resilience = (() => {
      if (!climate.worst) {
        const anyDead = entries.some((e) => BUSINESS_HAZARDS.includes(e.tool) && e.mode === 'unreachable');
        return dimResult(BUSINESS_INDICATORS[3], { status: anyDead ? 'unreachable' : 'missing', reason: 'no_rated_climate', inputs: inputsOf(climate.entries) });
      }
      let score = BUSINESS_LEVEL_SCORE[climate.worst];
      const careCount = carePois.length;
      if (careCount >= 3) score += 8; else if (careCount >= 1) score += 4;
      score = Math.min(100, score);
      const basis = [{ n: climate.rated, unitKey: 'business.unit.ratedHazard' }].concat(careCount ? [{ n: careCount, unitKey: 'business.unit.carePoi' }] : []);
      return dimResult(BUSINESS_INDICATORS[3], {
        status: 'scored', score,
        bands: '气候最坏等级 low→85 / moderate→65 / high→45 / severe→25；周边医疗/政务 POI ≥3 加 8、≥1 加 4（封顶 100）',
        basis, inputs: inputsOf(climate.entries.concat(careEntry ? [careEntry] : []))
      });
    })();

    const demand = (() => {
      if (mainDead) return dimResult(BUSINESS_INDICATORS[4], { status: 'unreachable', reason: 'around_unreachable', inputs: inputsOf([mainEntry]) });
      if (mainMissing) return dimResult(BUSINESS_INDICATORS[4], { status: 'missing', reason: 'no_around', inputs: [] });
      const n = mainPois.length;
      return dimResult(BUSINESS_INDICATORS[4], {
        status: 'scored', score: bandScore(n, [{ lt: 10, score: 30 }, { lt: 30, score: 55 }, { lt: 60, score: 75 }, { lt: Infinity, score: 90 }]),
        bands: '目标业态命中 <10 → 30；10–29 → 55；30–59 → 75；≥60 → 90（同类聚集度，本项目自算）',
        basis: [{ n, unitKey: 'business.unit.sameTrade' }], inputs: inputsOf([mainEntry])
      });
    })();

    /* 权重与缺失 */
    const dimensions = [footfall, competition, access, resilience, demand];
    const missing = dimensions.filter((d) => d.status !== 'scored');
    const missingWeight = round2(missing.reduce((s, d) => s + d.weight, 0));
    const coverage = round2(1 - missingWeight);
    const verdict = businessVerdict(missingWeight);
    const score = verdict === 'scored' && coverage > 0
      ? Math.round(dimensions.reduce((s, d) => s + (d.score || 0) * d.weight, 0) / coverage)
      : null;
    const confidence = coverage >= 0.9 ? 'high' : coverage >= 0.7 ? 'medium' : 'low';

    const modes = uniq(entries.filter(isAlive).map((e) => e.mode));
    const basisMode = !modes.length ? 'none'
      : modes.length === 1 ? modes[0]
      : (modes.indexOf('realtime') >= 0 ? 'mixed' : modes[modes.length - 1]);

    /* ── 输出二：商圈韧性（木桶最低 + 逐维公开） ── */
    const districtDims = (() => {
      const out = [];
      const cw = climate.worst;
      out.push(cw
        ? { id: 'climate', weight: 0.35, nameKey: 'business.dist.climate.name', status: 'scored', grade: gradeOf(cw), score: null, contributed: true, basis: [{ n: climate.rated, unitKey: 'business.unit.ratedHazard' }], inputs: inputsOf(climate.entries) }
        : { id: 'climate', weight: 0.35, nameKey: 'business.dist.climate.name', status: 'missing', grade: null, score: null, contributed: false, reason: 'no_rated_climate', basis: [], inputs: [] });

      const walk = routeSeconds(walkEntry), transit = routeSeconds(transitEntry), drive = routeSeconds(driveEntry);
      const walkOk = !!(walk && walk.duration != null && walk.duration <= 1200);
      const transitOk = !!(transit && transit.duration != null && transit.duration <= 3600);
      const anyRoute = !!(walk || transit || drive);
      out.push(anyRoute
        ? { id: 'redundancy', weight: 0.20, nameKey: 'business.dist.redundancy.name', status: 'scored', grade: (walkOk && transitOk) ? 'A' : (walkOk || transitOk) ? 'B' : drive ? 'C' : 'D', score: null, contributed: true, basis: [{ n: (walkOk ? 1 : 0) + (transitOk ? 1 : 0), unitKey: 'business.unit.redundantRoute' }], inputs: inputsOf([walkEntry, transitEntry, driveEntry]) }
        : { id: 'redundancy', weight: 0.20, nameKey: 'business.dist.redundancy.name', status: 'missing', grade: null, score: null, contributed: false, reason: 'no_route', basis: [], inputs: [] });

      out.push(careEntry && careEntry.mode !== 'unreachable'
        ? { id: 'emergency', weight: 0.20, nameKey: 'business.dist.emergency.name', status: 'scored', grade: carePois.length >= 3 ? 'A' : carePois.length === 2 ? 'B' : carePois.length === 1 ? 'C' : 'D', score: null, contributed: true, basis: [{ n: carePois.length, unitKey: 'business.unit.carePoi' }], inputs: inputsOf([careEntry]) }
        : { id: 'emergency', weight: 0.20, nameKey: 'business.dist.emergency.name', status: 'missing', grade: null, score: null, contributed: false, reason: 'no_care_search', basis: [], inputs: [] });

      out.push(hubEntry && hubEntry.mode !== 'unreachable'
        ? { id: 'transit', weight: 0.15, nameKey: 'business.dist.transit.name', status: 'scored', grade: (hubPois.length >= 3 && transit) ? 'A' : hubPois.length >= 2 ? 'B' : hubPois.length === 1 ? 'C' : 'D', score: null, contributed: true, basis: [{ n: hubPois.length, unitKey: 'business.unit.hubPoi' }], inputs: inputsOf([hubEntry, transitEntry]) }
        : { id: 'transit', weight: 0.15, nameKey: 'business.dist.transit.name', status: 'missing', grade: null, score: null, contributed: false, reason: 'no_hub_search', basis: [], inputs: [] });

      const driveSec = drive && drive.duration;
      out.push(driveSec != null
        ? { id: 'substitute', weight: 0.10, nameKey: 'business.dist.substitute.name', status: 'scored', grade: driveSec <= 1200 ? 'A' : driveSec <= 1800 ? 'B' : 'C', score: null, contributed: true, basis: [{ n: Math.round(driveSec / 60), unitKey: 'business.unit.minuteDrive' }], inputs: inputsOf([driveEntry]) }
        : { id: 'substitute', weight: 0.10, nameKey: 'business.dist.substitute.name', status: 'missing', grade: null, score: null, contributed: false, reason: 'no_driving', basis: [], inputs: [] });
      return out;
    })();

    const districtMissing = districtDims.filter((d) => d.status !== 'scored');
    const districtMissingWeight = round2(districtMissing.reduce((s, d) => s + d.weight, 0));
    const districtVerdict = businessVerdict(districtMissingWeight);
    const graded = districtDims.filter((d) => d.status === 'scored' && d.grade);
    const grade = districtVerdict === 'scored' && graded.length
      ? graded.reduce((worst, d) => (BUSINESS_GRADE_RANK[d.grade] > BUSINESS_GRADE_RANK[worst] ? d.grade : worst), graded[0].grade)
      : null;

    /* ── 输出三：应急经营预案（仅对有评级证据的灾种生成动作） ── */
    const scenarios = [];
    const unavailable = [];
    for (const tool of BUSINESS_HAZARDS) {
      const e = entries.filter((x) => x.tool === tool).pop();
      const res = (e && e.result) || {};
      const level = res.assessment_status === 'rated' && BUSINESS_LEVELS.includes(res.risk_level) ? res.risk_level : null;
      if (!e) { unavailable.push({ hazard: tool, reason: 'no_call', mode: 'none' }); continue; }
      if (e.mode === 'unreachable') { unavailable.push({ hazard: tool, reason: 'unreachable', mode: 'unreachable' }); continue; }
      if (!level) { unavailable.push({ hazard: tool, reason: String(res.assessment_status || 'insufficient'), mode: e.mode }); continue; }
      const ev = res.evidence || {};
      const advKey = 'ma.advice.' + tool.replace(/^climate_/, '') + '.' + level;
      scenarios.push({
        hazard: tool, level,
        trigger: {
          threshold: String(ev.threshold || ''),
          as_of: String(ev.as_of || res.as_of || ''),
          source: sourceOf(res),
          mode: e.mode,
          stale: !!e.stale
        },
        impacts: ['business.impact.store', 'business.impact.supply', 'business.impact.staff', 'business.impact.cash'],
        actions: [
          { key: advKey, fallback: '' },
          { key: 'business.action.monitor', fallback: '按预案复核阈值与客流变化' },
          { key: 'business.action.altSupply', fallback: '启用第二门店或线上履约作为替代供给' },
          { key: 'business.action.comms', fallback: '对客沟通与营业时间调整提前公示' }
        ],
        monitor: { freqKey: e.mode === 'realtime' ? 'business.freq.daily' : 'business.freq.recheck', mode: e.mode },
        inputs: inputsOf([e])
      });
    }

    /* 平台自带评分/热度只登记，不参与任何分档 */
    const observed = [];
    for (const e of entries) {
      for (const poi of poiArray(e)) {
        const biz = poi && poi.biz_ext;
        if (!biz) continue;
        if (biz.rating != null) observed.push({ tool: e.tool, field: 'biz_ext.rating', value: String(biz.rating), note: 'platform_rating_not_scored' });
        if (biz.cost != null) observed.push({ tool: e.tool, field: 'biz_ext.cost', value: String(biz.cost), note: 'platform_cost_not_scored' });
      }
    }

    return {
      schema: 'business.assessment/1',
      generated_at: now,
      city: String(i.city || ''),
      anchor: i.anchor || null,
      status: verdict,
      selection: {
        status: verdict, score, confidence, coverage, missing_weight: missingWeight,
        basis_mode: basisMode, dimensions, missing: missing.map((d) => ({ id: d.id, weight: d.weight, status: d.status, reason: d.reason }))
      },
      district: {
        status: districtVerdict, grade, coverage: round2(1 - districtMissingWeight),
        missing_weight: districtMissingWeight, dimensions: districtDims,
        missing: districtMissing.map((d) => ({ id: d.id, weight: d.weight, status: d.status, reason: d.reason }))
      },
      playbook: { scenarios, unavailable },
      excluded,
      warnings,
      observed,
      evidence: entries.filter((e) => e.tool !== 'climate_sdg').map((e) => ({
        tool: e.tool, mode: e.mode, source: e.source, as_of: e.as_of, captured_at: e.captured_at, coordsys: e.coordsys, raw: e.raw
      })),
      rates: { indicators: BUSINESS_INDICATORS, district: BUSINESS_DISTRICT, missing_limit: BUSINESS_MISSING_LIMIT },
      disclaimer: BUSINESS_DISCLAIMER
    };
  }

  return {
    assess,
    indicators: BUSINESS_INDICATORS,
    districtDims: BUSINESS_DISTRICT,
    hazards: BUSINESS_HAZARDS,
    levels: BUSINESS_LEVELS,
    missingLimit: BUSINESS_MISSING_LIMIT,
    modes: BUSINESS_MODES.slice(),
    disclaimer: BUSINESS_DISCLAIMER
  };
}
