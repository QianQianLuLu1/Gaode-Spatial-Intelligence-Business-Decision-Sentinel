/* 高德冻结样例录制器（唯一需要联网的脚本；Key 只从环境或项目 .env 读取，绝不打印值）。
 *
 * 用法：
 *   node work/build-amap-samples.mjs --list          # 只列上游工具名（探测唤端能力是否存在）
 *   node work/build-amap-samples.mjs                 # 录制 12 项核心能力到 data/samples/amap/
 *   node work/build-amap-samples.mjs --check         # 零联网校验清单/文件/密钥（CI 用）
 *   node work/build-amap-samples.mjs --only maps_weather
 *
 * 约束：
 *   - 录制失败的工具写进 manifest.failures，不写假样例；离线时该工具就是 unreachable。
 *   - manifest 与样例文件都不含 Key；endpoint 只记 origin+pathname。
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createAmapSpec, AMAP_REQUIRED, AMAP_OPTIONAL } from '../../supabase/functions/shared/amap-spec.mjs';
import { createAmapCore } from '../../supabase/functions/amap/core.mjs';
import { amapCoverageGaps } from '../../supabase/functions/shared/amap-samples.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT_DIR = path.join(ROOT, 'data', 'samples', 'amap');
const SAMPLE_DIR = path.join(OUT_DIR, 'samples');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');

const argv = process.argv.slice(2);
const mode = argv.includes('--list') ? 'list' : argv.includes('--check') ? 'check' : 'record';
const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : '';

/* 仅补齐 AMAP_* 变量；不读取、不打印其它配置；不覆盖已存在的环境变量 */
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

function specKey() { return createAmapSpec(); }

function fileFor(tool, argsKey) {
  const hash = createHash('sha256').update(tool + '|' + argsKey).digest('hex').slice(0, 12);
  return path.posix.join('samples', tool + '--' + hash + '.json');
}

async function record() {
  loadAmapEnv();
  const spec = specKey();
  const core = createAmapCore({ rateLimit: false });
  const status = core.status();
  if (!status.configured) {
    console.error('[amap:samples] 未找到 AMAP_MCP_WEB_SERVICE_KEY / AMAP_WEBSERVICE_KEY，无法录制。请先配置 .env。');
    process.exit(2);
  }
  mkdirSync(SAMPLE_DIR, { recursive: true });

  const capturedAt = new Date().toISOString();
  const tools = [];
  const failures = [];

  /* POI 详情依赖关键词搜索返回的 id：先取一条真实 id */
  let detailId = null;

  async function recordOne(tool, args) {
    const argsKey = spec.canonicalArgs(args || {});
    const out = await core.call(tool, args || {});
    if (out.status !== 200 || !out.body || out.body.ok !== true) {
      const error = (out.body && out.body.error) || 'unknown';
      failures.push({ tool, args: args || null, error, at: capturedAt });
      console.warn(`[amap:samples] ${tool} 录制失败：${error}`);
      return false;
    }
    const payload = out.body.data;
    const rel = fileFor(tool, argsKey);
    writeFileSync(path.join(OUT_DIR, rel), JSON.stringify(payload, null, 2) + '\n', 'utf8');
    tools.push({
      tool, args: args || {}, args_key: argsKey, file: rel,
      fetched_at: out.body.fetched_at || capturedAt,
      bytes: Buffer.byteLength(JSON.stringify(payload)),
    });
    console.log(`[amap:samples] ${tool} → ${rel}`);
    return true;
  }

  const targets = AMAP_REQUIRED.filter((item) => !only || item.tool === only);
  for (const item of targets) {
    let args = item.args;
    const tool = item.tool;
    if (tool === 'maps_search_detail') {
      if (!detailId) {
        console.warn('[amap:samples] 缺少 maps_text_search 样例 id，跳过 maps_search_detail');
        failures.push({ tool, args: null, error: 'missing_poi_id', at: capturedAt });
        continue;
      }
      args = { id: detailId };
    }
    const okOne = await recordOne(tool, args || {});
    if (okOne && tool === 'maps_text_search') {
      const payload = JSON.parse(readFileSync(path.join(OUT_DIR, tools[tools.length - 1].file), 'utf8'));
      const list = payload && (payload.pois || (payload.data && payload.data.pois));
      if (Array.isArray(list) && list[0] && list[0].id) detailId = list[0].id;
    }
  }

  /* 唤端三能力：best-effort，失败只记 failures，不影响必录退出码 */
  for (const item of AMAP_OPTIONAL.filter((row) => !only || row.tool === only)) {
    await recordOne(item.tool, item.args);
  }

  const endpoint = status.endpoint || 'https://mcp.amap.com/mcp';
  const manifest = {
    version: 1,
    captured_at: capturedAt,
    source: { name: '高德地图 MCP Server', url: 'https://lbs.amap.com/api/mcp-server/summary', license: '高德开放平台服务条款' },
    endpoint,
    note: '冻结样例仅用于离线演示与契约测试；数值为采集时快照，不代表当前实况。',
    tools,
    failures,
  };
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  const gaps = amapCoverageGaps(manifest, AMAP_REQUIRED, spec.canonicalArgs);
  console.log(`[amap:samples] 写入 ${tools.length} 条样例，缺失 ${gaps.length} 项`);
  if (gaps.length) console.log('[amap:samples] 缺失：' + gaps.join('；'));
  process.exit(gaps.length ? 1 : 0);
}

