/* 高德地图 MCP 代理核心（仅 Node 本地服务使用，不进单文件预览）。
 *
 * 契约：
 *   - 上游 = 高德官方 MCP Server（Streamable HTTP，推荐端点 https://mcp.amap.com/mcp?key=<Web服务Key>）。
 *   - Key 只从环境变量读取（AMAP_MCP_WEB_SERVICE_KEY 优先，AMAP_WEBSERVICE_KEY 兼容回退），
 *     只在服务端拼进上游 URL；不出现在任何响应体、响应头、日志或前端可读配置里。
 *   - 工具白名单与参数取值域来自 shared/amap-spec.mjs（单一事实源），本文件不另写一份清单。
 *   - 数据模式四态：realtime / cached / frozen-sample / unreachable。不可达一律返回 unreachable，
 *     响应里没有 data 字段——不得把缺测写成 0、空数组或“无风险”。
 *   - 缓存与限流均为**自建防护**（本机进程内），不是高德官方配额；官方配额/计费以控制台为准。
 *   - 本模块不写日志；错误详情出站前只保留错误码与脱敏后的短消息。
 *
 * 仅依赖 Web 标准 API（fetch / Request / Response / Headers / AbortSignal / TextEncoder），
 * 便于 Node 与 Deno 共用，也便于在 Node 侧用注入 fetch 做零外联单测。
 */

import { createAmapSpec, AMAP_DISCLAIMER } from '../shared/amap-spec.mjs';
import { createAmapSampleReplay } from '../shared/amap-samples.mjs';

export const DATA_MODES = ['realtime', 'cached', 'frozen-sample', 'unreachable'];

const DEFAULT_ENDPOINT = 'https://mcp.amap.com/mcp';
const DEFAULT_TIMEOUT_MS = 12000;
const PROTOCOL_VERSION = '2025-06-18';
const MAX_BODY_BYTES = 16 * 1024;
const CACHE_MAX = 200;
const RATE_CAPACITY = 24;          /* 突发上限（自建）：对齐选址工作台 3 候选 × 8 次预算 */
const RATE_REFILL_PER_MIN = 60;   /* 补充速率（自建）：约 1 次/秒，不替代高德官方配额 */

const TTL_MS = {
  maps_weather: 10 * 60_000,
  maps_text_search: 5 * 60_000,
  maps_around_search: 5 * 60_000,
  maps_search_detail: 5 * 60_000,
  maps_direction_bicycling: 5 * 60_000,
  maps_direction_walking: 5 * 60_000,
  maps_direction_driving: 5 * 60_000,
  maps_direction_transit_integrated: 5 * 60_000,
  maps_distance: 60_000,
  maps_geo: 24 * 3600_000,
  maps_regeocode: 24 * 3600_000,
  maps_ip_location: 6 * 3600_000,
};

function envGet(name) {
  try {
    if (typeof process !== 'undefined' && process.env) return process.env[name] || '';
    if (typeof Deno !== 'undefined' && Deno.env) return Deno.env.get(name) || '';
  } catch { /* 环境不可读按未配置处理 */ }
  return '';
}

/* 出站端点守卫：只允许 https 公网地址（Key 在 query 里，http 等于明文外发） */
function assertPublicHttpsUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase();
  if (!host) return null;
  const bare = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (bare === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (bare.includes(':') && (bare === '::1' || bare === '::' || /^(f[cd]|fe80)/.test(bare))) return null;
  if (/^127\.|^10\.|^192\.168\.|^169\.254\.|^0\.|^2[2-5]\d\./.test(bare)) return null;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(bare)) return null;
  return url;
}

