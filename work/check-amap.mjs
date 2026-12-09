/* 高德通道自测（零外联）：白名单/参数校验、四态、错误码映射、限流、样例重放、GCJ-02 往返。
   预览产物断言在 legacy/build-standalone --check 之后由 --preview 分支执行。

   用法：
     node work/check-amap.mjs            # 全部
     node work/check-amap.mjs --core     # 仅核心
     node work/check-amap.mjs --spec     # 仅规格/坐标
     node work/check-amap.mjs --preview  # 仅预览产物
*/

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createAmapSpec, AMAP_REQUIRED, AMAP_OPTIONAL } from '../supabase/functions/shared/amap-spec.mjs';
import { createAmapSampleReplay, amapCoverageGaps } from '../supabase/functions/shared/amap-samples.mjs';
import { gcj02ToWgs84, wgs84ToGcj02, parseLngLat, assertCoordSys } from '../supabase/functions/shared/coord.mjs';
import { createAmapCore, handleAmapRoute, DATA_MODES, __test } from '../supabase/functions/amap/core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const only = args.has('--spec') ? 'spec' : args.has('--core') ? 'core' : args.has('--preview') ? 'preview' : 'all';

let passed = 0;
function ok(cond, label) { assert.ok(cond, label); passed += 1; }
function eq(a, b, label) { assert.deepEqual(a, b, label); passed += 1; }

/* ── 规格与坐标 ──────────────────────────────────────────────────────────── */

function testSpec() {
  const spec = createAmapSpec();
  eq(spec.toolIds().length, 15, '白名单 15 项（实测冻结：12 核心 + 3 唤端）');
  ok(spec.toolIds().includes('maps_direction_bicycling'), '骑行工具为实测名 maps_direction_bicycling');
  ok(!spec.toolIds().includes('maps_bicycling'), '不保留未实测的旧名');
  eq(spec.normalizeToolName(' MAPS_WEATHER '), 'maps_weather', '工具名归一大小写与空白');
  eq(spec.normalizeToolName('maps_schema_anything'), null, '未登记名称不得通过');
  eq(spec.normalizeToolName('../../etc/passwd'), null, '路径注入不得通过');
  eq(spec.capabilityOf('maps_distance'), 'distance', '能力映射');

  const bad = [
    [{}, 'maps_weather', 'required'],
    [{ city: '北京', extra: 1 }, 'maps_weather', 'unknown field'],
    [{ location: '116.4' }, 'maps_regeocode', 'coord format'],
    [{ location: '116.397428,99.9' }, 'maps_regeocode', 'coord range'],
    [{ keywords: '咖啡', location: '116.397428,39.90923', radius: 0 }, 'maps_around_search', 'radius min'],
    [{ keywords: '咖啡', location: '116.397428,39.90923', radius: '50001' }, 'maps_around_search', 'radius max'],
    [{ keywords: 'x'.repeat(201) }, 'maps_text_search', 'text too long'],
    [{ keywords: '咖啡', location: '116.397428,39.90923', radius: 1000 }, 'maps_around_search', 'radius 必须是字符串（上游 schema）'],
    [{ origin: '116.397428,39.90923', destination: '116.427281,39.903719' }, 'maps_distance', 'distance 需要 origins'],
    [{ orgName: 'x', lineList: [] }, 'maps_schema_personal_map', '空行程列表'],
    [{ orgName: 'x', lineList: [{ title: 'a' }] }, 'maps_schema_personal_map', '行程缺点位'],
    [{ orgName: 'x', lineList: [{ title: 'a', pointInfoList: [{ name: 'b', lon: 116, lat: 39, poiId: 'c', extra: 1 }] }] }, 'maps_schema_personal_map', '嵌套未知字段'],
    [{ lon: '116.4', lat: '39.9', extra: 1 }, 'maps_schema_navi', '唤端未知字段'],
  ];
  for (const [input, tool, label] of bad) {
    ok(!spec.validateArgs(tool, input).ok, '拒绝 ' + label);
  }
  const good = spec.validateArgs('maps_text_search', { keywords: ' 咖啡 ', city: '北京', citylimit: true });
  ok(good.ok, '合法参数通过');
  eq(good.value.keywords, '咖啡', 'trim 生效');
  eq(spec.canonicalArgs({ b: 1, a: ' 2 ' }), '{"a":"2","b":1}', '规范化键排序');
  const pm = spec.validateArgs('maps_schema_personal_map', AMAP_OPTIONAL[2].args);
  ok(pm.ok, '专属地图嵌套参数通过');
  eq(pm.value.lineList[0].pointInfoList[0].poiId, 'B000A83M61', '嵌套字段保真');

  const ll = parseLngLat('116.397428, 39.90923');
  eq([ll.lng, ll.lat], [116.397428, 39.90923], '坐标串解析');
  ok(assertCoordSys('GCJ-02') === 'GCJ-02', '坐标系守卫通过');
  assert.throws(() => assertCoordSys('mars'), '未知坐标系抛错');
  passed += 1;

  /* 天安门：WGS84 → GCJ-02 约 116.3975/39.9087，往返残差应为亚米级 */
  const gcj = wgs84ToGcj02(116.3913, 39.9074);
  ok(Math.abs(gcj.lng - 116.3975) < 1e-3 && Math.abs(gcj.lat - 39.9087) < 1e-3, 'GCJ-02 正向偏移符合公开参考');
  const back = gcj02ToWgs84(gcj.lng, gcj.lat);
  ok(Math.abs(back.lng - 116.3913) < 5e-5 && Math.abs(back.lat - 39.9074) < 5e-5, 'GCJ-02 反解往返残差 < 5m');

  eq(AMAP_REQUIRED.length, 12, '必录清单 12 项');
}

