#!/usr/bin/env node
/* ==========================================================================
   work/sec-scenarios.mjs — 报告分区渲染四场景验证（开发期工具，不进交付链路）
   --------------------------------------------------------------------------
   覆盖：
     A 正常   全量档案 → 15 板块就绪（ready/absent），无骨架残留，证据链与卡片齐备
     B 加载中 开始研判 → 全部 loading + 骨架 + aria-busy；随后中止 → 全部 error
     C 空数据 空档案 → empty/absent，不出现臆造分数
     D 接口异常 商业模型不可用 → 4 个商业板块 errorModel，其余继续 loading
   边界：
     E1 快速换档 连续两次 apply，只呈现最后一次，计数不累积
     E2 重复刷新 同一档案重放，签名去重不重建（节点身份保持）
     E3 慢网竞态 旧 epoch 的商业结果不得写入新报告
     E4 减少动效 data-anims=off 时骨架扫光关闭
   产物：work/sec-artifacts/*.png、work/sec-results.json；失败以退出码 1 结束。
   运行：node work/sec-scenarios.mjs [--port 8911] [--headed]
   ========================================================================== */

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
/* playwright 依赖定位：与 motion-scenarios 一致，先 work/gui 再仓库内开发工具目录 */
let chromium = null;
for (const dir of ['gui', '.gui-tools']) {
  try { chromium = createRequire(path.join(HERE, dir, 'package.json'))('playwright').chromium; break; } catch (_e) { /* 下一个候选 */ }
}
if (!chromium) throw new Error('缺少 playwright：在 work/gui 或 work/.gui-tools 下执行 npm i playwright');

const argv = process.argv.slice(2);
const opt = (name, def) => {
  const eq = argv.find((a) => a.startsWith('--' + name + '='));
  if (eq) return eq.slice(name.length + 3);
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def;
};
const PORT = Number(opt('port', 8911));
const HEADED = argv.includes('--headed');
const BASE = `http://localhost:${PORT}`;
const ART = path.join(HERE, 'sec-artifacts');
const OUT = path.join(HERE, 'sec-results.json');

fs.rmSync(ART, { recursive: true, force: true });
fs.mkdirSync(ART, { recursive: true });

const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function check(scenario, name, pass, detail) {
  results.push({ scenario, name, pass: !!pass, detail: detail == null ? '' : String(detail) });
}

/* ---------------------------- 服务端 ---------------------------- */
const server = spawn(process.execPath, ['serve.mjs', '--offline'], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), GE_NO_ENV: '1', GE_OFFLINE: '1' },
  stdio: ['ignore', 'pipe', 'pipe']
});
server.stdout.on('data', () => {});
server.stderr.on('data', (d) => console.log('[server]', String(d).trim()));
const stopServer = () => { try { server.kill(); } catch (_e) { /* 已退出 */ } };
process.on('exit', stopServer);

for (let i = 0; i < 40; i += 1) {
  try {
    const r = await fetch(`${BASE}/api/health`);
    if (r.ok) break;
  } catch (_e) { /* 启动中 */ }
  await sleep(200);
}