function scrub(message) {
  return String(message == null ? '' : message)
    .replace(/key=[^&\s"']+/gi, 'key=[redacted]')
    .replace(/([?&])(?:key|token|apikey)=[^&\s"']*/gi, '$1key=[redacted]')
    .slice(0, 160);
}

function responseOf(status, body, meta = {}) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'x-ge-mode',
  });
  if (meta.dataMode) headers.set('x-amap-data-mode', meta.dataMode);
  if (meta.cache) headers.set('x-amap-cache', meta.cache);
  if (meta.retryAfter) headers.set('Retry-After', String(meta.retryAfter));
  return new Response(JSON.stringify(body), { status, headers });
}

export function createAmapCore(options = {}) {
  const spec = options.spec || createAmapSpec();
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  const env = typeof options.env === 'function' ? options.env : envGet;
  const fetchImpl = typeof options.fetch === 'function' ? options.fetch : (...args) => fetch(...args);
  const timeoutRaw = options.timeoutMs != null ? Number(options.timeoutMs) : Number(env('AMAP_MCP_TIMEOUT_MS'));
  const timeoutMs = clampInt(Number.isFinite(timeoutRaw) && timeoutRaw > 0 ? timeoutRaw : DEFAULT_TIMEOUT_MS,
    DEFAULT_TIMEOUT_MS, 3000, 30000);
  const endpointRaw = String(options.endpoint || env('AMAP_MCP_URL') || DEFAULT_ENDPOINT).trim();
  const endpoint = assertPublicHttpsUrl(endpointRaw);

  const sampleMode = !!options.sampleMode;
  /* 仅录制脚本可关限流（服务端永远用默认 true）；限流本身是自建防护，不是官方配额 */
  const rateLimit = options.rateLimit !== false;
  const sampleReplay = options.sampleReplay || null;
  const sampleInfo = sampleReplay ? sampleReplay.describe() : null;
  const canon = spec.canonicalArgs;

  const state = {
    sessions: new Map(),   /* keyHash -> { sessionId, protocolVersion, at, state } */
    toolsList: null,
    cache: new Map(),      /* tool|canonicalArgs -> { at, body, ttl } */
    last: null,            /* { at, tool, ok, mode, error } */
    bucket: { tokens: RATE_CAPACITY, at: null },
    idSeq: 0,
  };

  function keyOf() {
    const a = env('AMAP_MCP_WEB_SERVICE_KEY').trim();
    if (a) return { key: a, source: 'env:AMAP_MCP_WEB_SERVICE_KEY' };
    const b = env('AMAP_WEBSERVICE_KEY').trim();
    if (b) return { key: b, source: 'env:AMAP_WEBSERVICE_KEY' };
    /* 兼容回退：项目 .env 只有 AMAP_KEY 时可用它（本机已实测该 Key 可通过 MCP 鉴权）；
       任何情况下都只从服务端环境读取，进不了前端 */
    const c = env('AMAP_KEY').trim();
    if (c) return { key: c, source: 'env:AMAP_KEY' };
    return { key: '', source: null };
  }

  function keyHash(key) {
    let h = 0x811c9dc5;
    for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = (h * 0x01000193) >>> 0; }
    return h.toString(36);
  }

  /** 自建令牌桶；返回 0 表示放行，否则返回建议 Retry-After 秒数 */
  function takeToken() {
    if (!rateLimit) return 0;
    const t = now();
    if (state.bucket.at == null) state.bucket.at = t;
    const elapsed = Math.max(0, t - state.bucket.at);
    state.bucket.tokens = Math.min(RATE_CAPACITY, state.bucket.tokens + elapsed * (RATE_REFILL_PER_MIN / 60_000));
    state.bucket.at = t;
    if (state.bucket.tokens >= 1) { state.bucket.tokens -= 1; return 0; }
    const need = (1 - state.bucket.tokens) * 60_000 / RATE_REFILL_PER_MIN;
    return Math.max(1, Math.ceil(need / 1000));
  }

  function cacheGet(cacheKey) {
    const hit = state.cache.get(cacheKey);
    if (!hit) return null;
    const age = now() - hit.at;
    if (age <= hit.ttl) return { ...hit, age, stale: false };
    if (age <= hit.ttl * 2) return { ...hit, age, stale: true };
    state.cache.delete(cacheKey);
    return null;
  }
  function cacheSet(cacheKey, body, ttl) {
    if (state.cache.size >= CACHE_MAX) state.cache.delete(state.cache.keys().next().value);
    state.cache.set(cacheKey, { at: now(), body, ttl });
  }

  /* ── JSON-RPC over Streamable HTTP ─────────────────────────────────────── */

  function parseSse(text, wantId) {
    const frames = String(text).split(/\r?\n\r?\n/);
    for (const frame of frames) {
      const dataLines = frame.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim());
      if (!dataLines.length) continue;
      let msg;
      try { msg = JSON.parse(dataLines.join('\n')); } catch { continue; }
      if (!msg || typeof msg !== 'object') continue;
      if (wantId == null) return msg;
      const list = Array.isArray(msg) ? msg : [msg];
      const hit = list.find((m) => m && m.id === wantId);
      if (hit) return hit;
    }
    return null;
  }

  async function mcpPost(key, payload, session) {
    if (!endpoint) throw Object.assign(new Error('endpoint rejected'), { code: 'amap_endpoint_rejected' });
    const url = new URL(endpoint.href);
    url.searchParams.set('key', key);
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    if (session && session.sessionId) headers['Mcp-Session-Id'] = session.sessionId;
    if (session && session.protocolVersion) headers['MCP-Protocol-Version'] = session.protocolVersion;
    let res;
    try {
      res = await fetchImpl(url.href, {
        method: 'POST', headers, body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const name = err && err.name;
      throw Object.assign(new Error(name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'unreachable'), {
        code: name === 'TimeoutError' || name === 'AbortError' ? 'amap_timeout' : 'amap_unreachable',
      });
    }
    if (!res.ok) {
      throw Object.assign(new Error('upstream HTTP ' + res.status), {
        code: 'amap_unreachable', httpStatus: res.status,
        sessionExpired: res.status === 404 || res.status === 400,
      });
    }
    const sid = res.headers.get('mcp-session-id') || null;
    const ctype = String(res.headers.get('content-type') || '').toLowerCase();
    let message = null;
    if (payload.id === undefined) {
      try { await res.text(); } catch { /* 通知响应体可空 */ }
    } else if (ctype.includes('text/event-stream')) {
      const text = await res.text();
      if (text.length > 2 * 1024 * 1024) throw Object.assign(new Error('sse too large'), { code: 'amap_unreachable' });
      message = parseSse(text, payload.id);
    } else {
      const text = await res.text();
      if (text.length > 4 * 1024 * 1024) throw Object.assign(new Error('response too large'), { code: 'amap_unreachable' });
      try { message = text ? JSON.parse(text) : null; } catch { message = null; }
    }
    return { message, sessionId: sid };
  }

  async function ensureSession(key) {
    const h = keyHash(key);
    const cur = state.sessions.get(h);
    if (cur && cur.sessionId) return cur;
    state.idSeq += 1;
    const init = await mcpPost(key, {
      jsonrpc: '2.0', id: 'init-' + state.idSeq, method: 'initialize',
      params: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        clientInfo: { name: 'earth-showroom-amap-proxy', version: '1.0.0' },
      },
    }, null);
    const msg = init && init.message;
    if (!msg || msg.error || !msg.result) throw Object.assign(new Error('initialize failed'), { code: 'amap_tool_error' });
    const sess = {
      sessionId: init.sessionId || (msg.result && msg.result.sessionId) || '',
      protocolVersion: (msg.result && msg.result.protocolVersion) || PROTOCOL_VERSION,
      at: now(),
    };
    state.sessions.set(h, sess);
    /* initialized 通知：失败不阻断（部分实现可省略） */
    await mcpPost(key, { jsonrpc: '2.0', method: 'notifications/initialized' }, sess).catch(() => {});
    return sess;
  }

  function invalidateSession(key) { state.sessions.delete(keyHash(key)); }

  async function listTools() {
    if (state.toolsList) return state.toolsList;
    const { key } = keyOf();
    if (!key) return null;
    const sess = await ensureSession(key);
    state.idSeq += 1;
    const out = await mcpPost(key, { jsonrpc: '2.0', id: 'list-' + state.idSeq, method: 'tools/list', params: {} }, sess);
    const result = out && out.message && out.message.result;
    if (result && Array.isArray(result.tools)) {
      state.toolsList = result.tools.map((t) => t && t.name).filter((n) => typeof n === 'string');
    }
    return state.toolsList;
  }

  function normalizePayload(result) {
    if (!result) return { data: null, normalized: false };
    if (result.structuredContent != null) return { data: result.structuredContent, normalized: true };
    const first = Array.isArray(result.content) ? result.content.find((c) => c && c.type === 'text') : null;
    if (first && typeof first.text === 'string') {
      const text = first.text;
      try { return { data: JSON.parse(text), normalized: true }; } catch { return { data: { raw_text: text }, normalized: false }; }
    }
    return { data: null, normalized: false };
  }

  /* ── 对外调用 ──────────────────────────────────────────────────────────── */

  function fail(status, error, extra = {}) {
    const body = {
      ok: false, error, message: extra.message || error,
      tool: extra.tool || null, capability: extra.capability || null,
      data_mode: 'unreachable', reason: extra.reason || error,
      sources: [], fetched_at: null, disclaimer: AMAP_DISCLAIMER,
    };
    state.last = { at: new Date(now()).toISOString(), tool: extra.tool || null, ok: false, mode: 'unreachable', error };
    return { status, body, meta: { dataMode: 'unreachable', cache: 'NONE', retryAfter: extra.retryAfter } };
  }

  async function call(tool, args) {
    const toolId = spec.normalizeToolName(tool);
    if (!toolId) return fail(403, 'tool_not_allowed', { tool: String(tool || '').slice(0, 48), reason: 'tool_not_allowed' });
    const capability = spec.capabilityOf(toolId);
    const v = spec.validateArgs(toolId, args);
    if (!v.ok) return fail(400, 'invalid_params', { tool: toolId, capability, message: v.field + ': ' + v.message, reason: 'invalid_params' });

    /* 离线 / 单请求 mock：只重放冻结样例，不触上游、不计限流 */
    if (sampleMode) {
      if (!sampleReplay) return fail(502, 'frozen_sample_missing', { tool: toolId, capability, reason: 'frozen_sample_missing' });
      const hit = await sampleReplay.replay(toolId, v.value);
      if (!hit) return fail(502, 'frozen_sample_missing', { tool: toolId, capability, reason: 'frozen_sample_missing' });
      const body = {
        ok: true, tool: toolId, capability,
        data_mode: 'frozen-sample', cache: 'NONE', stale: false,
        fetched_at: (hit.row && hit.row.fetched_at) || sampleReplay.capturedAt,
        as_of: (hit.row && hit.row.fetched_at) || sampleReplay.capturedAt,
        captured_at: sampleReplay.capturedAt,
        source: sourceOf(), sources: [sourceOf()],
        coordsys: coordsysOf(toolId), normalized: true,
        data: parseSample(hit.raw), disclaimer: AMAP_DISCLAIMER,
      };
      state.last = { at: new Date(now()).toISOString(), tool: toolId, ok: true, mode: 'frozen-sample', error: null };
      return { status: 200, body, meta: { dataMode: 'frozen-sample', cache: 'NONE' } };
    }

    const { key, source } = keyOf();
    if (!key) return fail(401, 'amap_key_missing', { tool: toolId, capability, message: '服务端未配置高德 Web 服务 Key', reason: 'amap_key_missing' });
    if (!endpoint) return fail(401, 'amap_endpoint_rejected', { tool: toolId, capability, message: 'AMAP_MCP_URL 必须是 https 公网地址', reason: 'amap_endpoint_rejected' });

    const cacheKey = toolId + '|' + canon(v.value);
    const cached = cacheGet(cacheKey);
    if (cached && !cached.stale) {
      const body = { ...cached.body, data_mode: 'cached', cache: 'HIT', stale: false, fetched_at: cached.body.fetched_at || new Date(cached.at).toISOString() };
      state.last = { at: new Date(now()).toISOString(), tool: toolId, ok: true, mode: 'cached', error: null };
      return { status: 200, body, meta: { dataMode: 'cached', cache: 'HIT' } };
    }

    const retryAfter = takeToken();
    if (retryAfter) return fail(429, 'amap_rate_limited', { tool: toolId, capability, message: '本机自建限流已触发（非高德官方配额）', reason: 'amap_rate_limited', retryAfter });

    let attempt = 0;
    let lastErr = null;
    while (attempt < 2) {
      attempt += 1;
      try {
        const sess = await ensureSession(key);
        state.idSeq += 1;
        const out = await mcpPost(key, {
          jsonrpc: '2.0', id: 'call-' + state.idSeq, method: 'tools/call',
          params: { name: toolId, arguments: v.value },
        }, sess);
        const msg = out && out.message;
        if (!msg) throw Object.assign(new Error('empty response'), { code: 'amap_unreachable' });
        if (msg.error) throw Object.assign(new Error(scrub(msg.error.message || 'json-rpc error')), { code: 'amap_tool_error' });
        if (msg.result && msg.result.isError) {
          const payload = normalizePayload(msg.result);
          throw Object.assign(new Error(scrub(normalizeText(payload.data) || 'tool error')), { code: 'amap_tool_error' });
        }
        const payload = normalizePayload(msg.result);
        const fetchedAt = new Date(now()).toISOString();
        const body = {
          ok: true, tool: toolId, capability,
          data_mode: 'realtime', cache: 'MISS', stale: false,
          fetched_at: fetchedAt, as_of: fetchedAt,
          source: sourceOf(source), sources: [sourceOf(source)],
          coordsys: coordsysOf(toolId), normalized: payload.normalized,
          data: payload.data, disclaimer: AMAP_DISCLAIMER,
        };
        cacheSet(cacheKey, body, TTL_MS[toolId] || 5 * 60_000);
        state.last = { at: fetchedAt, tool: toolId, ok: true, mode: 'realtime', error: null };
        return { status: 200, body, meta: { dataMode: 'realtime', cache: 'MISS' } };
      } catch (err) {
        lastErr = err;
        /* 只对“会话失效 / 网络类暂时性错误”重试一次；工具自身返回错误不重试（避免放大配额消耗） */
        if (err && err.sessionExpired && attempt === 1) { invalidateSession(key); continue; }
        if (attempt === 1 && err && (err.code === 'amap_unreachable' || err.code === 'amap_timeout')) continue;
        break;
      }
    }

    const stale = cached && cached.stale ? cached : null;
    if (stale) {
      const body = { ...stale.body, data_mode: 'cached', cache: 'STALE', stale: true, fetched_at: stale.body.fetched_at };
      state.last = { at: new Date(now()).toISOString(), tool: toolId, ok: true, mode: 'cached', error: (lastErr && lastErr.code) || 'amap_unreachable' };
      return { status: 200, body, meta: { dataMode: 'cached', cache: 'STALE' } };
    }
    const code = (lastErr && lastErr.code) || 'amap_unreachable';
    if (code === 'amap_timeout') return fail(504, 'amap_timeout', { tool: toolId, capability, message: '高德 MCP 上游超时', reason: 'amap_timeout' });
    if (code === 'amap_tool_error') return fail(502, 'amap_tool_error', { tool: toolId, capability, message: (lastErr && lastErr.message) || '高德工具返回错误', reason: 'amap_tool_error' });
    return fail(502, 'amap_unreachable', { tool: toolId, capability, message: '高德 MCP 上游当前不可达', reason: code });
  }

  function sourceOf(keySource) {
    return {
      name: '高德地图 MCP Server',
      url: 'https://lbs.amap.com/api/mcp-server/summary',
      license: '高德开放平台服务条款',
      key_source: keySource || (sampleMode ? 'none:frozen-sample' : null),
    };
  }

  function coordsysOf(toolId) {
    return ['maps_geo', 'maps_regeocode', 'maps_around_search', 'maps_text_search', 'maps_search_detail',
      'maps_direction_bicycling', 'maps_direction_walking', 'maps_direction_driving', 'maps_direction_transit_integrated', 'maps_distance']
      .includes(toolId) ? 'GCJ-02' : null;
  }

  function normalizeText(data) {
    if (data == null) return '';
    if (typeof data === 'string') return data;
    try { return JSON.stringify(data); } catch { return ''; }
  }

  function parseSample(raw) {
    try { return JSON.parse(raw); } catch { return { raw_text: String(raw).slice(0, 4000) }; }
  }

  function hasFreshCache() {
    for (const hit of state.cache.values()) if ((now() - hit.at) <= hit.ttl * 2) return true;
    return false;
  }

  /** 状态快照（同步，不做探测）：判定规则与文档一致，供测试与已探测过的场景使用 */
  function status() {
    const { key, source } = keyOf();
    const last = state.last;
    const recent = last && (now() - Date.parse(last.at)) < 5 * 60_000;
    let mode = 'unreachable';
    let reason = null;
    if (sampleMode) { mode = 'frozen-sample'; }
    else if (!key) { mode = 'unreachable'; reason = 'amap_key_missing'; }
    else if (!endpoint) { mode = 'unreachable'; reason = 'amap_endpoint_rejected'; }
    else if (!last) { mode = 'unreachable'; reason = 'not_probed'; }
    else if (recent && last.ok && last.mode === 'realtime') mode = 'realtime';
    else if (recent && last.ok && last.mode === 'cached') mode = 'cached';
    else if (hasFreshCache()) mode = 'cached';
    else { mode = 'unreachable'; reason = (last && last.error) || 'not_probed'; }
    const session = state.sessions.get(keyHash(key));
    const s = {
      ok: true, service: 'amap', mode, data_mode: mode, reason,
      configured: !!key, key_source: source,
      endpoint: endpoint ? endpoint.origin + endpoint.pathname : scrub(endpointRaw),
      protocol: session ? session.protocolVersion : PROTOCOL_VERSION,
      tools: { total: spec.toolIds().length, groups: spec.GROUPS, unverified: [] },
      session: session ? { state: 'ready', age_s: Math.round((now() - session.at) / 1000) } : { state: 'none' },
      cache: { entries: state.cache.size, max: CACHE_MAX, ttls: TTL_MS },
      rate: { capacity: RATE_CAPACITY, refill_per_min: RATE_REFILL_PER_MIN, tokens: Math.floor(state.bucket.tokens), note: '自建防护，非高德官方配额' },
      last,
      samples: sampleInfo || { captured_at: null, count: 0, tools: [] },
      disclaimer: AMAP_DISCLAIMER,
    };
    return s;
  }

  /** 状态+探测：同进程 60s 内复用结论，避免健康检查/面板反复打上游 */
  async function statusLive(force = false) {
    if (sampleMode) return status();
    const { key } = keyOf();
    if (!key || !endpoint) return status();
    const last = state.last;
    if (!force && last && (now() - Date.parse(last.at)) < 60_000) return status();
    try {
      await listTools();
      state.last = { at: new Date(now()).toISOString(), tool: null, ok: true, mode: 'realtime', error: null, probe: 'tools/list' };
    } catch (err) {
      state.last = { at: new Date(now()).toISOString(), tool: null, ok: false, mode: 'unreachable', error: (err && err.code) || 'amap_unreachable', probe: 'tools/list' };
    }
    return status();
  }

  return { call, status, statusLive, listTools, spec, sampleMode, keySource: () => keyOf().source };
}

