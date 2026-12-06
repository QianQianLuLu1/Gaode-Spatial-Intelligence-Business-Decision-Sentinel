#!/usr/bin/env node
/* work/build-demo-samples.mjs —— 第 8 阶段演示场景的高德冻结样例录制器
 *
 * 目的：商业决策台的「长沙三选点」在离线 / 单文件预览里也能给出可比对的空间证据，
 * 而不是所有维度一起落到不可达。录制内容与页面预设**同源**：
 *   - 地址串、关键词、半径都从 index.html 的 data-amap-demo 块读取（单一事实源，不手抄）；
 *   - 路径目的地取「最近交通枢纽」POI 的坐标，与前端 maDeriveRouteSteps 的派生规则一致。
 *
 * 用法：
 *   node work/build-demo-samples.mjs            # 录制（需 .env 中可用的高德 Web 服务 Key）
 *   node work/build-demo-samples.mjs --check    # 零联网：校验三选点样例是否齐备
 *
 * 约束：
 *   - 只补录，不覆盖既有 15 项核心样例（manifest 按 tool+args_key 合并）；
 *   - 失败的工具写入 manifest.failures，不写假样例；
 *   - 样例与清单都不含 Key。
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createAmapSpec } from '../../supabase/functions/shared/amap-spec.mjs';
import { createAmapCore } from '../../supabase/functions/amap/core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT_DIR = path.join(ROOT, 'data', 'samples', 'amap');
const SAMPLE_DIR = path.join(OUT_DIR, 'samples');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');
const INDEX_PATH = existsSync(path.join(ROOT, 'index.html'))
  ? path.join(ROOT, 'index.html')
  : path.join(ROOT, 'legacy', 'index-2026-12-05.html');
const CITY_ZH = '长沙';
const RADIUS = '1500';
const HUB_FALLBACK = '公交站';

const argv = process.argv.slice(2);
const CHECK = argv.includes('--check');

function loadAmapEnv() {
  if (process.env.AMAP_MCP_WEB_SERVICE_KEY || process.env.AMAP_WEBSERVICE_KEY || process.env.AMAP_KEY) return;
  const file = path.join(ROOT, '.env');
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(AMAP_[A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    if (process.env[m[1]]) continue;
    let value = m[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    process.env[m[1]] = value;
  }
}

function readDemo() {
  const html = readFileSync(INDEX_PATH, 'utf8');
  const m = html.match(/<script id="data-amap-demo" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('index.html 中找不到 data-amap-demo 块');
  return JSON.parse(m[1].replace(/\\u003c/g, '<'));
}

function fileFor(tool, argsKey) {
  const hash = createHash('sha256').update(tool + '|' + argsKey).digest('hex').slice(0, 12);
  return path.posix.join('samples', tool + '--' + hash + '.json');
}

function poiList(body) {
  const data = body && body.data ? body.data : body;
  if (!data) return [];
  if (Array.isArray(data.pois)) return data.pois;
  if (Array.isArray(data.results)) return data.results;
  return [];
}

function anchorOf(body) {
  const first = poiList(body)[0];
  const loc = first && String(first.location || '');
  return /^-?\d{1,3}(\.\d+)?,-?\d{1,2}(\.\d+)?$/.test(loc) ? loc : null;
}

/* 与前端 maNearestHub 同规则：优先带距离的最小者；MCP 返回常无坐标，
   此时退回「第一条交通设施类（typecode 15xxxx）」再用地址反查坐标（录制期完成，写回 data-amap-demo） */
function nearestHub(body) {
  let best = null;
  for (const poi of poiList(body)) {
    const loc = String((poi && poi.location) || '');
    const typecode = String((poi && poi.typecode) || '');
    const dist = Number.isFinite(Number(poi && poi.distance)) ? Number(poi.distance) : null;
    if (loc && /^-?\d{1,3}(\.\d+)?,-?\d{1,2}(\.\d+)?$/.test(loc)) {
      if (!best || (dist != null && (best.dist == null || dist < best.dist))) best = { location: loc, name: String((poi && poi.name) || ''), dist, poiId: String(poi.id || '') };
      continue;
    }
    if (!best && typecode.slice(0, 2) === '15') best = { location: null, name: String((poi && poi.name) || ''), dist, poiId: String(poi.id || '') };
  }
  return best;
}

function readManifest() {
  try {
    const m = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
    if (!Array.isArray(m.tools)) m.tools = [];
    if (!Array.isArray(m.failures)) m.failures = [];
    return m;
  } catch {
    return { version: 1, captured_at: null, source: null, endpoint: '', note: '', tools: [], failures: [] };
  }
}