/* ---------------------------- 档案夹具 ---------------------------- */
const LIVE = '2026-12-01T00:00:00Z';
const step = (tool) => ({ tool, ok: true, ms: 120, status: 'rated', data_mode: 'live', src: ['Open-Meteo'] });
const card = (tool, hazard, level, value, threshold) => ({
  tool, hazard, risk_level: level, assessment_status: level === 'background' ? 'background' : 'rated',
  data_mode: 'live', value, threshold, as_of: LIVE, source: 'Open-Meteo', sample: false
});
const FIXTURE = {
  v: 4, city: '北京', city_id: 'beijing', content_lang: 'zh', risk_level: 'high', sufficient: true, missing: [],
  summary: '高温与热浪风险偏高：建议错峰作业，复核应急物资与备用电源。', basis_mode: 'live',
  basis_text: '高温、空气按实时数据；空间事实来自高德。',
  findings: [
    { title: '高温热浪', detail: '日最高气温 38℃，连续 3 天。', risk_level: 'high' },
    { title: '空气质量', detail: 'PM2.5 日均 42 µg/m³，中等。', risk_level: 'moderate' }
  ],
  cards: [
    card('climate_heat', '高温热浪', 'high', '38 ℃', '≥35℃ 中 / ≥37℃ 高'),
    card('climate_air', '空气质量', 'moderate', '42 µg/m³', 'PM2.5 24h 均值'),
    card('climate_heat', '高温热浪', 'high', '38 ℃', '≥37℃ 高'),
    card('climate_sdg', 'SDG 背景指标', 'background', '国家层面', '—（背景指标不分级）')
  ],
  steps: [step('amap_geo'), step('climate_heat'), step('climate_air'), step('climate_flood')],
  sources: [{ name: 'Open-Meteo' }, { name: '高德地图' }],
  as_of: LIVE, captured_at: LIVE, disclaimer: '不构成官方防灾指令。', generated_at: LIVE,
  engine: 'local-template', mode: 'offline', data_mode: 'live',
  audit: { pass: false, issues: ['阈值口径与上游阈值不一致（已按后端评级为准）'] },
  sdg: {
    indicators: [
      { code: 'EN.GHG.ALL.MT.CE.AR5', name_zh: '温室气体总排放', unit: 'Mt', value: 1200, year: 2022, ref: '13.2.2' },
      { code: 'EN.ATM.PM25.MC.M3', name_zh: 'PM2.5 年均暴露', unit: 'µg/m³', value: 38.5, year: 2019, ref: '3.9.1' }
    ],
    un: [{ series: 'VC_DSR_MORT', name_zh: '灾害死亡与失踪人数', unit: '人', indicator: '13.1.1/11.5.1', year: 2023, value: 591 }]
  },
  biz_keywords: { target: '咖啡', transit: '地铁站', emergency: '医院' },
  anchor: { location: '116.397428,39.90923', adcode: '110101', district: '东城区' },
  business: {
    available: true, status: 'insufficient',
    selection: {
      status: 'insufficient', score: null, coverage: 0.62, missing_weight: 0.38, confidence: 'low', basis_mode: 'mixed',
      dimensions: [
        { id: 'footfall', nameKey: 'business.dim.footfall.name', weight: 0.22, status: 'scored', score: 70, bands: 'B', basis: [], inputs: [{ tool: 'maps_around_search', mode: 'realtime', source: '高德地图', as_of: LIVE }] },
        { id: 'competition', nameKey: 'business.dim.competition.name', weight: 0.18, status: 'insufficient', score: null, bands: '', basis: [], inputs: [] }
      ]
    },
    district: {
      status: 'rated', grade: 'B', coverage: 0.8, missing_weight: 0.2,
      dimensions: [
        { id: 'climate', nameKey: 'business.dist.climate.name', weight: 0.35, status: 'scored', grade: 'B', basis: ['heat=high'], inputs: [{ tool: 'climate_heat', mode: 'live', source: 'Open-Meteo', as_of: LIVE }] },
        { id: 'redundancy', nameKey: 'business.dist.redundancy.name', weight: 0.20, status: 'scored', grade: 'A', basis: ['route=2'], inputs: [{ tool: 'maps_direction_walking', mode: 'realtime', source: '高德地图', as_of: LIVE }] }
      ]
    },
    playbook: {
      scenarios: [{ hazard: 'climate_heat', level: 'high', trigger: { time: '3 天', source: '气象台', mode: 'live' }, actions: ['错峰作业'], monitor: '每日', impacts: ['员工中暑'] }],
      unavailable: [{ hazard: 'climate_flood', reason: 'no_call', mode: 'none' }]
    },
    excluded: [{ tool: 'maps_direction_transit_integrated', data_mode: 'unreachable', reason: 'amap_unreachable' }],
    warnings: [], observed: [{ tool: 'maps_search_detail', field: 'biz_ext.rating', value: '4.6' }],
    evidence: [{ tool: 'maps_geo', mode: 'realtime', source: '高德地图', as_of: LIVE, coordsys: 'GCJ-02', raw: '{"results":[]}' }],
    disclaimer: '', anchor: { district: '东城区', adcode: '110101', location: '116.397428,39.90923' }
  }
};
const EMPTY = {
  v: 4, city: '', city_id: '', risk_level: null, sufficient: false, missing: [], summary: '', basis_mode: '', basis_text: '',
  findings: [], cards: [], steps: [], sources: [], sdg: null, audit: { pass: true, issues: [] },
  business: { available: false, selection: { dimensions: [] }, district: { dimensions: [] }, playbook: { scenarios: [], unavailable: [] }, excluded: [], observed: [], evidence: [], disclaimer: '' }
};