/* ── 核心（注入 fetch，零外联） ──────────────────────────────────────────── */

function jsonResponse(obj, init = {}) {
  return new Response(JSON.stringify(obj), { status: init.status || 200, headers: { 'Content-Type': 'application/json', ...(init.headers || {}) } });
}

function sseResponse(obj, init = {}) {
  return new Response('event: message\ndata: ' + JSON.stringify(obj) + '\n\n', {
    status: init.status || 200, headers: { 'Content-Type': 'text/event-stream', ...(init.headers || {}) },
  });
}

/** 假上游：实现 initialize / notifications/initialized / tools/list / tools/call */
function makeUpstream(opts = {}) {
  const calls = { total: 0, tools: [], init: 0 };
  const sse = !!opts.sse;
  const fetchImpl = async (url, init = {}) => {
    calls.total += 1;
    const body = JSON.parse(init.body || '{}');
    if (body.method === 'initialize') {
      calls.init += 1;
      if (opts.initStatus) return new Response('', { status: opts.initStatus, headers: { 'Content-Type': 'application/json' } });
      const payload = { jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '0' } } };
      return sse
        ? sseResponse(payload, { headers: { 'Mcp-Session-Id': 'sess-1' } })
        : jsonResponse(payload, { headers: { 'Mcp-Session-Id': 'sess-1' } });
    }
    if (body.method === 'notifications/initialized') return new Response('', { status: 202 });
    if (body.method === 'tools/list') {
      return jsonResponse({ jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'maps_weather' }] } });
    }
    if (body.method === 'tools/call') {
      calls.tools.push(body.params && body.params.name);
      if (opts.error) return jsonResponse({ jsonrpc: '2.0', id: body.id, result: { isError: true, content: [{ type: 'text', text: '{"error":"invalid_key"}' }] } });
      const text = JSON.stringify({ status: '1', city: '北京', note: 'fake' });
      const payload = { jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text }] } };
      return sse ? sseResponse(payload) : jsonResponse(payload);
    }
    return jsonResponse({ jsonrpc: '2.0', id: body.id, error: { code: -32601, message: 'no method' } });
  };
  return { fetch: fetchImpl, calls };
}

function envOf(map) { return (name) => (map && map[name]) || ''; }

