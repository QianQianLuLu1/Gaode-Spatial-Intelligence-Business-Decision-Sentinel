#!/usr/bin/env node
/**
 * 应急就医路线在线实测（开发期取证脚本，不进交付链路）
 *
 * 目的：用本机 .env 的真实 Key 跑一次「候选点 → 最近医院」的 AMap.Driving，
 * 确认红色路线、距离、耗时、证据卡都真实出现；任何一步失败都按「未实测」落码，不伪造。
 *
 * 用法：
 *   node work/verify-driving-emergency.mjs
 *   node work/verify-driving-emergency.mjs --port=8791 --headed
 *
 * 前置：本机 .env 已配置 AMAP_JSAPI_KEY / AMAP_SECURITY_JS_CODE / AMAP_MCP_WEB_SERVICE_KEY。
 * 退出码：0 全部通过；3 未实测（含失败码）；2 环境/参数错误。
 */

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const OUT = path.join(ROOT, 'work', 'driving-evidence-2026-12-05');

const argv = process.argv.slice(2);
const opt = (name, def) => {
  const eq = argv.find((a) => a.startsWith('--' + name + '='));
  if (eq) return eq.slice(name.length + 3);
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def;
};
const has = (name) => argv.some((a) => a === '--' + name || a.startsWith('--' + name + '='));
const PORT = Number(opt('port', 8791));
const HEADED = has('headed');
if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535) {
  console.error('[verify] --port 非法：' + PORT);
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nowIso = () => new Date().toISOString();

let chromium;
try {
  chromium = createRequire(path.join(HERE, '.gui-tools', 'package.json'))('playwright').chromium;
} catch {
  console.error('[verify] 缺少 playwright：work/.gui-tools 未安装，无法实测');
  process.exit(2);
}

fs.mkdirSync(OUT, { recursive: true });
const logLines = [];
const log = (msg) => { const line = `[${new Date().toISOString()}] ${msg}`; logLines.push(line); console.log(line); };

/* ---------------------------- 服务 ---------------------------- */
async function portBusy(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1800) });
    return r.ok;
  } catch { return false; }
}

async function startServer(port) {
  if (await portBusy(port)) throw new Error(`端口 ${port} 已被占用，先关闭残留 serve.mjs（netstat -ano | findstr :${port}）`);
  /* 不设 GE_NO_ENV：本脚本必须走真实 Key；只去掉继承里的离线/零密钥开关 */
  const env = { ...process.env, PORT: String(port) };
  delete env.GE_NO_ENV;
  delete env.GE_OFFLINE;
  const proc = spawn(process.execPath, [path.join(ROOT, 'serve.mjs')], {
    cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  const logFile = path.join(OUT, 'serve.log');
  const sink = fs.createWriteStream(logFile, { flags: 'w' });
  proc.stdout.on('data', (d) => sink.write(d));
  proc.stderr.on('data', (d) => sink.write(d));
  const t0 = Date.now();
  while (Date.now() - t0 < 25000) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1500) });
      if (r.ok) {
        const j = await r.json();
        if (j.service === 'earth-showroom') return { proc, health: j, logFile };
      }
    } catch { /* 未就绪 */ }
    await sleep(300);
  }
  throw new Error(`serve.mjs 25s 未就绪，日志：${logFile}`);
}

function stopServer(proc) {
  if (!proc || proc.exitCode != null) return;
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true });
    else proc.kill('SIGTERM');
  } catch { /* 退出清理失败不影响证据 */ }
}

/* ---------------------------- 浏览器 ---------------------------- */
async function launchBrowser() {
  const attempts = [{ channel: 'msedge' }, { channel: 'chrome' }, {}];
  let last;
  for (const a of attempts) {
    try {
      return await chromium.launch({
        ...a,
        headless: !HEADED,
        args: ['--enable-unsafe-swiftshader', '--no-first-run', '--no-default-browser-check', '--disable-dev-shm-usage'],
      });
    } catch (e) { last = e; }
  }
  throw last;
}

/* 读证据卡上的字段行（dl 的 dt/dd 对），用于断言而不是靠人工看截图 */
const CARD_SNAPSHOT = () => {
  const el = document.querySelector('.ov-info');
  if (!el) return null;
  const rows = {};
  for (const dt of Array.from(el.querySelectorAll('dt'))) {
    const dd = dt.nextElementSibling;
    rows[(dt.textContent || '').trim()] = dd ? (dd.textContent || '').trim() : '';
  }
  return { title: (el.querySelector('h4') || {}).textContent || '', rows, text: el.innerText || '' };
};