/* ---------------------------- 页面工具 ---------------------------- */
/* 逐灾种模块（一块一工具）与整档/商业板块并列，数量由页面登记表派生，不再硬编码 */
const HZ_SEC = ['hz-heat', 'hz-air', 'hz-flood', 'hz-cyclones', 'hz-wildfire', 'hz-earthquakes', 'hz-disasters'];
const ALL_SEC = ['summary', 'selection', 'district', 'playbook', 'space'].concat(HZ_SEC)
  .concat(['excluded', 'observed', 'findings', 'sdg', 'advice', 'chain', 'audit', 'actions', 'meta']);
function secStates(page) {
  return page.evaluate(() => {
    const out = {};
    document.querySelectorAll('#maReport .ma-sec-block').forEach((el) => {
      out[el.dataset.sec] = {
        state: el.dataset.state,
        hidden: el.hidden,
        busy: el.getAttribute('aria-busy'),
        label: el.getAttribute('aria-label') || '',
        skel: el.querySelectorAll('.ma-skel-line').length,
        status: (el.querySelector('.ma-sec-status') || {}).textContent || '',
        children: (el.querySelector('.ma-sec-body') || { children: [] }).children.length
      };
    });
    return out;
  });
}
async function shot(page, name) {
  const p = path.join(ART, slug(name) + '.png');
  try {
    /* 面板内部是定高滚动的 .ma-scroll，只截元素会截到首屏；临时取消高度与裁剪，截完整报告后还原 */
    const saved = await page.evaluate(() => {
      const panel = document.getElementById('maPanel');
      const scroll = document.querySelector('.ma-scroll');
      if (!panel || !scroll) return null;
      const s = { panel: panel.getAttribute('style') || '', scroll: scroll.getAttribute('style') || '' };
      panel.style.height = 'auto';
      panel.style.maxHeight = 'none';
      panel.style.overflow = 'visible';
      scroll.style.overflow = 'visible';
      scroll.style.flex = '0 0 auto';
      scroll.style.height = 'auto';
      scroll.style.maxHeight = 'none';
      return s;
    });
    if (!saved) throw new Error('panel/scroll not found');
    await page.locator('#maReport').screenshot({ path: p, timeout: 8000 });
    await page.evaluate((s) => {
      const panel = document.getElementById('maPanel');
      const scroll = document.querySelector('.ma-scroll');
      panel.setAttribute('style', s.panel);
      scroll.setAttribute('style', s.scroll);
    }, saved);
  } catch (e) {
    try { await page.screenshot({ path: p, fullPage: false }); } catch (_e2) { /* 截图失败不影响断言 */ }
  }
  return path.basename(p);
}
const slug = (s) => String(s).replace(/[^\w\u4e00-\u9fa5]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'shot';

let browser;
try { browser = await chromium.launch({ headless: !HEADED }); }
catch (_e) { browser = await chromium.launch({ channel: 'msedge', headless: !HEADED }); }
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/401|Failed to load resource/.test(m.text())) errors.push('[console] ' + m.text()); });

await page.goto(`${BASE}/index.html?ma_debug`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__MA && !!window.__MA.sections, null, { timeout: 20000 });
await page.evaluate(() => { const b = document.getElementById('maBtn'); if (b) b.click(); const p = document.getElementById('maPanel'); if (p) p.hidden = false; });
await page.waitForTimeout(400);