/* 枢纽坐标与锚点写回 index.html 的 data-amap-demo（实测值，前端预设与样例录制同源） */
function writeDemoBack(demo, capturedAt) {
  const html = readFileSync(INDEX_PATH, 'utf8');
  const re = /<script id="data-amap-demo" type="application\/json">[\s\S]*?<\/script>/;
  if (!re.test(html)) throw new Error('index.html 中找不到 data-amap-demo 块，拒绝写回');
  demo.captured_at = capturedAt || demo.captured_at;
  demo.mode = 'measured';
  demo.source = '高德地图 MCP · maps_geo / maps_around_search / 步行与公交路径（本地实测）';
  demo.note = '三选点与枢纽坐标均由高德 MCP maps_geo 实测；仅代表点位与路径，不含任何风险、客流或韧性评价。';
  for (const s of demo.sites || []) s.fetched_at = demo.captured_at;
  const block = '<script id="data-amap-demo" type="application/json">' + JSON.stringify(demo) + '</script>';
  writeFileSync(INDEX_PATH, html.replace(re, block), 'utf8');
  console.log('[demo-samples] 已写回 data-amap-demo（' + demo.sites.length + ' 个选点）');
}

/* --check：三选点需要的工具/参数是否都有样例（零联网，不读 Key） */
function check() {
  const spec = createAmapSpec();
  const demo = readDemo();
  const man = readManifest();
  const problems = [];
  const seen = new Set(man.tools.map((t) => t.tool + '|' + t.args_key));
  const need = [];
  for (const site of demo.sites || []) {
    const address = CITY_ZH + String(site.name || '');
    /* 锚点以录制时的 maps_geo 返回为准（运行时 maAnchorOf 同源），不用手抄坐标 */
    const geoKey = spec.canonicalArgs({ address, city: CITY_ZH });
    const geoRow = man.tools.find((t) => t.tool === 'maps_geo' && t.args_key === geoKey);
    if (!geoRow) { problems.push(`缺少 maps_geo 样例：${address}`); continue; }
    let anchor = null;
    try { anchor = anchorOf(JSON.parse(readFileSync(path.join(OUT_DIR, geoRow.file), 'utf8'))) } catch { anchor = null; }
    if (!anchor) { problems.push(`maps_geo 样例无可解析坐标：${address}`); continue; }
    for (const word of [demo.keywords.target, demo.keywords.transit, demo.keywords.emergency]) {
      need.push(['maps_around_search', spec.canonicalArgs({ keywords: word, location: anchor, radius: RADIUS })]);
    }
    /* 路径样例按录制时实际枢纽坐标匹配：这里只要求存在任一条 walking/transit */
    need.push(['maps_direction_walking', null]);
    need.push(['maps_direction_transit_integrated', null]);
  }
  for (const [tool, key] of need) {
    if (key == null) {
      if (!man.tools.some((t) => t.tool === tool)) problems.push(`缺少 ${tool} 样例（任一参数）`);
      continue;
    }
    if (!seen.has(tool + '|' + key)) problems.push(`缺少 ${tool} 样例：${key}`);
    const row = man.tools.find((t) => t.tool === tool && t.args_key === key);
    if (row && !existsSync(path.join(OUT_DIR, row.file))) problems.push(`样例文件缺失：${row.file}`);
  }
  if (problems.length) {
    console.error('[demo-samples] 校验失败：\n  - ' + problems.join('\n  - '));
    process.exit(1);
  }
  console.log(`[demo-samples] 校验通过：${demo.sites.length} 个选点 / ${man.tools.length} 条样例 / 采集 ${man.captured_at}`);
}