async function testCore() {
  const KEY = 'test-key';
  const endpoint = 'https://mcp.example.com/mcp';

  /* 1) realtime → cached */
  {
    const up = makeUpstream();
    const core = createAmapCore({ fetch: up.fetch, env: envOf({ AMAP_MCP_WEB_SERVICE_KEY: KEY }), endpoint, now: () => 1_700_000_000_000 });
    const r1 = await core.call('maps_weather', { city: '北京' });
    eq(r1.status, 200, 'realtime 200');
    eq(r1.body.data_mode, 'realtime', 'realtime 标注');
    eq(r1.meta.cache, 'MISS', 'realtime 缓存 MISS');
    const r2 = await core.call('maps_weather', { city: '北京' });
    eq(r2.body.data_mode, 'cached', '第二次 cached');
    eq(r2.meta.cache, 'HIT', 'cached HIT');
    eq(up.calls.tools.length, 1, '缓存命中不打上游');
  }

  /* 2) SSE 解析 */
  {
    const up = makeUpstream({ sse: true });
    const core = createAmapCore({ fetch: up.fetch, env: envOf({ AMAP_MCP_WEB_SERVICE_KEY: KEY }), endpoint, now: () => 1_700_000_000_000 });
    const r = await core.call('maps_weather', { city: '北京' });
    eq(r.body.data_mode, 'realtime', 'SSE 上游可用');
    eq(r.body.data.city, '北京', 'SSE 载荷解析');
  }

  /* 3) 未配置 Key / 端点被拒 */
  {
    const core = createAmapCore({ fetch: makeUpstream().fetch, env: envOf({}), endpoint });
    const r = await core.call('maps_weather', { city: '北京' });
    eq([r.status, r.body.error, r.body.data_mode], [401, 'amap_key_missing', 'unreachable'], 'Key 缺失 → 401 不可达');
    eq(Object.hasOwn(r.body, 'data'), false, '不可达响应没有 data 字段');

    const bad = createAmapCore({ fetch: makeUpstream().fetch, env: envOf({ AMAP_MCP_WEB_SERVICE_KEY: KEY }), endpoint: 'http://mcp.example.com/mcp' });
    const r2 = await bad.call('maps_weather', { city: '北京' });
    eq([r2.status, r2.body.error], [401, 'amap_endpoint_rejected'], 'http 端点被拒');
    const loop = createAmapCore({ fetch: makeUpstream().fetch, env: envOf({ AMAP_MCP_WEB_SERVICE_KEY: KEY }), endpoint: 'https://127.0.0.1/mcp' });
    eq((await loop.call('maps_weather', { city: '北京' })).body.error, 'amap_endpoint_rejected', '环回地址被拒');
  }

  /* 4) 网络不可达 → 502 unreachable，无 data */
  {
    const failing = async () => { throw Object.assign(new Error('refused'), { name: 'TypeError' }); };
    const core = createAmapCore({ fetch: failing, env: envOf({ AMAP_MCP_WEB_SERVICE_KEY: KEY }), endpoint, now: () => 1_700_000_000_000 });
    const r = await core.call('maps_weather', { city: '北京' });
    eq([r.status, r.body.error, r.body.data_mode], [502, 'amap_unreachable', 'unreachable'], '连接失败 → 502 不可达');
    eq(Object.hasOwn(r.body, 'data'), false, '不可达不返回观测值');
  }

  /* 5) 超时 → 504 */
  {
    /* 保留一个 ref 定时器，避免 Node 在 AbortSignal.timeout 的 unref 定时器未触发前就静默退出 */
    const slow = (url, init = {}) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Object.assign(new Error('slow'), { name: 'TimeoutError' })), 4000);
      if (init.signal) init.signal.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(Object.assign(new Error('aborted'), { name: 'TimeoutError' }));
      });
    });
    const core = createAmapCore({ fetch: slow, env: envOf({ AMAP_MCP_WEB_SERVICE_KEY: KEY }), endpoint, timeoutMs: 3000 });
    const t0 = Date.now();
    const r = await core.call('maps_weather', { city: '北京' });
    eq([r.status, r.body.error], [504, 'amap_timeout'], '超时 → 504');
    ok(Date.now() - t0 < 8000, '超时在配置窗口内返回');
  }

  /* 6) 工具自身报错 → 502，错误消息不透传 Key */
  {
    const up = makeUpstream({ error: true });
    const core = createAmapCore({ fetch: up.fetch, env: envOf({ AMAP_MCP_WEB_SERVICE_KEY: KEY }), endpoint, now: () => 1_700_000_000_000 });
    const r = await core.call('maps_weather', { city: '北京' });
    eq([r.status, r.body.error], [502, 'amap_tool_error'], '工具错误 → 502');
    ok(!JSON.stringify(r.body).includes(KEY), '响应不含 Key');
  }

  /* 7) 上游 5xx 有缓存 → cached + stale（把时钟推进到 TTL 之外、2×TTL 之内） */
  {
    let phase = 'ok';
    let t = 1_700_000_000_000;
    const up = makeUpstream();
    const flakyFetch = (u, i) => (phase === 'ok' ? up.fetch(u, i) : Promise.reject(Object.assign(new Error('boom'), { name: 'TypeError' })));
    const core = createAmapCore({ fetch: flakyFetch, env: envOf({ AMAP_MCP_WEB_SERVICE_KEY: KEY }), endpoint, now: () => t });
    await core.call('maps_weather', { city: '北京' });
    phase = 'down';
    t += 15 * 60_000;
    const r = await core.call('maps_weather', { city: '北京' });
    eq([r.status, r.body.data_mode, r.meta.cache], [200, 'cached', 'STALE'], '上游故障时回退缓存');
    eq(r.body.stale, true, '标注 stale');
  }

  /* 8) 限流（自建）：第 7 次不同参数 → 429 */
  {
    const up = makeUpstream();
    const core = createAmapCore({ fetch: up.fetch, env: envOf({ AMAP_MCP_WEB_SERVICE_KEY: KEY }), endpoint, now: () => 1_700_000_000_000 });
    for (let i = 0; i < 6; i++) await core.call('maps_weather', { city: '北京' + i });
    const r = await core.call('maps_weather', { city: '北京6' });
    eq([r.status, r.body.error], [429, 'amap_rate_limited'], '自建令牌桶第 7 次限流');
    ok(Number(r.meta.retryAfter) >= 1, '附 Retry-After');
  }

  /* 9) 样例模式：命中 → frozen-sample；缺失 → unreachable */
  {
    const manifest = {
      version: 1, captured_at: '2026-12-01T00:00:00.000Z',
      tools: [{ tool: 'maps_weather', args: { city: '北京' }, file: 'samples/a.json', fetched_at: '2026-12-01T00:00:00.000Z' }],
    };
    const spec = createAmapSpec();
    const replay = createAmapSampleReplay(manifest, (file) => (file === 'samples/a.json' ? JSON.stringify({ city: '北京' }) : null), spec.canonicalArgs);
    const core = createAmapCore({ sampleMode: true, sampleReplay: replay, env: envOf({}), endpoint });
    const r = await core.call('maps_weather', { city: '北京' });
    eq([r.status, r.body.data_mode, r.body.cache], [200, 'frozen-sample', 'NONE'], '样例命中 → frozen-sample');
    eq(r.body.captured_at, '2026-12-01T00:00:00.000Z', '带采集时间');
    const miss = await core.call('maps_direction_driving', { origin: '116.397428,39.90923', destination: '116.427281,39.903719' });
    eq([miss.status, miss.body.error, miss.body.data_mode], [502, 'frozen_sample_missing', 'unreachable'], '样例缺失 → 不可达');
    eq(Object.hasOwn(miss.body, 'data'), false, '样例缺失不伪造数据');
    eq(amapCoverageGaps(manifest, [{ tool: 'maps_weather', args: { city: '北京' } }], spec.canonicalArgs).length, 0, '覆盖校验通过');
    eq(amapCoverageGaps(manifest, AMAP_REQUIRED, spec.canonicalArgs).length, 11, '覆盖校验报缺');
  }

  /* 10) 状态：未探测=unreachable(not_probed)，探测成功=realtime */
  {
    const up = makeUpstream();
    const core = createAmapCore({ fetch: up.fetch, env: envOf({ AMAP_MCP_WEB_SERVICE_KEY: KEY }), endpoint, now: () => 1_700_000_000_000 });
    const s0 = core.status();
    eq([s0.mode, s0.reason, s0.configured], ['unreachable', 'not_probed', true], '未探测如实标注');
    const s1 = await core.statusLive();
    eq(s1.mode, 'realtime', '探测成功 → realtime');
    eq(s1.endpoint, 'https://mcp.example.com/mcp', '状态端点不含 key');
    ok(!JSON.stringify(s1).includes(KEY), '状态不含 Key');
    eq(DATA_MODES.includes(s1.mode), true, '状态 mode 属于四态');
  }

  /* 11) 路由：405 / 404 / 413 / 403 */
  {
    const core = createAmapCore({ sampleMode: true, env: envOf({}), endpoint });
    const base = 'http://127.0.0.1:8787';
    const getTool = await handleAmapRoute(new Request(base + '/api/amap/maps_weather', { method: 'GET' }), core);
    eq(getTool.status, 405, '工具路由拒绝 GET');
    const noRoute = await handleAmapRoute(new Request(base + '/api/amap/', { method: 'GET' }), core);
    eq(noRoute.status, 404, '空路由 404');
    const big = await handleAmapRoute(new Request(base + '/api/amap/maps_weather', { method: 'POST', body: 'x'.repeat(17 * 1024) }), core);
    eq(big.status, 413, '超大体 413');
    const badTool = await handleAmapRoute(new Request(base + '/api/amap/maps_schema_anything', { method: 'POST', body: '{}' }), core);
    eq([badTool.status, (await badTool.json()).error], [403, 'tool_not_allowed'], '未登记工具 403');
    const badJson = await handleAmapRoute(new Request(base + '/api/amap/maps_weather', { method: 'POST', body: '{' }), core);
    eq(badJson.status, 400, '坏 JSON 400');
    const okGet = await handleAmapRoute(new Request(base + '/api/amap/status', { method: 'GET' }), core);
    eq((await okGet.json()).mode, 'frozen-sample', '样例模式 status');
  }

  /* 12) 端点/日志脱敏 */
  {
    eq(__test.scrub('https://mcp.amap.com/mcp?key=abcdef&x=1'), 'https://mcp.amap.com/mcp?key=[redacted]&x=1', 'scrub 抹掉 key');
    eq(__test.assertPublicHttpsUrl('http://x.com/mcp'), null, 'http 拒绝');
    eq(__test.assertPublicHttpsUrl('https://10.0.0.1/mcp'), null, '私网拒绝');
    ok(__test.assertPublicHttpsUrl('https://mcp.amap.com/mcp') instanceof URL, '官方端点放行');
  }
}