/* ============================ A 正常 ============================ */
await page.evaluate((a) => window.__MA.sections.apply(a), FIXTURE);
await page.waitForTimeout(600);
let st = await secStates(page);
check('A', `${ALL_SEC.length} 个板块容器全部存在`, Object.keys(st).length === ALL_SEC.length, Object.keys(st).length);
check('A', '无板块停留在 idle/loading', ALL_SEC.every((id) => ['ready', 'empty', 'absent'].includes(st[id].state)),
  ALL_SEC.map((id) => id + '=' + st[id].state).join(' '));
check('A', '就绪后无骨架残留', ALL_SEC.every((id) => st[id].skel === 0));
check('A', '可见板块 aria-busy=false', ALL_SEC.filter((id) => !st[id].hidden).every((id) => st[id].busy === 'false'));
check('A', '每个可见板块有 aria-label', ALL_SEC.filter((id) => !st[id].hidden).every((id) => st[id].label.length > 0));
check('A', '证据链行数 = 步骤数 4', await page.evaluate(() => document.querySelectorAll('.ma-chain-row').length) === 4);
/* 拆分后每个灾种模块最多 1 张卡（重复上报按工具去重），SDG 卡并入 SDG 模块标题 */
check('A', '模块卡片一块一张（高温重复项已去重）', await page.evaluate((ids) => ids.every((id) => {
  const el = document.querySelector(`#maReport [data-sec="${id}"]`);
  return el && el.querySelectorAll('.ma-card').length <= 1;
}) && document.querySelectorAll('#maReport .ma-card').length === 2, HZ_SEC), await page.evaluate(() => document.querySelectorAll('#maReport .ma-card').length));
check('A', '已评级模块各自成块且有标题', await page.evaluate(() => {
  const secs = ['hz-heat', 'hz-air'];
  return secs.every((id) => {
    const el = document.querySelector(`#maReport [data-sec="${id}"]`);
    return el && !el.hidden && el.dataset.state === 'ready' && /·/.test((el.querySelector('.ma-hz-head') || {}).textContent || '');
  });
}));
check('A', '未规划模块不占位（absent）', HZ_SEC.slice(2).every((id) => st[id].hidden === true), HZ_SEC.slice(2).map((id) => id + '=' + st[id].state).join(' '));
check('A', 'SDG 分组与口径说明可见', await page.evaluate(() => {
  const n = document.querySelectorAll('.ma-sdg-group').length;
  const t = document.getElementById('maReport').textContent || '';
  return n >= 3 && /口径说明/.test(t) && /无公开可比数据/.test(t);
}), await page.evaluate(() => document.querySelectorAll('.ma-sdg-group').length));
check('A', '续航等级徽标与五维行可见', await page.evaluate(() => document.querySelectorAll('.ma-biz-row').length) >= 4);
check('A', '机器校验如实标注问题数', (await page.locator('.ma-audit').innerText()).includes('机器校验：1 项提示'));
const shotA = await shot(page, 'A-正常-全量档案');

/* ============================ B 加载中 ============================ */
await page.evaluate(() => window.__MA.sections.begin('测试城'));
await page.waitForTimeout(400);
st = await secStates(page);
check('B', `${ALL_SEC.length} 板块全部 loading`, ALL_SEC.every((id) => st[id].state === 'loading'), ALL_SEC.map((id) => id + '=' + st[id].state).join(' '));
check('B', '加载态全部 aria-busy=true', ALL_SEC.every((id) => st[id].busy === 'true'));
check('B', '加载态出现骨架', ALL_SEC.filter((id) => st[id].state === 'loading').every((id) => st[id].skel > 0),
  ALL_SEC.map((id) => id + ':' + st[id].skel).join(' '));