async function list() {
  loadAmapEnv();
  const core = createAmapCore();
  const status = core.status();
  if (!status.configured) {
    console.error('[amap:samples] 未配置 Key，无法探测工具清单');
    process.exit(2);
  }
  const names = await core.listTools();
  if (!names) { console.error('[amap:samples] tools/list 失败'); process.exit(1); }
  console.log('[amap:samples] 上游工具清单：');
  for (const name of names) console.log('  - ' + name);
}

function check() {
  if (!existsSync(MANIFEST_PATH)) {
    console.error('[amap:samples] 缺少 data/samples/amap/manifest.json，请先运行 node work/build-amap-samples.mjs');
    process.exit(1);
  }
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  const spec = specKey();
  const problems = [];

  if (!manifest.captured_at || Number.isNaN(Date.parse(manifest.captured_at))) problems.push('manifest 缺 captured_at');
  if (String(manifest.endpoint || '').includes('key=')) problems.push('manifest.endpoint 含 key');
  if (!Array.isArray(manifest.tools) || !manifest.tools.length) problems.push('manifest.tools 为空');

  for (const row of manifest.tools || []) {
    if (!row || typeof row.file !== 'string') { problems.push('样例条目缺 file'); continue; }
    const full = path.join(OUT_DIR, row.file);
    if (!full.startsWith(OUT_DIR)) { problems.push('样例路径越界：' + row.file); continue; }
    if (!existsSync(full)) { problems.push('样例文件缺失：' + row.file); continue; }
    try { JSON.parse(readFileSync(full, 'utf8')); } catch { problems.push('样例不是合法 JSON：' + row.file); }
  }

  /* 密钥边界：环境里有 Key 时，样例与清单不得包含它 */
  const key = process.env.AMAP_MCP_WEB_SERVICE_KEY || process.env.AMAP_WEBSERVICE_KEY || process.env.AMAP_KEY || '';
  if (key) {
    const manifestText = readFileSync(MANIFEST_PATH, 'utf8');
    if (manifestText.includes(key)) problems.push('manifest 含真实 Key');
    for (const name of readdirSync(SAMPLE_DIR)) {
      if (readFileSync(path.join(SAMPLE_DIR, name), 'utf8').includes(key)) problems.push('样例含真实 Key：' + name);
    }
  }

  const gaps = amapCoverageGaps(manifest, AMAP_REQUIRED, spec.canonicalArgs);
  for (const gap of gaps) problems.push('覆盖缺失：' + gap);

  if (problems.length) {
    console.error('[amap:samples] 校验失败：\n  - ' + problems.join('\n  - '));
    process.exit(1);
  }
  console.log(`[amap:samples] 校验通过：${manifest.tools.length} 条样例 / 采集 ${manifest.captured_at} / 无 Key 泄露`);
}

if (mode === 'list') await list();
else if (mode === 'check') check();
else await record();