/** 路由分发：/api/amap/status、/api/amap/tools、/api/amap/<tool> */
export async function handleAmapRoute(req, core) {
  let pathname = '';
  try { pathname = new URL(req.url).pathname; } catch { /* 404 */ }
  const m = pathname.match(/\/amap\/([A-Za-z0-9_-]+)\/?$/);
  const sub = m ? m[1] : '';
  const method = req.method || 'GET';

  if (!sub) {
    return responseOf(404, { ok: false, error: 'unknown_route', message: '未知高德路由', data_mode: 'unreachable' }, { dataMode: 'unreachable' });
  }
  if (sub === 'status') {
    if (method !== 'GET' && method !== 'HEAD') return responseOf(405, { ok: false, error: 'method_not_allowed', data_mode: 'unreachable' }, { dataMode: 'unreachable' });
    const s = await core.statusLive();
    return responseOf(200, s, { dataMode: s.mode });
  }
  if (sub === 'tools') {
    if (method !== 'GET' && method !== 'HEAD') return responseOf(405, { ok: false, error: 'method_not_allowed', data_mode: 'unreachable' }, { dataMode: 'unreachable' });
    return responseOf(200, {
      ok: true, service: 'amap', data_mode: core.sampleMode ? 'frozen-sample' : 'realtime',
      tools: core.spec.describe(), groups: core.spec.GROUPS, disclaimer: AMAP_DISCLAIMER,
    }, { dataMode: core.sampleMode ? 'frozen-sample' : 'realtime' });
  }
  if (method !== 'POST') {
    return responseOf(405, { ok: false, error: 'method_not_allowed', message: '工具调用只接受 POST', data_mode: 'unreachable' }, { dataMode: 'unreachable' });
  }
  let text = '';
  try { text = await req.text(); } catch { text = ''; }
  if (text.length > MAX_BODY_BYTES) {
    return responseOf(413, { ok: false, error: 'body_too_large', message: '请求体过大（≤16KB）', data_mode: 'unreachable' }, { dataMode: 'unreachable' });
  }
  let args = {};
  if (text.trim()) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        args = (parsed.arguments && typeof parsed.arguments === 'object' && !Array.isArray(parsed.arguments)) ? parsed.arguments : parsed;
      } else {
        return responseOf(400, { ok: false, error: 'invalid_params', message: '请求体必须是 JSON 对象', data_mode: 'unreachable' }, { dataMode: 'unreachable' });
      }
    } catch {
      return responseOf(400, { ok: false, error: 'invalid_params', message: '请求体不是合法 JSON', data_mode: 'unreachable' }, { dataMode: 'unreachable' });
    }
  }
  const out = await core.call(sub, args);
  return responseOf(out.status, out.body, out.meta);
}

function clampInt(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export const __test = { assertPublicHttpsUrl, scrub, clampInt };