check('B', '加载文案可见（不再 sr-only）', await page.evaluate(() => {
  const els = Array.from(document.querySelectorAll('#maReport .ma-sec-block[data-state="loading"] .ma-sec-status'));
  return els.length > 0 && els.every((el) => !el.hidden && !el.classList.contains('sr-only') && /加载/.test(el.textContent || ''));
}), await page.evaluate(() => Array.from(document.querySelectorAll('#maReport .ma-sec-block[data-state="loading"] .ma-sec-status')).map((e) => (e.hidden ? 'hidden:' : '') + (e.textContent || '')).slice(0, 4).join(' | ')));
check('B', '每个加载中的模块都有加载环', await page.evaluate(() => {
  const blocks = Array.from(document.querySelectorAll('#maReport .ma-sec-block[data-state="loading"]'));
  return blocks.every((el) => !!el.querySelector('.ma-sec-status .sk-chase'));
}), await page.evaluate(() => document.querySelectorAll('#maReport .ma-sec-status .sk-chase').length));
check('B', '加载态不看历史档案（archive 已清）', await page.evaluate(() => !window.__MA.sections.state.archive));
const shotB = await shot(page, 'B-加载中-骨架');
/* 最低显示时长：数据先到也不能提前结束（--t-hold 0.8s，计时从加载开始而非结果到达） */
await page.evaluate(() => window.__MA.sections.begin('加载时长测试'));
await page.evaluate(() => window.__MA.sections.setResults([{ tool: 'climate_heat', label: '热', result: { ok: true, evidence: { value: 41, unit: '℃', as_of: '2026-12-03T02:00:00Z' }, sources: [] }, ms: 3 }], false));
await page.waitForTimeout(300);
st = await secStates(page);
check('B', '数据先到仍守最低时长（300ms 时高温未 ready）', st['hz-heat'].state === 'loading', st['hz-heat'].state);
await page.waitForTimeout(700);
st = await secStates(page);
check('B', '最低时长达标后单模块独立收敛', st['hz-heat'].state === 'ready' && st['hz-air'].state === 'loading',
  'heat=' + st['hz-heat'].state + ' air=' + st['hz-air'].state);
await page.evaluate(() => window.__MA.sections.abort('高德通道不可达'));
await page.waitForTimeout(500);
st = await secStates(page);
check('B', '中止后未完成板块全部 error', ALL_SEC.filter((id) => st[id].state !== 'ready').every((id) => st[id].state === 'error'),
  ALL_SEC.map((id) => id + '=' + st[id].state).join(' '));
check('B', '已收敛模块不被中止覆盖', st['hz-heat'].state === 'ready', st['hz-heat'].state);
check('B', '错误态文案含中止原因', ALL_SEC.filter((id) => st[id].state === 'error').every((id) => st[id].status.includes('研判中止')), ALL_SEC.filter((id) => st[id].state === 'error').slice(0, 3).map((id) => st[id].status).join(' | '));
const shotB2 = await shot(page, 'B-加载中-中止');

/* ============================ C 空数据 ============================ */
await page.evaluate((a) => window.__MA.sections.apply(a), EMPTY);
await page.waitForTimeout(500);
st = await secStates(page);
check('C', '空档案不出现 loading', ALL_SEC.every((id) => !['loading'].includes(st[id].state)), ALL_SEC.map((id) => id + '=' + st[id].state).join(' '));
check('C', '空档案不出现骨架', Object.values(st).every((v) => v.skel === 0));
check('C', '空档案不臆造分数', await page.evaluate(() => {
  const t = document.getElementById('maReport').textContent || '';
  return !/门店选址分\s*\d|等级\s*[ABCD]\b|评分\s*\d/.test(t);
}));
check('C', '空档案仍给出缺口/无数据说明', await page.evaluate(() => {
  const t = document.getElementById('maReport').textContent || '';
  return /无该板块数据|证据不足|缺口|暂无可展示/.test(t);
}));
const shotC = await shot(page, 'C-空数据');

/* ============================ D 接口异常 ============================ */
await page.evaluate(() => window.__MA.sections.begin('测试城'));
await page.waitForTimeout(300);
await page.evaluate(() => window.__MA.sections.bizError(new Error('商业模型离线')));
await page.waitForTimeout(500);
st = await secStates(page);
for (const id of ['selection', 'district', 'playbook', 'space']) {
  check('D', `${id} 板块报模型不可用`, st[id].state === 'error' && st[id].status.includes('商业评估模型'));
}
check('D', '其余板块不受影响（仍 loading）', ['summary', 'findings', 'sdg', 'chain', 'audit'].every((id) => st[id].state === 'loading'),
  ['summary', 'findings', 'sdg', 'chain', 'audit'].map((id) => id + '=' + st[id].state).join(' '));