async function record() {
  loadAmapEnv();
  const core = createAmapCore({ rateLimit: false });
  const status = core.status();
  if (!status.configured) {
    console.error('[demo-samples] 未配置高德 Web 服务 Key，无法录制。请先在 .env 填入 AMAP_MCP_WEB_SERVICE_KEY。');
    process.exit(2);
  }
  const spec = createAmapSpec();
  const demo = readDemo();
  const man = readManifest();
  const capturedAt = new Date().toISOString();
  const added = [];
  const failures = [];
  mkdirSync(SAMPLE_DIR, { recursive: true });

  async function recordOne(tool, args) {
    const argsKey = spec.canonicalArgs(args);
    const out = await core.call(tool, args);
    if (out.status !== 200 || !out.body || out.body.ok !== true) {
      const error = (out.body && (out.body.error || out.body.message)) || 'unknown';
      failures.push({ tool, args, error, at: capturedAt });
      console.warn(`[demo-samples] ${tool} 录制失败：${error}`);
      return null;
    }
    const payload = out.body.data;
    const rel = fileFor(tool, argsKey);
    writeFileSync(path.join(OUT_DIR, rel), JSON.stringify(payload, null, 2) + '\n', 'utf8');
    const row = { tool, args, args_key: argsKey, file: rel, fetched_at: out.body.fetched_at || capturedAt, bytes: Buffer.byteLength(JSON.stringify(payload)), scenario: 'changsha-demo' };
    added.push(row);
    console.log(`[demo-samples] ${tool} → ${rel}`);
    return payload;
  }

  for (const site of demo.sites || []) {
    const address = CITY_ZH + String(site.name || '');
    const geo = await recordOne('maps_geo', { address, city: CITY_ZH });
    const anchor = geo ? anchorOf(geo) : null;
    if (!anchor) {
      failures.push({ tool: 'maps_geo', args: { address, city: CITY_ZH }, error: 'no_anchor', at: capturedAt });
      console.warn(`[demo-samples] ${site.name} 未取得锚点坐标，跳过后续派生`);
      continue;
    }
    let hub = null;
    for (const word of [demo.keywords.target, demo.keywords.transit, demo.keywords.emergency]) {
      const body = await recordOne('maps_around_search', { keywords: word, location: anchor, radius: RADIUS });
      if (word === demo.keywords.transit && body) hub = nearestHub(body);
    }
    if (!hub) {
      /* 地铁空白地带（如洋湖湿地）：退回公交站作为步行目的地，仍是实测点位，
         商圈韧性里的地铁维度照实按 0 计（不美化） */
      const fallback = await recordOne('maps_around_search', { keywords: HUB_FALLBACK, location: anchor, radius: RADIUS });
      if (fallback) hub = nearestHub(fallback);
      if (hub) hub.mode = HUB_FALLBACK;
    }
    if (!hub) {
      failures.push({ tool: 'maps_around_search', args: { keywords: demo.keywords.transit, location: anchor, radius: RADIUS }, error: 'no_hub', at: capturedAt });
      console.warn(`[demo-samples] ${site.name} 未取得交通枢纽，跳过路径样例`);
      continue;
    }
    /* MCP 周边检索不返回坐标：用地址反查一次枢纽坐标（真实上游调用，不是估算） */
    if (!hub.location && hub.name) {
      const hubGeo = await recordOne('maps_geo', { address: CITY_ZH + hub.name, city: CITY_ZH });
      hub.location = hubGeo ? anchorOf(hubGeo) : null;
      hub.measured = !!hub.location;
    }
    if (!hub.location) {
      failures.push({ tool: 'maps_geo', args: { address: CITY_ZH + (hub.name || ''), city: CITY_ZH }, error: 'no_hub_coord', at: capturedAt });
      console.warn(`[demo-samples] ${site.name} 枢纽坐标未取到，跳过路径样例`);
      continue;
    }
    site.hub = { name: hub.name, location: hub.location, poiId: hub.poiId, mode: hub.mode || demo.keywords.transit, measured: true, fetched_at: capturedAt };
    site.center = anchor.split(',').map(Number);
    await recordOne('maps_direction_walking', { origin: anchor, destination: hub.location });
    await recordOne('maps_direction_transit_integrated', { origin: anchor, destination: hub.location, city: CITY_ZH, cityd: CITY_ZH });
  }
  /* 枢纽坐标与锚点回写 data-amap-demo：前端预设与样例录制共用同一份实测数据 */
  if ((demo.sites || []).some((s) => s.hub)) writeDemoBack(demo, capturedAt);

  /* 合并：同 tool+args_key 以新录为准，其余既有条目原样保留 */
  const seen = new Map();
  for (const row of added) seen.set(row.tool + '|' + row.args_key, row);
  const kept = (man.tools || []).filter((t) => !seen.has(t.tool + '|' + t.args_key));
  const tools = kept.concat(added);
  tools.sort((a, b) => (a.file < b.file ? -1 : 1));
  const scenarios = Array.from(new Set([...(man.scenarios || []), 'changsha-demo']));
  const next = Object.assign({}, man, {
    captured_at: capturedAt,
    tools,
    failures: (man.failures || []).filter((f) => !added.some((a) => a.tool === f.tool)).concat(failures.slice(-20)),
    scenarios,
    demo: { city: demo.city, sites: (demo.sites || []).map((s) => s.id), measured: true, captured_at: demo.captured_at, keywords: demo.keywords, radius: RADIUS },
  });
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(MANIFEST_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8');
  console.log(`[demo-samples] 写入 ${added.length} 条样例，失败 ${failures.length} 条，manifest 共 ${tools.length} 条`);
  if (failures.length) process.exit(1);
}

if (CHECK) check();
else await record();
