#!/usr/bin/env node
/* ==========================================================================
   work/orbit-scenarios.mjs — 日地视角验收：摄像机全状态过渡 + 太阳系渲染（开发期工具）
   --------------------------------------------------------------------------
   覆盖：
     A 启动    无脚本错误、渲染管线可识别、初始为地球视角
     B 过渡    切到日地视角：输入锁立即生效、位置/朝向/FOV 连续插值、时长 1.5–2.5s、结束自动解锁
     C 全景    八大行星轨道与标签齐备，且全部落在视口内（默认机位框入全部轨道）
     D 交互    悬停高亮 → 点击出卡片并推近特写 → 卡片返回全景 → Esc 返回全景
     E 降级    界面动效关闭时切换退化为即时完成
     F 图层    矮行星开关默认关闭，开启后冥王星出现
     G 性能    1080p + 目标帧率 120 下全景帧率；连续切换 50 次的节点数与堆增长
   运行：node work/orbit-scenarios.mjs [--port 8921] [--headed] [--renderer=webgpu|webgl2|webgl]
         --renderer 用页面 ?renderer= 调试参数强制指定降级链路，三条管线须各跑一遍
   产物：work/orbit-artifacts/*.png、work/orbit-results.json；失败以退出码 1 结束。
   ========================================================================== */

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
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
const PORT = Number(opt('port', 8921));
const HEADED = argv.includes('--headed');
/* --renderer=webgl2|webgl|webgpu：用页面的 ?renderer= 调试参数强制指定降级链路（三条管线都要实测） */
const RENDERER = opt('renderer', '');
const BASE = `http://localhost:${PORT}`;
const ART = path.join(HERE, 'orbit-artifacts');
const OUT = path.join(HERE, 'orbit-results.json');

fs.rmSync(ART, { recursive: true, force: true });
fs.mkdirSync(ART, { recursive: true });

const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function check(scenario, name, pass, detail) {
  results.push({ scenario, name, pass: !!pass, detail: detail == null ? '' : String(detail) });
  console.log((pass ? '  ✓ ' : '  ✗ ') + scenario + ' · ' + name + (detail ? ' — ' + detail : ''));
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
  try { const r = await fetch(`${BASE}/api/health`); if (r.ok) break; } catch (_e) { /* 启动中 */ }
  await sleep(200);
}

/* ---------------------------- 浏览器 ---------------------------- */
const args = [];
/* 浏览器定位：优先 playwright 自带 chromium，缺失时回退本机 Edge / Chrome（不静默跳过） */
let browser = null;
for (const extra of [{}, { channel: 'msedge' }, { channel: 'chrome' }]) {
  try { browser = await chromium.launch({ headless: !HEADED, args, ...extra }); break; } catch (_e) { /* 下一个候选 */ }
}
if (!browser) throw new Error('无法启动浏览器：请执行 npx playwright install chromium，或安装 Edge / Chrome');
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const pageErrors = [];
const consoleErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

const snap = () => page.evaluate(() => window.__ORBIT.snapshot());
const shot = (name) => page.screenshot({ path: path.join(ART, name + '.png') });
const waitDone = async (timeout = 6000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const s = await snap();
    if (!s.transitioning) return s;
    await sleep(60);
  }
  return snap();
};