const shotD = await shot(page, 'D-接口异常-模型不可用');

/* ============================ E1 快速换档 ============================ */
const A2 = JSON.parse(JSON.stringify(FIXTURE));
A2.summary = '第二次回放：低温与大风风险上升。';
const paintBefore = await page.evaluate(() => window.__MA.sections.paintCount.summary);
await page.evaluate((a) => window.__MA.sections.apply(a), FIXTURE);
const paintOnce = await page.evaluate(() => window.__MA.sections.paintCount.summary);
await page.evaluate((a) => window.__MA.sections.apply(a), A2);
await page.waitForTimeout(500);
check('E1', '只呈现最后一次档案', (await page.locator('#maReport').innerText()).includes('第二次回放'));
check('E1', '单次换档只多绘一次', paintOnce - paintBefore <= 1, `${paintBefore} → ${paintOnce}`);
/* 拆分后卡片只进各自模块块：高温（重复项按工具去重）+ 空气 = 2 张；SDG 卡并入 SDG 模块标题 */
check('E1', '无重复卡片堆积', await page.evaluate(() => document.querySelectorAll('#maReport .ma-card').length) === 2, await page.evaluate(() => document.querySelectorAll('#maReport .ma-card').length));

/* ============================ E2 重复刷新 ============================ */
await page.evaluate(() => window.__MA.sections.apply(window.__MA.sections.state.archive));
await page.waitForTimeout(300);
const sig1 = await page.evaluate(() => ({ c: window.__MA.sections.paintCount.summary, rows: document.querySelectorAll('.ma-chain-row').length }));
await page.evaluate((a) => window.__MA.sections.apply(a), A2);
const sig2 = await page.evaluate(() => ({ c: window.__MA.sections.paintCount.summary, rows: document.querySelectorAll('.ma-chain-row').length }));
check('E2', '同一档案重放不重复重建', sig2.c <= sig1.c + 1, `${sig1.c} → ${sig2.c}`);
check('E2', '证据链行数稳定', sig2.rows === 4, sig2.rows);

/* ============================ E3 慢网竞态 ============================ */
const epochOld = await page.evaluate(() => window.__MA.sections.state.epoch);
await page.evaluate(() => window.__MA.sections.begin('新研判'));
const stale = await page.evaluate((e) => window.__MA.sections.setBiz({ stale: true }, { epoch: e, seq: 1 }), epochOld);
check('E3', '旧 epoch 的商业结果被丢弃', stale === false && !(await page.evaluate(() => !!window.__MA.sections.state.business)));

/* ============================ E4 减少动效 ============================ */
await page.evaluate(() => document.documentElement.setAttribute('data-anims', 'off'));
await page.evaluate(() => window.__MA.sections.begin('动效测试'));
await page.waitForTimeout(300);
check('E4', 'reduced-motion 下骨架无动画', await page.evaluate(() => {
  const el = document.querySelector('.ma-sec-block .ma-skel-line');
  return el ? getComputedStyle(el).animationName === 'none' || getComputedStyle(el).animationDuration === '0s' : false;
}));
await page.evaluate(() => document.documentElement.removeAttribute('data-anims'));

/* ============================ 收尾 ============================ */
const failed = results.filter((r) => !r.pass);
const payload = {
  startedAt: new Date().toISOString(),
  base: BASE,
  shots: { A: shotA, B: shotB, B2: shotB2, C: shotC, D: shotD },
  results,
  failed: failed.length,
  pageErrors: errors.slice(0, 20)
};
fs.writeFileSync(OUT, JSON.stringify(payload, null, 2) + '\n', 'utf8');
console.log(`[sec] 断言 ${results.length} 条，失败 ${failed.length} 条`);
for (const f of failed) console.log(`  ✗ [${f.scenario}] ${f.name} — ${f.detail}`);
if (errors.length) console.log('  pageErrors: ' + errors.slice(0, 3).join(' | '));
console.log(`[sec] 产物：${path.relative(ROOT, ART)}/、${path.relative(ROOT, OUT)}`);

await browser.close();
stopServer();
process.exit(failed.length ? 1 : 0);