async function main() {
  const startedAt = nowIso();
  const assert = [];
  const ok = (name, pass, detail) => assert.push({ name, pass: !!pass, detail: detail == null ? '' : String(detail) });
  const failures = [];
  const fail = (code, detail) => { if (!failures.includes(code)) failures.push(code); log(`FAIL ${code} ${detail || ''}`); };

  let server = null;
  let browser = null;
  const result = { started_at: startedAt, port: PORT, ok: false, failure_codes: [], assertions: [], route: null, card: null, steps: [], shots: [] };

  try {
    server = await startServer(PORT);
    const base = `http://127.0.0.1:${PORT}`;
    const health = server.health || {};
    const jsapiHealth = health.jsapi || null;
    log(`health: jsapi=${JSON.stringify(jsapiHealth && { configured: jsapiHealth.configured, enabled: jsapiHealth.enabled, mode: jsapiHealth.mode })} amap=${JSON.stringify(health.amap || null)}`);
    result.health = { jsapi: jsapiHealth, amap: health.amap || null };

    if (!jsapiHealth || jsapiHealth.configured !== true || jsapiHealth.enabled !== true) { fail('jsapi_not_configured', 'AMAP_JSAPI_KEY / AMAP_SECURITY_JS_CODE 未配置'); }
    if (!health.amap || health.amap.configured !== true) { fail('mcp_not_configured', 'AMAP_MCP_WEB_SERVICE_KEY 未配置'); }

    browser = await launchBrowser();
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') log('page-error: ' + m.text().slice(0, 160)); });
    page.on('response', (r) => { if (r.status() >= 400) log(`http ${r.status()} ${r.url().slice(0, 120)}`); });

    await page.addInitScript(() => {
      try { for (const k of Object.keys(localStorage)) if (k.startsWith('earth.')) localStorage.removeItem(k); } catch { /* 首次访问无 storage */ }
    });

    await page.goto(base + '/?ma_debug', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => document.documentElement.getAttribute('data-boot') === 'ready', null, { timeout: 45000 }).catch(() => {});
    const booted = await page.evaluate(() => document.documentElement.getAttribute('data-boot'));
    ok('页面启动就绪', booted === 'ready', booted);

    /* 五一广场预设计划：biz.emergency='医院'，锚点=长沙五一广场；这里用 demo 编排避免依赖大模型 */
    await page.evaluate(() => document.getElementById('maDemo').click());
    log('已触发五一广场预设计划（demo 编排 + 真实 MCP）');

    let state = '';
    const tPlan = Date.now();
    while (Date.now() - tPlan < 240000) {
      state = await page.evaluate(() => (window.__MA ? window.__MA.state() : 'no_debug'));
      if (state === 'DONE' || state === 'ERROR' || state === 'FALLBACK_ERROR') break;
      await sleep(500);
    }
    ok('研判流程完成', state === 'DONE', state);
    if (state !== 'DONE') fail('pipeline_' + String(state || 'timeout').toLowerCase(), `state=${state}`);

    result.steps = await page.evaluate(() => {
      const steps = (window.__MA && window.__MA.MA.run && window.__MA.MA.run.steps) || [];
      return steps.map((s) => ({ tool: s.tool, ok: !!(s.result && s.result.ok), mode: s.result && s.result.data_mode, note: s.result && s.result.note }));
    });
    const mcpAround = result.steps.filter((s) => s.tool === 'amap_around_search');
    ok('MCP 周边检索已执行', mcpAround.length >= 3, `around=${mcpAround.length}`);

    /* 进 3D：首访可能已在 800ms 后自动进入（清过 localStorage），已进入就不能再点开关（会退出） */
    const wasActive = await page.evaluate(() => !!(window.__AMAP3D_OV && window.__AMAP3D_OV.state.active));
    if (!wasActive) {
      await page.evaluate(() => document.getElementById('btnSettings').click());
      await page.waitForTimeout(400);
      await page.evaluate(() => document.getElementById('tglAmap3d').click());
    }
    let stage = false;
    try {
      await page.waitForFunction(() => {
        const el = document.getElementById('amap3dStage');
        return el && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0;
      }, null, { timeout: 25000 });
      stage = true;
    } catch { stage = false; }
    ok('3D 舞台已打开', stage);
    if (!stage) fail('jsapi_disabled', '3D 舞台未出现');

    /* 等证据包补齐（MCP 医院点 + JSAPI PlaceSearch + Walking + Driving 都是异步） */
    let diag = null;
    const tRoute = Date.now();
    while (Date.now() - tRoute < 90000) {
      diag = await page.evaluate(() => {
        const b = window.__AMAP3D_OV.bundle();
        const st = window.__AMAP3D_OV.state;
        return {
          bundle: b ? {
            city: b.city && b.city.id, points: (b.points || []).length, radius: b.radius,
            keywords: b.keywords || null, skipped: b.skipped || [], unreachable: b.unreachable || [],
            pointsByKeyword: (b.points || []).reduce((m, p) => {
              const k = (p && p.evidence && p.evidence.keywords) || '(none)';
              m[k] = (m[k] || 0) + 1; return m;
            }, {}),
            routes: (b.routes || []).map((r) => ({ mode: r.mode, distance: r.distance, duration: r.duration, points: (r.path || []).length, evidence: r.evidence || null })),
          } : null,
          polylines: (((st || {}).ov || {}).polylines || []).map((l) => {
            const o = (l.getOptions && l.getOptions()) || {};
            return { color: o.strokeColor || null, weight: o.strokeWeight || null, ext: (l.getExtData && l.getExtData()) || null };
          }),
        };
      }).catch(() => null);
      const routes = (diag && diag.bundle && diag.bundle.routes) || [];
      if (routes.some((r) => r.mode === 'driving-emergency')) break;
      await sleep(1000);
    }
    result.diag = diag;
    const routes = (diag && diag.bundle && diag.bundle.routes) || [];
    const drive = routes.find((r) => r.mode === 'driving-emergency') || null;
    result.route = drive;

    if (!diag || !diag.bundle) fail('no_bundle', '未取到证据包');
    if (!drive) {
      const unreach = ((diag && diag.bundle && diag.bundle.unreachable) || []).map((u) => u.tool + ':' + u.reason).join(', ');
      const skipped = ((diag && diag.bundle && diag.bundle.skipped) || []).map((s) => s.kind + ':' + s.reason).join(', ');
      const byKw = (diag && diag.bundle && diag.bundle.pointsByKeyword) || {};
      const emergKw = (diag && diag.bundle && diag.bundle.keywords && diag.bundle.keywords.emergency) || '医院';
      const hasEmergencyPoint = (byKw[emergKw] || 0) > 0;
      fail(hasEmergencyPoint ? 'no_geometry' : 'no_emergency_poi', `routes=${routes.map((r) => r.mode).join('|')} byKeyword=${JSON.stringify(byKw)} unreachable=${unreach} skipped=${skipped}`);
    }

    ok('应急路线存在', !!drive, drive && drive.mode);
    ok('证据来源为 AMap.Driving', !!(drive && drive.evidence && drive.evidence.tool === 'AMap.Driving'), drive && drive.evidence && drive.evidence.tool);
    ok('用途标记为应急就医', !!(drive && drive.evidence && drive.evidence.purpose === 'emergency_care'), drive && drive.evidence && drive.evidence.purpose);
    ok('数据模式为 realtime', !!(drive && drive.evidence && drive.evidence.data_mode === 'realtime'), drive && drive.evidence && drive.evidence.data_mode);
    ok('距离与耗时均为正', !!(drive && drive.distance > 0 && drive.duration > 0), drive && `${drive.distance} m / ${drive.duration} s`);
    ok('同时存在步行路线（两类不混用）', routes.some((r) => r.mode === 'walking'), routes.map((r) => r.mode).join('|'));

    const red = ((diag && diag.polylines) || []).filter((p) => p.color === '#ff6b6b' && p.weight === 5);
    ok('红色应急线已绘制（#ff6b6b / 5px）', red.length === 1, JSON.stringify(red.map((p) => ({ c: p.color, w: p.weight }))));

    if (drive) {
      /* 缩到路线范围再截图：默认城市视野下 1.8 km 的线几乎看不出 */
      const fitted = await page.evaluate(() => {
        const st = window.__AMAP3D_OV.state;
        const list = ((st || {}).ov || {}).polylines || [];
        const line = list.find((l) => { const o = (l.getOptions && l.getOptions()) || {}; return o.strokeColor === '#ff6b6b'; });
        if (!line || !st.map) return false;
        st.map.setFitView([line], false, [120, 120, 160, 120]);
        return true;
      });
      ok('视野已对准应急路线', fitted);
      await page.waitForTimeout(2200); /* 等瓦片与线重绘，不剪掉加载 */
      const shot1 = path.join(OUT, '01-red-route.png');
      await page.screenshot({ path: shot1 });
      result.shots.push(path.relative(ROOT, shot1));

      /* 触发真实点击回调：找到那条红线的 AMap 对象并 emit('click')，读它自己生成的证据卡 */
      const clickRes = await page.evaluate(() => {
        const st = window.__AMAP3D_OV.state;
        const list = ((st || {}).ov || {}).polylines || [];
        const line = list.find((l) => {
          const o = (l.getOptions && l.getOptions()) || {};
          return o.strokeColor === '#ff6b6b';
        });
        if (!line) return { clicked: false, reason: 'polyline_not_found' };
        line.emit('click', { lnglat: (line.getPath && line.getPath()[0]) || null });
        return { clicked: true };
      });
      ok('红线点击回调已触发', clickRes.clicked, clickRes.reason || '');
      await page.waitForTimeout(500);
      const card = await page.evaluate(CARD_SNAPSHOT);
      result.card = card;
      ok('证据卡已打开', !!card, card && card.title);
      const rows = (card && card.rows) || {};
      ok('卡片含来源', !!rows['来源'] && rows['来源'].indexOf('Driving') >= 0, rows['来源']);
      ok('卡片含时间', !!rows['时间'] && rows['时间'] !== '未提供', rows['时间']);
      ok('卡片含数据模式', !!rows['数据模式'] && rows['数据模式'].indexOf('实时') >= 0, rows['数据模式']);
      ok('卡片含距离', !!rows['距离'] && /m$/.test(rows['距离']), rows['距离']);
      ok('卡片含耗时', !!rows['耗时'] && /(min|s)$/.test(rows['耗时']), rows['耗时']);
      ok('卡片标题含医院名', !!(card && drive && drive.evidence && drive.evidence.destination && card.title.indexOf(drive.evidence.destination) >= 0), card && card.title);

      const shot2 = path.join(OUT, '02-evidence-card.png');
      await page.screenshot({ path: shot2 });
      result.shots.push(path.relative(ROOT, shot2));
    }
  } catch (err) {
    fail('script_error', err && err.message);
    result.error = String((err && err.message) || err);
  } finally {
    if (browser) await browser.close().catch(() => {});
    stopServer(server && server.proc);
  }

  result.finished_at = nowIso();
  result.assertions = assert;
  result.failure_codes = failures;
  result.ok = failures.length === 0 && assert.every((a) => a.pass);
  if (!result.ok && failures.length === 0) result.failure_codes.push('assertion_failed');

  fs.writeFileSync(path.join(OUT, 'routes.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(OUT, 'verify.log'), logLines.join('\n') + '\n', 'utf8');

  const line = (a) => `| ${a.pass ? '通过' : '未通过'} | ${a.name} | ${String(a.detail).replace(/\|/g, '/').slice(0, 90)} |`;
  const md = [
    '# 应急就医路线在线实测报告',
    '',
    `- 执行时间：${result.started_at} → ${result.finished_at}`,
    `- 点位：长沙五一广场（预设计划锚点），应急关键词「医院」，半径 1500 m`,
    `- 结论：**${result.ok ? '已实测通过' : '未实测'}**${result.ok ? '' : `（失败码：${result.failure_codes.join(', ')}）`}`,
    `- 原始数据：\`routes.json\`；服务日志：\`serve.log\`；执行日志：\`verify.log\``,
    '',
    '## 断言逐项',
    '',
    '| 结果 | 断言 | 实测值 |',
    '|---|---|---|',
    ...assert.map(line),
    '',
  ];
  if (result.route) {
    md.push('## 路线事实', '',
      `- 距离：${result.route.distance} m`,
      `- 耗时（Driving 返回）：${result.route.duration} s ≈ ${Math.round(result.route.duration / 60)} min`,
      `- 目的地：${(result.route.evidence && result.route.evidence.destination) || '—'}`,
      `- 几何点数：${result.route.points}`,
      `- 证据：tool=${result.route.evidence && result.route.evidence.tool} / data_mode=${result.route.evidence && result.route.evidence.data_mode} / as_of=${result.route.evidence && result.route.evidence.as_of}`,
      '');
  }
  if (result.card) {
    md.push('## 证据卡实读', '', '| 字段 | 值 |', '|---|---|',
      `| 标题 | ${result.card.title} |`,
      ...Object.entries(result.card.rows).map(([k, v]) => `| ${k} | ${v} |`), '');
  }
  if (!result.ok) {
    md.push('## 未实测时的材料口径', '',
      '- 作品方案 / 符合性声明 / 一页纸统一写「`AMap.Driving` 已接入代码，本轮在线实测未通过」，并附失败码。',
      '- 不得写「已支持」「已调用成功」，不得用旧截图或冻结样例冒充本次实时结果。', '');
  }
  md.push('## 截图', '', ...(result.shots.length ? result.shots.map((s) => `- \`${s}\``) : ['- 无（未通过时不补拍假画面）']), '');
  fs.writeFileSync(path.join(OUT, 'report.md'), md.join('\n'), 'utf8');

  console.log(`\n[verify] ${result.ok ? '已实测通过' : '未实测'} → ${path.relative(ROOT, OUT)}`);
  process.exit(result.ok ? 0 : 3);
}

await main();