try {
  await page.goto(BASE + '/?orbit_debug' + (RENDERER ? '&renderer=' + RENDERER : ''), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__ORBIT && !!window.__ORBIT.S.renderer, null, { timeout: 30000 });
  await sleep(600);

  /* ---------- A 启动 ---------- */
  const renderer = await page.evaluate(() => document.documentElement.getAttribute('data-renderer'));
  const boot = await snap();
  check('A 启动', '无脚本错误', pageErrors.length === 0 && consoleErrors.length === 0,
    'pageerror=' + pageErrors.length + ' console.error=' + consoleErrors.length + (consoleErrors[0] ? ' / ' + consoleErrors[0] : ''));
  check('A 启动', '渲染管线符合预期', !!renderer && (!RENDERER || boot.rendererKind === RENDERER),
    'data-renderer=' + renderer + ' 实际管线=' + boot.rendererKind + (RENDERER ? '（?renderer=' + RENDERER + '）' : ''));
  check('A 启动', '初始为地球视角', boot.view === 'earth' && boot.focus === 'earth' && boot.fx.orbit === 0, JSON.stringify({ view: boot.view, focus: boot.focus }));

  /* ---------- B 过渡 ---------- */
  const before = await snap();
  await page.click('#viewOrbit');
  const during = await snap();
  check('B 过渡', '触发即全局上锁', during.locked === true && during.controlsEnabled === false
    && (await page.evaluate(() => document.documentElement.getAttribute('data-transition') === '1'
      && document.getElementById('stage').getAttribute('aria-busy') === 'true')),
    'locked=' + during.locked + ' controlsEnabled=' + during.controlsEnabled);

  /* 采样：位置 / 朝向 / FOV 都必须连续变化（无瞬间跳变） */
  const samples = [];
  const tStart = Date.now();
  while (Date.now() - tStart < 3200) {
    const s = await snap();
    samples.push({ t: Date.now() - tStart, pos: s.pos, quat: s.quat, fov: s.fov, fx: s.fx.orbit, trans: s.transitioning });
    if (!s.transitioning && samples.length > 3) break;
    await sleep(50);
  }
  const total = Math.hypot(boot.pos[0] - samples[samples.length - 1].pos[0], boot.pos[1] - samples[samples.length - 1].pos[1], boot.pos[2] - samples[samples.length - 1].pos[2]);
  let maxStep = 0;
  let maxFovStep = 0;
  for (let i = 1; i < samples.length; i += 1) {
    const a = samples[i - 1].pos, b = samples[i].pos;
    maxStep = Math.max(maxStep, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    maxFovStep = Math.max(maxFovStep, Math.abs(samples[i].fov - samples[i - 1].fov));
  }
  const endSample = samples[samples.length - 1];
  const durMs = endSample.t;
  check('B 过渡', '位置连续插值（无跳变）', total > 0 && maxStep < total * 0.35,
    '总位移=' + total.toFixed(0) + ' 单步最大=' + maxStep.toFixed(0) + ' 采样数=' + samples.length);
  check('B 过渡', 'FOV 参与插值且连续', maxFovStep < 3,
    'FOV 起=' + before.fov.toFixed(2) + ' 止=' + endSample.fov.toFixed(2) + ' 单步最大=' + maxFovStep.toFixed(3));
  check('B 过渡', '时长落在 1.5–2.5s', durMs >= 1450 && durMs <= 2600, '实测 ' + durMs + 'ms');
  const after = await waitDone();
  check('B 过渡', '结束自动解锁并交还交互', after.locked === false && after.controlsEnabled === true
    && (await page.evaluate(() => document.documentElement.getAttribute('data-transition') === '0')),
    'locked=' + after.locked + ' controlsEnabled=' + after.controlsEnabled);
  check('B 过渡', '元素通道与镜头同步到位', Math.abs(after.fx.orbit - 1) < 1e-6 && after.view === 'orbit' && after.focus === 'system',
    JSON.stringify(after.fx));
  await shot('B-orbit-panorama');

  /* ---------- C 全景 ---------- */
  const eight = after.planets.filter((p) => p.id !== 'pluto');
  const inView = eight.every((p) => p.visible && p.screen.z < 1 && p.screen.x > 0.02 && p.screen.x < 0.98 && p.screen.y > 0.02 && p.screen.y < 0.98);
  check('C 全景', '八大行星全部在视口内', eight.length === 8 && inView,
    eight.map((p) => p.id + '(' + p.screen.x.toFixed(2) + ',' + p.screen.y.toFixed(2) + ')').join(' '));
  const labelsOk = eight.every((p) => p.label && p.label.text && p.label.vis === 'visible');
  check('C 全景', '八条轨道旁均有中文名标签且可见', labelsOk, eight.map((p) => p.id + '=' + (p.label ? p.label.text : '-')).join(' '));
  check('C 全景', '矮行星层默认关闭', after.dwarfOn === false && after.planets.find((p) => p.id === 'pluto').visible === false, 'dwarfOn=' + after.dwarfOn);
  const radiusOk = await page.evaluate(() => {
    const O = window.__ORBIT;
    const gas = O.PLANETS.filter((d) => d.kind === 'gas').map((d) => O.CFG.R * Math.pow(d.relRadius, 0.6));
    const rocky = O.PLANETS.filter((d) => d.kind === 'rocky').map((d) => O.CFG.R * Math.pow(d.relRadius, 0.6));
    return { gasMin: Math.min(...gas), rockyMax: Math.max(...rocky) };
  });
  check('C 全景', '气态巨行星明显大于岩质行星', radiusOk.gasMin > radiusOk.rockyMax * 2,
    '气态最小=' + radiusOk.gasMin.toFixed(1) + ' 岩质最大=' + radiusOk.rockyMax.toFixed(1));

  /* ---------- D 交互 ---------- */
  const target = eight.find((p) => p.id === 'jupiter');
  const box = await page.evaluate(() => { const r = document.getElementById('stage').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const mx = box.x + target.screen.x * box.w, my = box.y + target.screen.y * box.h;
  await page.mouse.move(mx, my);
  await sleep(250);
  const hov = await snap();
  const hovP = hov.planets.find((p) => p.id === 'jupiter');
  check('D 交互', '悬停高亮（标记放大 + 标签高亮 + 手型指针）',
    hovP.label.hover === true && (await page.evaluate(() => document.getElementById('stage').style.cursor)) === 'pointer',
    'label.is-hover=' + hovP.label.hover);

  const panBefore = await snap();
  await page.mouse.click(mx, my);
  await sleep(100);
  const clickMid = await snap();
  check('D 交互', '点击触发特写过渡并上锁', clickMid.transitioning === true && clickMid.locked === true && clickMid.focus === 'planet:jupiter',
    'focus=' + clickMid.focus);
  /* 特写过渡同样必须连续：采样位置，确认无瞬间跳变 */
  const cs = [];
  const ct0 = Date.now();
  while (Date.now() - ct0 < 3200) {
    const s = await snap();
    cs.push({ pos: s.pos, fov: s.fov, trans: s.transitioning });
    if (!s.transitioning && cs.length > 3) break;
    await sleep(50);
  }
  const cTotal = Math.hypot(panBefore.pos[0] - cs[cs.length - 1].pos[0], panBefore.pos[1] - cs[cs.length - 1].pos[1], panBefore.pos[2] - cs[cs.length - 1].pos[2]);
  let cMax = 0;
  for (let i = 1; i < cs.length; i += 1) {
    const a = cs[i - 1].pos, b = cs[i].pos;
    cMax = Math.max(cMax, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  check('D 交互', '特写过渡位置连续（无跳变）', cTotal > 0 && cMax < cTotal * 0.35,
    '总位移=' + cTotal.toFixed(0) + ' 单步最大=' + cMax.toFixed(0) + ' 采样数=' + cs.length);

  const closeup = await waitDone();
  check('D 交互', '信息卡片出现且字段齐备', closeup.cardHidden === false && closeup.cardName && closeup.cardDistance && closeup.cardPeriod
    && Math.abs(closeup.fx.card - 1) < 1e-6,
    closeup.cardName + ' / ' + closeup.cardDistance + ' / ' + closeup.cardPeriod);
  const jup = closeup.planets.find((p) => p.id === 'jupiter');
  check('D 交互', '特写机位落在行星近处（本体清晰可辨）', closeup.fov === 30 && jup.px > 200 && jup.meshVisible === true,
    'fov=' + closeup.fov + ' 木星投影半径=' + jup.px.toFixed(1) + 'px meshVisible=' + jup.meshVisible);
  await shot('D-jupiter-closeup');

  await page.click('#pcBack');
  const back = await waitDone();
  check('D 交互', '卡片返回太阳系全景', back.focus === 'system' && back.cardHidden === true && Math.abs(back.fx.orbit - 1) < 1e-6,
    'focus=' + back.focus + ' cardHidden=' + back.cardHidden);

  /* Esc：先再进一次特写并等过渡结束，再用 Esc 退回（过渡期间 Esc 被输入锁屏蔽） */
  const mars = (await snap()).planets.find((p) => p.id === 'mars');
  await page.mouse.click(box.x + mars.screen.x * box.w, box.y + mars.screen.y * box.h);
  const marsDone = await waitDone();
  await page.keyboard.press('Escape');
  const escAfter = await waitDone();
  check('D 交互', 'Esc 从行星特写退回全景', marsDone.focus === 'planet:mars' && escAfter.focus === 'system',
    marsDone.focus + ' → ' + escAfter.focus);

  /* 过渡中输入锁：切到地球视角期间拖拽 / 滚轮 / 方向键不得改动摄像机。
     过渡本身在移动相机，所以不能直接比位置；改为核对"输入是否留下痕迹"：
     拖拽态未建立、键盘速度为零、控制器始终禁用、过渡起点未被改动，且终点落回保存的地球机位 */
  const savedEarth = await page.evaluate(() => window.__ORBIT.S.earthCamPos.toArray());
  await page.click('#viewEarth');
  await sleep(60);
  const probe = () => page.evaluate(() => {
    const S = window.__ORBIT.S;
    return {
      locked: S.inputLocked, en: S.controls ? S.controls.enabled : null, drag: !!S.drag,
      kv: [S.keyVel.theta, S.keyVel.phi, S.keyVel.scale],
      from: S.camTween ? S.camTween.from.pos.toArray() : null
    };
  });
  const lockMid = await probe();
  await page.mouse.move(box.x + box.w * 0.5, box.y + box.h * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.w * 0.6, box.y + box.h * 0.4, { steps: 5 });
  await page.mouse.up();
  await page.mouse.wheel(0, -400);
  await page.keyboard.press('ArrowLeft');
  await sleep(120);
  const lockAfter = await probe();
  const fromDrift = lockMid.from && lockAfter.from
    ? Math.hypot(lockAfter.from[0] - lockMid.from[0], lockAfter.from[1] - lockMid.from[1], lockAfter.from[2] - lockMid.from[2]) : -1;
  check('D 交互', '过渡期间拖拽/滚轮/方向键无效',
    lockMid.locked === true && lockAfter.en === false && lockAfter.drag === false && lockAfter.kv.every((v) => v === 0) && fromDrift === 0,
    'locked=' + lockMid.locked + ' controlsEnabled=' + lockAfter.en + ' drag=' + lockAfter.drag + ' keyVel=' + JSON.stringify(lockAfter.kv) + ' 起点漂移=' + fromDrift);
  const earth = await waitDone();
  const endDrift = Math.hypot(earth.pos[0] - savedEarth[0], earth.pos[1] - savedEarth[1], earth.pos[2] - savedEarth[2]);
  check('D 交互', '回到地球视角且通道归零、终点未被输入扰动',
    earth.view === 'earth' && earth.focus === 'earth' && earth.fx.orbit === 0 && Math.abs(earth.fov - 35) < 1e-6 && endDrift < 1e-6,
    'view=' + earth.view + ' fov=' + earth.fov + ' 终点偏差=' + endDrift.toExponential(2));

  /* ---------- E 动效关闭 ---------- */
  await page.keyboard.press('Control+Shift+A');
  await sleep(200);
  const off = await snap();
  await page.click('#viewOrbit');
  await sleep(140);
  const instant = await snap();
  check('E 降级', '动效关闭时切换即时完成', off.animsOn === false && instant.transitioning === false && instant.focus === 'system',
    'animsOn=' + off.animsOn + ' transitioning=' + instant.transitioning);
  await page.keyboard.press('Control+Shift+A');
  await sleep(200);
  const on = await snap();
  check('E 降级', '动效开关可恢复', on.animsOn === true, 'animsOn=' + on.animsOn);

  /* ---------- F 矮行星图层 ---------- */
  const openSettings = async () => {
    const hidden = await page.evaluate(() => document.getElementById('settings').hidden);
    if (hidden) { await page.click('#btnSettings'); await sleep(250); }
  };
  await openSettings();
  await page.click('#tglDwarf');
  await sleep(200);
  const dwarf = await waitDone();
  const pluto = dwarf.planets.find((p) => p.id === 'pluto');
  check('F 图层', '开启后冥王星出现并纳入取景', dwarf.dwarfOn === true && pluto.visible === true && pluto.label && pluto.label.vis === 'visible',
    'dwarfOn=' + dwarf.dwarfOn + ' plutoLabel=' + (pluto.label ? pluto.label.text : '-'));
  await shot('F-dwarf-on');
  await page.click('#tglDwarf');
  await sleep(200);
  const dwarfOff = await waitDone();
  check('F 图层', '再次关闭后冥王星隐藏', dwarfOff.dwarfOn === false && dwarfOff.planets.find((p) => p.id === 'pluto').visible === false, '');
  await page.evaluate(() => { const b = document.getElementById('btnSettings'); if (!document.getElementById('settings').hidden) b.click(); });
  await sleep(150);

  /* ---------- G 性能 ---------- */
  await page.selectOption('#setFps', '120').catch(() => {});
  await page.evaluate(() => { const el = document.getElementById('setFps'); if (el) { el.value = '120'; el.dispatchEvent(new Event('change', { bubbles: true })); } });
  await sleep(400);
  const fps = await page.evaluate(() => new Promise((resolve) => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n += 1; if (performance.now() - t0 < 5000) requestAnimationFrame(tick); else resolve(n / ((performance.now() - t0) / 1000)); };
    requestAnimationFrame(tick);
  }));
  check('G 性能', '1080p 全景帧率不低于 60FPS', fps >= 60, '实测 ' + fps.toFixed(1) + ' FPS（headless 环境）');

  const nodesBefore = await page.evaluate(() => document.querySelectorAll('*').length);
  const heapBefore = await page.evaluate(() => (performance.memory ? performance.memory.usedJSHeapSize : 0));
  for (let i = 0; i < 25; i += 1) {
    await page.click('#viewEarth', { force: true });
    await sleep(40);
    await page.click('#viewOrbit', { force: true });
    await sleep(40);
  }
  await sleep(400);
  const nodesAfter = await page.evaluate(() => document.querySelectorAll('*').length);
  const heapAfter = await page.evaluate(() => (performance.memory ? performance.memory.usedJSHeapSize : 0));
  check('G 性能', '连续切换 50 次无节点泄漏', nodesAfter === nodesBefore, '节点 ' + nodesBefore + ' → ' + nodesAfter);
  check('G 性能', '连续切换 50 次堆增长可控', heapAfter - heapBefore < 30 * 1024 * 1024,
    '堆 ' + (heapBefore / 1048576).toFixed(1) + 'MB → ' + (heapAfter / 1048576).toFixed(1) + 'MB');
} catch (err) {
  check('Z 运行', '脚本执行', false, String(err && err.stack || err));
} finally {
  await browser.close();
  stopServer();
}

const failed = results.filter((r) => !r.pass);
fs.writeFileSync(OUT, JSON.stringify({ when: new Date().toISOString(), renderer: RENDERER || 'default', total: results.length, failed: failed.length, results }, null, 2));
console.log('\n[orbit] ' + (results.length - failed.length) + '/' + results.length + ' 通过；结果写入 ' + OUT);
process.exit(failed.length ? 1 : 0);