/* ── 预览产物 ────────────────────────────────────────────────────────────── */

async function testPreview() {
  const htmlPath = path.join(ROOT, 'offline-preview', '高德空间智能商业决策哨兵-离线预览.html');
  if (!existsSync(htmlPath)) { console.log('[skip] 旧页预览产物不存在（旧页与 work/legacy/ 已于 2026-12-09 删除，本检查不再适用）'); return; }
  const html = readFileSync(htmlPath, 'utf8');
  ok(html.includes('ge-preview-amap'), '内联高德样例块存在');
  ok(!html.includes('mcp.amap.com'), '预览不含在线 MCP 端点');
  ok(!html.includes('AMAP_MCP_WEB_SERVICE_KEY'), '预览不含 Key 变量名');
  ok(!html.includes('@amap-lbs/') && !html.includes('dist/cli/index.js'), '预览不含 CLI 代码与包路径');
  ok(html.includes('declaration-only'), '预览只声明 Skill/CLI，不执行');
  ok(html.includes('frozen-sample'), '预览声明 frozen-sample');
}

(async () => {
  if (only === 'spec' || only === 'all') { testSpec(); console.log('[spec/coord] 通过'); }
  if (only === 'core' || only === 'all') { await testCore(); console.log('[core] 通过'); }
  if (only === 'preview' || only === 'all') { await testPreview(); console.log('[preview] 通过'); }
  console.log(`[amap] 全部通过：${passed} 项断言`);
})().catch((err) => {
  console.error('[amap] 失败：', err && err.message ? err.message : err);
  process.exit(1);
});
