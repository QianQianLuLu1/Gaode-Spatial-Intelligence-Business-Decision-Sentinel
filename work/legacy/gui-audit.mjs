#!/usr/bin/env node
/**
 * GUI 矩阵审计（开发期脚本，不进交付链路）
 *
 * 2026-12-06 起：本脚本只审计 legacy/index-2026-12-05.html 与旧离线包，属历史基线；
 * 当前主入口的 8 会话基线见 work/gui-audit-app.mjs。
 *
 * 目的：按「视口 × 主题 × 语言 × 数据模式」打开主版本与单 HTML 预览版，
 * 逐表面截图 + 在浏览器内量测 8 条细节规则（基线/图片/图标/间距/遮挡/居中/内边距/可用性），
 * 输出可回溯的截图、指标与汇总。只读页面，不改源码。
 *
 * 用法：
 *   node work/gui-audit.mjs --probe
 *   node work/gui-audit.mjs --target=all --matrix=core
 *   node work/gui-audit.mjs --only=A-1440x900-dark-zh --headed
 *   node work/gui-audit.mjs --target=main --matrix=all --out=work/ui-audit-2026-12-05
 */

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const PREVIEW_NAME = '高德空间智能商业决策哨兵-离线预览.html';
const PREVIEW_PATH = path.join(ROOT, 'offline-preview', PREVIEW_NAME);
const PREVIEW_URL = pathToFileURL(PREVIEW_PATH).href;

/* ---------------------------- 参数 ---------------------------- */
const argv = process.argv.slice(2);
const USAGE = `用法: node work/gui-audit.mjs [--probe] [--target=all|main|preview|preview-http|offline]
  [--matrix=all|core|boundary|modes|langs|renderer] [--only=<id 正则>]
  [--port=8790] [--offline-port=8895] [--out=work/ui-audit-YYYY-MM-DD] [--headed]`;
const opt = (name, def) => {
  const eq = argv.find((a) => a.startsWith('--' + name + '='));
  if (eq) return eq.slice(name.length + 3);
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def;
};
const has = (name) => argv.some((a) => a === '--' + name || a.startsWith('--' + name + '='));
const fail = (msg) => { console.error('[gui-audit] ' + msg); console.error(USAGE); process.exit(2); };

const TARGET = opt('target', 'all');
const MATRIX = opt('matrix', 'all');
const ONLY = opt('only', null);
const HEADED = has('headed');
const PORT = Number(opt('port', 8790));
const OFFLINE_PORT = Number(opt('offline-port', 8895));
const OUT = path.resolve(ROOT, opt('out', 'work/ui-audit-2026-12-05'));
const MAIN_BASE = `http://localhost:${PORT}`;
const OFFLINE_BASE = `http://localhost:${OFFLINE_PORT}`;

const TARGETS_OK = ['all', 'main', 'preview', 'preview-http', 'offline'];
const MATRICES_OK = ['all', 'core', 'boundary', 'modes', 'langs', 'renderer', 'rest'];
if (!TARGETS_OK.includes(TARGET)) fail(`--target 非法：${TARGET}`);
if (!MATRICES_OK.includes(MATRIX)) fail(`--matrix 非法：${MATRIX}`);
if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535) fail(`--port 非法：${PORT}`);
if (!Number.isInteger(OFFLINE_PORT) || OFFLINE_PORT < 1024 || OFFLINE_PORT > 65535) fail(`--offline-port 非法：${OFFLINE_PORT}`);
if (ONLY) { try { new RegExp(ONLY); } catch (e) { fail(`--only 正则非法：${ONLY}`); } }
if (!OUT.startsWith(path.join(ROOT, 'work') + path.sep)) fail(`--out 必须位于 work/ 下：${OUT}`);

/* ---------------------------- playwright ---------------------------- */
let chromium = null;
const PW_DIRS = ['gui', '.gui-tools'].map((dir) => path.join(ROOT, 'work', dir));
for (const dir of PW_DIRS) {
  try {
    chromium = createRequire(path.join(dir, 'package.json'))('playwright').chromium;
    break;
  } catch { /* 尝试下一个候选 */ }
}
if (!chromium && !has('probe')) {
  console.error('[gui-audit] 缺少 playwright：在 work/gui 或 work/.gui-tools 下安装（本仓库已有 work/.gui-tools）');
  process.exit(2);
}

const PW_VERSION = (() => {
  for (const dir of PW_DIRS) {
    try { return createRequire(path.join(dir, 'package.json'))('playwright/package.json').version; } catch { /* */ }
  }
  return null;
})();

/* ---------------------------- 工具 ---------------------------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();
const esc = (s) => String(s).replace(/[^\w\u4e00-\u9fa5.-]+/g, '_').slice(0, 120);

/* ---------------------------- 浏览器探针 ---------------------------- */
async function launchBrowser() {
  const attempts = [{ channel: 'msedge' }, { channel: 'chrome' }, {}];
  let last;
  for (const a of attempts) {
    try {
      const b = await chromium.launch({
        ...a,
        headless: !HEADED,
        args: ['--enable-unsafe-swiftshader', '--no-first-run', '--no-default-browser-check', '--disable-dev-shm-usage'],
      });
      return { browser: b, channel: a.channel || 'bundled-chromium' };
    } catch (e) { last = e; }
  }
  throw last;
}

async function probe() {
  const out = { at: now(), node: process.version, playwright: PW_VERSION, port: PORT };
  let launched = null;
  try {
    launched = await launchBrowser();
    out.browser = launched.channel;
    out.browserVersion = launched.browser.version();
    const page = await launched.browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto('about:blank');
    out.webgl2 = await page.evaluate(() => {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2');
      if (!gl) return { ok: false };
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return { ok: true, renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) };
    });
    out.webgpu = await page.evaluate(async () => {
      if (!navigator.gpu) return { present: false };
      try {
        const a = await navigator.gpu.requestAdapter();
        return { present: true, adapter: !!a };
      } catch (e) { return { present: true, adapter: false, error: String(e) }; }
    });
    out.devicePixelRatio = await page.evaluate(() => window.devicePixelRatio);
    await page.close();
    await launched.browser.close();
  } catch (e) {
    out.error = e.message.split('\n')[0];
    try { if (launched) await launched.browser.close(); } catch { /* */ }
  }
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, 'env.json');
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.error ? 2 : 0);
}

if (has('probe')) { await probe(); }

/* ---------------------------- 服务 ---------------------------- */
const SERVERS = [];
const LOG_DIR = path.join(OUT, 'logs');
fs.mkdirSync(LOG_DIR, { recursive: true });

async function portBusy(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1800) });
    return r.ok || r.status > 0;
  } catch { return false; }
}

async function startServer(name, port, offline) {
  if (await portBusy(port)) {
    throw new Error(`端口 ${port} 已被占用（疑似 serve.mjs 残留）。处置：netstat -ano | findstr :${port} → taskkill /PID <pid> /F`);
  }
  const args = [path.join(ROOT, 'serve.mjs')];
  if (offline) args.push('--offline');
  const env = { ...process.env, PORT: String(port), GE_NO_ENV: '1' };
  for (const k of Object.keys(env)) if (/^LLM_|^CLIMATE_/i.test(k)) delete env[k];
  if (offline) env.GE_OFFLINE = '1';
  const logFile = path.join(LOG_DIR, `serve-${name}.log`);
  const log = fs.createWriteStream(logFile, { flags: 'w' });
  const proc = spawn(process.execPath, args, { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stdout.on('data', (d) => log.write(d));
  proc.stderr.on('data', (d) => log.write(d));
  proc.on('exit', (c) => log.write(`\n[serve exited code=${c}]\n`));
  SERVERS.push(proc);
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1500) });
      if (r.ok) {
        const j = await r.json();
        if (j.service === 'earth-showroom') return { port, health: j, logFile };
      }
    } catch { /* 未就绪 */ }
    await sleep(300);
  }
  throw new Error(`serve.mjs（${name}, ${port}${offline ? ' --offline' : ''}）20s 未就绪，日志：${logFile}`);
}

function stopServers() { for (const p of SERVERS) { try { p.kill(); } catch { /* */ } } }
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopServers(); process.exit(2); });
process.on('exit', stopServers);

/* ---------------------------- 矩阵 ---------------------------- */
const VPS = {
  '1440x900': { width: 1440, height: 900, dpr: 1, touch: false },
  '1024x768': { width: 1024, height: 768, dpr: 1, touch: false },
  '768x1024': { width: 768, height: 1024, dpr: 2, touch: true },
  '390x844': { width: 390, height: 844, dpr: 2, touch: true },
  '1023x768': { width: 1023, height: 768, dpr: 1, touch: false },
  '901x768': { width: 901, height: 768, dpr: 1, touch: false },
  '900x800': { width: 900, height: 800, dpr: 1, touch: false },
  '560x800': { width: 560, height: 800, dpr: 2, touch: true },
  '479x800': { width: 479, height: 800, dpr: 2, touch: true },
  '320x568': { width: 320, height: 568, dpr: 2, touch: true },
  '844x390': { width: 844, height: 390, dpr: 2, touch: true, mobile: true },
};
const LANGS = ['zh', 'en', 'ar'];
const LOCALE = { zh: 'zh-CN', en: 'en-US', ar: 'ar-SA', fr: 'fr-FR', ru: 'ru-RU', es: 'es-ES' };

const SESSIONS = [];
function addSession(id, target, vpKey, theme, lang, extra = {}) {
  SESSIONS.push({ id, target, vp: VPS[vpKey], vpKey, theme, lang, ...extra });
}

if (MATRIX === 'all' || MATRIX === 'core') {
  for (const vpKey of ['1440x900', '1024x768', '768x1024', '390x844']) {
    for (const theme of ['dark', 'light']) {
      for (const lang of LANGS) {
        addSession(`A-${vpKey}-${theme}-${lang}`, 'main-offline', vpKey, theme, lang);
      }
    }
  }
}
if (MATRIX === 'all' || MATRIX === 'boundary' || MATRIX === 'rest') {
  for (const vpKey of ['1023x768', '901x768', '900x800', '560x800', '479x800', '320x568', '844x390']) {
    addSession(`B-${vpKey}-dark-zh`, 'main-offline', vpKey, 'dark', 'zh');
  }
  for (const vpKey of ['320x568', '900x800']) {
    addSession(`B-${vpKey}-light-zh`, 'main-offline', vpKey, 'light', 'zh');
  }
}
if (MATRIX === 'all' || MATRIX === 'modes' || MATRIX === 'rest') {
  for (const vpKey of ['1440x900', '390x844']) {
    addSession(`C-D1-${vpKey}`, 'main', vpKey, 'dark', 'zh', { mode: 'D1', note: '主版本在线' });
    addSession(`C-D2-${vpKey}`, 'main-url-offline', vpKey, 'dark', 'zh', { mode: 'D2', note: '?offline=1' });
    addSession(`C-D3-${vpKey}`, 'main-offline', vpKey, 'dark', 'zh', { mode: 'D3', note: '--offline' });
    addSession(`C-D4-${vpKey}`, 'preview-file', vpKey, 'dark', 'zh', { mode: 'D4', note: '预览 file://' });
    addSession(`C-D5-${vpKey}`, 'preview-http', vpKey, 'dark', 'zh', { mode: 'D5', note: '预览 HTTP' });
  }
}
if (MATRIX === 'all' || MATRIX === 'langs' || MATRIX === 'rest') {
  for (const lang of ['fr', 'ru', 'es']) {
    addSession(`D-1440x900-dark-${lang}`, 'main-offline', '1440x900', 'dark', lang);
  }
}
if (MATRIX === 'all' || MATRIX === 'renderer' || MATRIX === 'rest') {
  for (const r of ['webgl2', 'webgl']) {
    addSession(`E-1440x900-dark-zh-${r}`, 'main', '1440x900', 'dark', 'zh', { query: `?renderer=${r}`, note: r });
  }
  addSession('E-1440x900-dark-zh-webgpu', 'main', '1440x900', 'dark', 'zh', { query: '?renderer=webgpu', note: 'webgpu' });
}
/* 移动/平板档补一次上帝视角：验证舞台半屏时图层面板是否被裁切 */
for (const s of SESSIONS) if (s.id === 'A-390x844-dark-zh' || s.id === 'A-768x1024-dark-zh') s.ge = true;

function targetMatch(s) {
  if (TARGET === 'all') return true;
  if (TARGET === 'main') return s.target === 'main' || s.target === 'main-url-offline';
  if (TARGET === 'offline') return s.target === 'main-offline';
  if (TARGET === 'preview') return s.target === 'preview-file';
  if (TARGET === 'preview-http') return s.target === 'preview-http';
  return false;
}
const RUN = SESSIONS.filter((s) => targetMatch(s) && (!ONLY || new RegExp(ONLY).test(s.id)));
if (!RUN.length) fail('没有匹配的会话（检查 --target/--matrix/--only）');

function sessionUrl(s) {
  if (s.target === 'preview-file') return PREVIEW_URL;
  if (s.target === 'preview-http') return `${MAIN_BASE}/offline-preview/${encodeURIComponent(PREVIEW_NAME)}`;
  const base = s.target === 'main-offline' ? OFFLINE_BASE : MAIN_BASE;
  if (s.target === 'main-url-offline') return `${base}/?offline=1${s.query ? '&' + s.query.slice(1) : ''}`;
  return `${base}/${s.query || ''}`;
}

/* ---------------------------- 页面内量测 ---------------------------- */
/* 该函数被序列化进页面执行：不可引用外部变量 */
function auditLayout() {
  const out = { rule1: [], rule2: [], rule3: [], rule4: [], rule5: [], rule6: [], rule7: [], rule8: [], tidy: [] };
  const cap = 18;
  const push = (k, v) => { if (out[k].length < cap) out[k].push(v); };
  const VW = window.innerWidth;
  const VH = window.innerHeight;
  const clipRect = (el) => {
    const r = el.getBoundingClientRect();
    let left = Math.max(0, r.left); let top = Math.max(0, r.top);
    let right = Math.min(VW, r.right); let bottom = Math.min(VH, r.bottom);
    let a = el.parentElement;
    while (a && a !== document.documentElement) {
      const acs = getComputedStyle(a);
      if (/(hidden|auto|scroll|clip)/.test(acs.overflow + acs.overflowX + acs.overflowY)) {
        const ar = a.getBoundingClientRect();
        left = Math.max(left, ar.left); top = Math.max(top, ar.top);
        right = Math.min(right, ar.right); bottom = Math.min(bottom, ar.bottom);
      }
      a = a.parentElement;
    }
    return { left, top, right, bottom, w: Math.max(0, right - left), h: Math.max(0, bottom - top) };
  };
  const visible = (el) => {
    if (!el || !(el instanceof Element)) return false;
    if (el.closest('[hidden]')) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) return false;
    const c = clipRect(el);
    return c.w >= 2 && c.h >= 2;
  };
  const pathOf = (el) => {
    if (!el || el === document.body) return 'body';
    const id = el.id ? '#' + el.id : '';
    const cls = el.classList && el.classList.length ? '.' + Array.from(el.classList).slice(0, 2).join('.') : '';
    return el.tagName.toLowerCase() + id + cls;
  };
  const textOf = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };

  /* 当前“表面”范围：设置打开 → #settings；MA 打开 → #maPanel；否则活动视图 + 舞台 HUD */
  const scopeRoots = [];
  if (visible(document.getElementById('settings'))) scopeRoots.push(document.getElementById('settings'));
  else if (visible(document.getElementById('maPanel'))) scopeRoots.push(document.getElementById('maPanel'));
  else {
    const active = document.querySelector('.view[data-active]');
    if (active) scopeRoots.push(active);
    if (visible(document.querySelector('.stage-hud'))) scopeRoots.push(document.querySelector('.stage-hud'));
    if (visible(document.getElementById('orbitLabels'))) scopeRoots.push(document.getElementById('orbitLabels'));
    if (visible(document.getElementById('planetCard'))) scopeRoots.push(document.getElementById('planetCard'));
    if (visible(document.getElementById('godsEye'))) {
      if (visible(document.getElementById('gePanel'))) scopeRoots.push(document.getElementById('gePanel'));
      const geHud = document.querySelector('#godsEye .ge-hud');
      if (geHud && visible(geHud)) scopeRoots.push(geHud);
    }
    if (visible(document.getElementById('amap3dStage'))) {
      if (visible(document.getElementById('amap3dPanel'))) scopeRoots.push(document.getElementById('amap3dPanel'));
      if (visible(document.getElementById('amap3dOvCard'))) scopeRoots.push(document.getElementById('amap3dOvCard'));
    }
  }
  const inScope = (el) => scopeRoots.some((root) => root && (root === el || root.contains(el)));
  const scopeOf = (el) => scopeRoots.find((root) => root && root.contains(el));
  const scopeClip = (el, c) => {
    const root = scopeOf(el);
    if (!root) return c;
    const rr = root.getBoundingClientRect();
    const left = Math.max(c.left, rr.left); const top = Math.max(c.top, rr.top);
    const right = Math.min(c.right, rr.right); const bottom = Math.min(c.bottom, rr.bottom);
    return { left, top, right, bottom, w: Math.max(0, right - left), h: Math.max(0, bottom - top) };
  };

  const ctx2d = document.createElement('canvas').getContext('2d');
  const metrics = (el) => {
    const cs = getComputedStyle(el);
    const fs = parseFloat(cs.fontSize) || 14;
    const lh = cs.lineHeight === 'normal' ? fs * 1.2 : parseFloat(cs.lineHeight) || fs * 1.2;
    ctx2d.font = `${cs.fontStyle} ${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
    const m = ctx2d.measureText('Hg');
    const asc = m.actualBoundingBoxAscent || fs * 0.8;
    const desc = m.actualBoundingBoxDescent || fs * 0.2;
    return { fs, lh, asc, desc, cs };
  };
  const baselineAt = (node) => {
    const parent = node.parentElement;
    if (!parent) return null;
    const s = document.createElement('span');
    s.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline;pointer-events:none;';
    node.parentNode.insertBefore(s, node.nextSibling);
    const b = s.getBoundingClientRect().bottom;
    s.remove();
    return b;
  };

  /* 文本盒（单行优先） */
  const boxes = [];
  const texts = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode()) && texts.length < 900) {
    const t = node.nodeValue.replace(/\s+/g, ' ').trim();
    if (!t) continue;
    const el = node.parentElement;
    if (!el || !visible(el) || !inScope(el)) continue;
    if (['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
    const r = node.parentNode.ownerDocument.createRange();
    r.selectNodeContents(node);
    const rr = r.getBoundingClientRect();
    if (!rr.width || !rr.height) continue;
    const mt = metrics(el);
    if (rr.height > mt.lh * 1.6) continue; /* 多行段不参与行内基线判定 */
    const b = baselineAt(node);
    if (b == null) continue;
    const box = {
      el, text: t.slice(0, 36), rect: { x: rr.x, y: rr.y, w: rr.width, h: rr.height },
      baseline: b, fs: mt.fs, borderTop: parseFloat(mt.cs.borderTopWidth) || 0,
      padTop: parseFloat(mt.cs.paddingTop) || 0, display: mt.cs.display,
      parent: el.parentElement, path: pathOf(el),
    };
    boxes.push(box);
    texts.push(box);
  }

  /* R1：同一行不同字号 → 基线必须一致 */
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i]; const b = boxes[j];
      if (a.el === b.el) continue;
      const ya = a.rect.y + a.rect.h / 2; const yb = b.rect.y + b.rect.h / 2;
      if (Math.abs(ya - yb) > Math.max(4, Math.min(a.rect.h, b.rect.h) * 0.45)) continue;
      const ha = a.rect.x + a.rect.w / 2; const hb = b.rect.x + b.rect.w / 2;
      if (Math.abs(ha - hb) > Math.max(VW * 0.4, 160)) continue;
      if (Math.abs(a.fs - b.fs) < 1.5) continue;
      const ca = clipRect(a.el); const cb = clipRect(b.el);
      if (ca.w < a.rect.w * 0.6 || cb.w < b.rect.w * 0.6) continue;
      const d = Math.abs(a.baseline - b.baseline);
      if (d > 2) {
        push('rule1', { a: a.path, b: b.path, textA: a.text, textB: b.text, fsA: +a.fs.toFixed(1), fsB: +b.fs.toFixed(1), delta: +d.toFixed(1), align: getComputedStyle(a.parent).alignItems });
      }
    }
  }

  /* R2：canvas/img 在容器内的填充与留白 */
  for (const el of Array.from(document.querySelectorAll('img, video, canvas')).slice(0, 20)) {
    if (!visible(el)) continue;
    if (el.tagName === 'IMG' && (el.closest('.ge-globe, .ge-globe-wrap') || (el.width && el.width < 40) || (el.height && el.height < 40))) continue;
    if (el.closest('.cesium-widget, .cesium-credit, .cesium-viewer-bottom, .cesium-credit-expand-link')) continue;
    const r = el.getBoundingClientRect();
    const par = el.parentElement;
    const pr = par ? par.getBoundingClientRect() : r;
    const fit = getComputedStyle(el).objectFit;
    const intrinsic = el.tagName === 'IMG' ? { w: el.naturalWidth, h: el.naturalHeight } : { w: el.width, h: el.height };
    const ir = intrinsic.w && intrinsic.h ? intrinsic.w / intrinsic.h : null;
    const rr = r.width / r.height;
    const ratioDiff = ir ? Math.abs(rr - ir) / ir : 0;
    const insets = { top: +(r.top - pr.top).toFixed(1), right: +(pr.right - r.right).toFixed(1), bottom: +(pr.bottom - r.bottom).toFixed(1), left: +(r.left - pr.left).toFixed(1) };
    const spread = Math.max(insets.top, insets.right, insets.bottom, insets.left) - Math.min(insets.top, insets.right, insets.bottom, insets.left);
    if ((fit !== 'cover' && ratioDiff > 0.02) || spread > 2) {
      push('rule2', { path: pathOf(el), fit, ratioDiff: +ratioDiff.toFixed(3), insets, spread: +spread.toFixed(1) });
    }
  }

  /* R3：图标 + 文字 对齐 */
  for (const el of Array.from(document.querySelectorAll('button, a, .brandMark, .nav-entry, .toast, .cBiz-cell, .set-row, .pc-row')).slice(0, 120)) {
    if (!visible(el) || !inScope(el)) continue;
    if (el.querySelectorAll('svg').length !== 1) continue;
    const svg = el.querySelector('svg');
    if (!visible(svg)) continue;
    const sr = svg.getBoundingClientRect();
    const textNodes = [];
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n2; while ((n2 = tw.nextNode()) && textNodes.length < 6) { if (n2.nodeValue.trim()) textNodes.push(n2); }
    if (!textNodes.length) continue;
    const tr = (() => { const rg = document.createRange(); rg.setStart(textNodes[0], 0); rg.setEnd(textNodes[textNodes.length - 1], textNodes[textNodes.length - 1].nodeValue.length); return rg.getBoundingClientRect(); })();
    if (!tr.width || !tr.height) continue;
    const cs = getComputedStyle(el);
    const mode = cs.alignItems || 'baseline';
    const iconCenter = sr.top + sr.height / 2;
    const textCenter = tr.top + tr.height / 2;
    const base = baselineAt(textNodes[0]);
    const dCenter = Math.abs(iconCenter - textCenter);
    const dBase = base == null ? 0 : Math.abs(sr.bottom - base);
    const bad = (mode === 'center' && dCenter > 1.5) || (mode !== 'center' && dBase > 2.5);
    if (bad) push('rule3', { path: pathOf(el), mode, dCenter: +dCenter.toFixed(1), dBase: +dBase.toFixed(1), text: textOf(el).slice(0, 24) });
  }

  /* R4：间距异常 */
  const parents = new Set();
  for (const el of Array.from(document.querySelectorAll('*')).slice(0, 1200)) if (visible(el) && inScope(el)) parents.add(el);
  for (const p of parents) {
    const cs = getComputedStyle(p);
    if (!['flex', 'grid', 'block'].includes(cs.display)) continue;
    const kids = Array.from(p.children).filter(visible);
    if (kids.length < 2) continue;
    const gap = parseFloat(cs.gap || cs.rowGap || '0') || 0;
    const dir = cs.display === 'flex' ? (cs.flexDirection || 'row') : 'row';
    const vertical = dir.startsWith('column') || (cs.display === 'grid' && (cs.gridAutoFlow || '').includes('row'));
    const margins = kids.map((k) => {
      const ks = getComputedStyle(k);
      return vertical ? [parseFloat(ks.marginTop) || 0, parseFloat(ks.marginBottom) || 0] : [parseFloat(ks.marginLeft) || 0, parseFloat(ks.marginRight) || 0];
    });
    if (gap > 0) {
      for (let i = 0; i < kids.length; i += 1) {
        const [m1, m2] = margins[i];
        /* 只把“像普通固定间距”的 margin 视作重复；>32px 通常是 margin:auto 的解析值 */
        const fixed = (v) => v > 2 && v < 32;
        if (fixed(m1) || fixed(m2)) {
          push('rule4', { kind: 'duplicate-margin', path: pathOf(p), child: pathOf(kids[i]), gap: +gap.toFixed(1), margin: [m1, m2], text: textOf(p).slice(0, 30) });
          break;
        }
      }
    }
    if (kids.length >= 3 && cs.display === 'flex' && cs.flexWrap === 'nowrap') {
      const rects = kids.map((k) => k.getBoundingClientRect());
      const rtl = getComputedStyle(p).direction === 'rtl';
      const dists = [];
      for (let i = 1; i < rects.length; i += 1) {
        const raw = vertical ? rects[i].top - rects[i - 1].bottom : rects[i].left - rects[i - 1].right;
        dists.push(vertical || !rtl ? raw : -raw);
      }
      const spread = Math.max(...dists) - Math.min(...dists);
      const autoMargins = kids.some((k) => {
        const ks = getComputedStyle(k);
        return ['marginTop', 'marginRight', 'marginBottom', 'marginLeft'].some((m) => (parseFloat(ks[m]) || 0) > 32);
      });
      if (spread > 4.5 && !autoMargins) push('rule4', { kind: 'uneven-gap', path: pathOf(p), spread: +spread.toFixed(1), gaps: dists.map((d) => +d.toFixed(1)).slice(0, 6) });
    }
    for (const k of kids) {
      const ks = getComputedStyle(k);
      if (k.classList.contains('sr-only')) continue;
      const neg = ['marginTop', 'marginRight', 'marginBottom', 'marginLeft'].filter((m) => (parseFloat(ks[m]) || 0) < -0.5);
      if (neg.length && !['panel', 'view', 'ma-archives'].some((c) => p.classList.contains(c))) {
        push('rule4', { kind: 'negative-margin', path: pathOf(k), props: neg.map((m) => `${m}=${ks[m]}`) });
      }
    }
  }
  for (const el of parents) {
    if (!visible(el) || !inScope(el)) continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const tag = el.tagName.toLowerCase();
    const deco = /(ring|skel|dot|knob|icon|mark|line|bar|badge|spark|orb|glow|ambient)/i;
    if (['div', 'section', 'aside', 'li', 'ul', 'ol', 'header', 'footer'].includes(tag) && !deco.test(el.className) &&
        r.height > 12 && !textOf(el) && !el.querySelector('img,video,canvas,svg,input,select,button') &&
        cs.backgroundColor === 'rgba(0, 0, 0, 0)' && cs.borderTopWidth === '0px' && cs.boxShadow === 'none') {
      push('rule4', { kind: 'empty-box', path: pathOf(el), rect: rectOf(el) });
    }
    if ((cs.overflow === 'hidden' || cs.overflow === 'clip') && Array.from(el.children).some((k) => {
      if (!visible(k)) return false;
      const kr = k.getBoundingClientRect();
      return kr.right > r.right + 2 || kr.left < r.left - 2 || kr.bottom > r.bottom + 2 || kr.top < r.top - 2;
    })) {
      push('rule4', { kind: 'clipped-child', path: pathOf(el), rect: rectOf(el) });
    }
  }

  /* R5：遮挡（对可点/可读锚点取 5 点命中） */
  const anchored = Array.from(document.querySelectorAll('button, a, select, input, [role="button"], h1, h2, h3, .set-row, .city-item, .bizCard')).filter((el) => visible(el) && inScope(el));
  for (const el of anchored.slice(0, 60)) {
    const c = scopeClip(el, clipRect(el));
    if (c.w < 6 || c.h < 6) continue;
    const y = c.top + c.h / 2;
    const pts = [[c.left + c.w * 0.28, y], [c.left + c.w * 0.5, y], [c.left + c.w * 0.72, y]];
    for (const [x, yy] of pts) {
      if (x < 0 || yy < 0 || x > VW - 1 || yy > VH - 1) continue;
      const hit = document.elementFromPoint(x, yy);
      if (!hit) continue;
      if (hit === el || el.contains(hit)) continue;
      if (el.parentElement && el.parentElement.contains(hit)) continue;
      if (hit.closest('#settings') && el.closest('#settings')) continue;
      if (hit.closest('#maPanel') && el.closest('#maPanel')) continue;
      if (hit === document.documentElement || hit === document.body) continue;
      if (hit.closest('.ambient, #toasts, #labels')) continue;
      push('rule5', { path: pathOf(el), hit: pathOf(hit), point: [Math.round(x), Math.round(y)], text: textOf(el).slice(0, 24) });
      break;
    }
  }

  /* R6：居中容器 + 内文左对齐（反向：内文被居中） */
  for (const el of Array.from(document.querySelectorAll('p, li, blockquote, dd')).slice(0, 300)) {
    if (!visible(el) || !inScope(el)) continue;
    const cs = getComputedStyle(el);
    const txt = textOf(el);
    if (txt.length < 40) continue;
    if (cs.textAlign !== 'center') continue;
    if (el.closest('.fatal-card, .offline-banner, .loading, .hero, .exhibition')) continue;
    const r = el.getBoundingClientRect();
    if (r.height < parseFloat(cs.lineHeight) * 1.8) continue;
    push('rule6', { kind: 'centered-body-text', path: pathOf(el), text: txt.slice(0, 40), align: cs.textAlign });
  }
  for (const el of Array.from(document.querySelectorAll('.card, .bizBoard, .nav-entry, .sdg-strip, .amap3d-ovcard, .settings')).slice(0, 40)) {
    if (!visible(el) || !inScope(el)) continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const pr = el.parentElement ? el.parentElement.getBoundingClientRect() : r;
    const centered = (Math.abs((r.left + r.right) / 2 - (pr.left + pr.right) / 2) < 2 && r.width < pr.width - 4) || (cs.marginLeft === 'auto' && cs.marginRight === 'auto');
    if (centered) {
      const inner = Array.from(el.querySelectorAll('p, li')).filter(visible);
      if (inner.some((p) => getComputedStyle(p).textAlign === 'center')) push('rule6', { kind: 'centered-container-inner-center', path: pathOf(el) });
    }
  }

  /* R7：背景框内边距 */
  const PAD_EXEMPT = ['btn', 'chip', 'hud-btn', 'ma-mini', 'ma-go', 'switch', 'toast', 'blabel', 'story-btn', 'ma-btn', 'seg', 'nav-entry', 'badge', 'sdg-badge', 'ma-x', 'pc-x', 'search-clear', 'lang-select'];
  for (const el of Array.from(document.querySelectorAll('article, section, aside, .card, .bizCard, .settings, .ge-panel, .ma-panel, .sdg-strip, .amap3d-ovcard, .toast, .cBiz-cell, .pc-rows, .set-note')).slice(0, 80)) {
    if (!visible(el) || !inScope(el)) continue;
    const cs = getComputedStyle(el);
    const bg = cs.backgroundColor;
    const alpha = bg.startsWith('rgba') ? parseFloat(bg.split(',')[3]) : (bg === 'transparent' ? 0 : 1);
    const border = parseFloat(cs.borderTopWidth) || 0;
    if (alpha < 0.04 && border < 0.5) continue;
    if (PAD_EXEMPT.some((c) => el.classList.contains(c))) continue;
    /* 设置层是全幅浮层，2px 侧内边距用于让行宽与面板对齐，不作为卡片内边距缺陷 */
    if (el.classList.contains('settings')) continue;
    const p = [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map((v) => parseFloat(v) || 0);
    const max = Math.max(...p); const min = Math.min(...p);
    if (max - min > 4.5 || min < 6) {
      push('rule7', { path: pathOf(el), padding: p.map((v) => +v.toFixed(1)), spread: +(max - min).toFixed(1), radius: cs.borderRadius, text: textOf(el).slice(0, 20) });
    }
  }

  /* R8：可见控件可达性 */
  for (const el of Array.from(document.querySelectorAll('button, a, select, input, [role="button"]')).slice(0, 120)) {
    if (!visible(el) || !inScope(el)) continue;
    if (el.disabled) continue;
    const c = scopeClip(el, clipRect(el));
    if (c.w < 4 || c.h < 4) continue;
    const r = { left: c.left, top: c.top, width: c.w, height: c.h };
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const pe = getComputedStyle(el).pointerEvents;
    const hitInside = hit && (hit === el || el.contains(hit) || (el.parentElement && el.parentElement.contains(hit)));
    if (!hitInside) push('rule8', { path: pathOf(el), kind: 'obstructed', hit: hit ? pathOf(hit) : 'null', text: textOf(el).slice(0, 20) });
    else if (pe === 'none') push('rule8', { path: pathOf(el), kind: 'pointer-events-none' });
  }

  /* 整洁度：截断 / 文本重叠 / 横向溢出 */
  for (const el of Array.from(document.querySelectorAll('*')).slice(0, 1200)) {
    if (!visible(el) || !inScope(el)) continue;
    const cs = getComputedStyle(el);
    if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 2) {
      push('tidy', { kind: 'truncated', path: pathOf(el), scrollW: el.scrollWidth, clientW: el.clientWidth, text: textOf(el).slice(0, 24) });
    }
  }
  const root = document.documentElement;
  if (root.scrollWidth > VW + 1) push('tidy', { kind: 'horizontal-overflow', scrollW: root.scrollWidth, vw: VW });
  const rows = boxes.slice(0, 200);
  for (let i = 0; i < rows.length; i += 1) {
    for (let j = i + 1; j < Math.min(rows.length, i + 12); j += 1) {
      const a = rows[i].rect; const b = rows[j].rect;
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox > 4 && oy > 4 && ox * oy > Math.min(a.w * a.h, b.w * b.h) * 0.35) {
        push('tidy', { kind: 'text-overlap', a: rows[i].path, b: rows[j].path, textA: rows[i].text, textB: rows[j].text });
      }
    }
  }

  return {
    viewport: { w: VW, h: VH },
    surface: scopeRoots.map((r) => pathOf(r)),
    counts: Object.fromEntries(Object.keys(out).map((k) => [k, out[k].length])),
    ...out,
  };
}

/* ---------------------------- 截图与统计 ---------------------------- */
async function imageStats(page, buffer) {
  const b64 = buffer.toString('base64');
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + data;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0; let sum = 0; let sum2 = 0; const colors = new Set();
    for (let i = 0; i < d.length; i += 4 * 17) {
      const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      sum += l; sum2 += l * l; n += 1;
      colors.add(((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4));
    }
    const mean = sum / n; const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
    return { width: c.width, height: c.height, mean: +mean.toFixed(1), std: +std.toFixed(1), colors: colors.size };
  }, b64);
}

/* ---------------------------- 会话驱动 ---------------------------- */
const REC = [];
const FIND = new Map();

function noteFind(session, capture, data) {
  for (const rule of ['rule1', 'rule2', 'rule3', 'rule4', 'rule5', 'rule6', 'rule7', 'rule8', 'tidy']) {
    for (const item of data[rule] || []) {
      const key = rule + '|' + (item.kind || '') + '|' + (item.path || item.a || '') + '|' + (item.text || item.textA || item.hit || '').slice(0, 18);
      if (!FIND.has(key)) FIND.set(key, { rule, key, item, sessions: [], captures: [], count: 0 });
      const f = FIND.get(key);
      f.count += 1;
      if (!f.sessions.includes(session.id)) f.sessions.push(session.id);
      if (!f.captures.includes(capture)) f.captures.push(capture);
    }
  }
}

async function capture(ctx, page, session, slug, note) {
  const file = path.join(OUT, 'runs', esc(session.id), esc(slug) + '.png');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const buf = await page.screenshot({ path: file, animations: 'allow' });
  const stats = await imageStats(page, buf);
  const data = await page.evaluate(auditLayout);
  const blank = stats.std < 2.2 && stats.colors < 6;
  const rec = { slug, note, file: path.relative(OUT, file), stats, blank, counts: data.counts, surface: data.surface };
  REC.push({ session: session.id, ...rec });
  noteFind(session, slug, data);
  const mfile = path.join(OUT, 'metrics', esc(session.id), esc(slug) + '.json');
  fs.mkdirSync(path.dirname(mfile), { recursive: true });
  fs.writeFileSync(mfile, JSON.stringify({ session: session.id, slug, note, stats, data }, null, 2) + '\n', 'utf8');
  return { rec, data, stats, blank };
}

function seedFor(session) {
  const theme = session.theme === 'light' ? 'on' : 'off';
  const store = {
    'earth.res': '1',
    'earth.fps': '0',
    'earth.atmo': 'on',
    'earth.term': 'on',
    'earth.sun': 'on',
    'earth.dwarf': 'off',
    'earth.godseye': 'off',
    'earth.anims': 'on',
    'earth.glass': 'on',
    'earth.light': theme,
    'earth.lang': session.lang,
    'earth.amap_master': 'off', 'earth.amap_skill_lbs': 'off', 'earth.amap_skill_jsapi': 'off',
    'earth.amap_skill_android': 'off', 'earth.amap_skill_ios': 'off', 'earth.amap_cli_gui': 'off',
    'earth.amap_jsapi_3d': 'off', 'earth.amap_glcustom': 'off',
  };
  return store;
}

async function drive(browser, s) {
  const t0 = Date.now();
  const ctx = await browser.newContext({
    viewport: { width: s.vp.width, height: s.vp.height },
    deviceScaleFactor: s.vp.dpr || 1,
    hasTouch: !!s.vp.touch,
    isMobile: !!s.vp.mobile,
    locale: LOCALE[s.lang] || 'zh-CN',
    colorScheme: s.theme === 'light' ? 'light' : 'dark',
  });
  const page = await ctx.newPage();
  const consoleMsgs = [];
  const netFails = [];
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e.message).slice(0, 200)));
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) consoleMsgs.push({ type: m.type(), text: m.text().slice(0, 220) });
  });
  page.on('requestfailed', (r) => {
    const u = r.url();
    if (!u.startsWith('data:')) netFails.push({ url: u.slice(0, 180), err: (r.failure() && r.failure().errorText) || '' });
  });
  await ctx.addInitScript((store) => {
    try {
      for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v);
      localStorage.removeItem('earth.ma_profiles');
    } catch { /* file:// 下可能受限 */ }
  }, seedFor(s));

  const acts = [];
  const act = async (name, fn, expect) => {
    try {
      await fn();
      const ok = expect ? await expect() : true;
      acts.push({ name, ok: !!ok, detail: ok ? '' : 'expectation-failed' });
    } catch (e) {
      acts.push({ name, ok: false, detail: String(e.message || e).split('\n')[0].slice(0, 160) });
    }
  };

  const url = sessionUrl(s);
  let boot = { ready: false, state: 'unknown' };
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => document.documentElement.getAttribute('data-boot') === 'ready', null, { timeout: 45000 }).catch(() => { });
    boot = await page.evaluate(() => ({ ready: document.documentElement.getAttribute('data-boot') === 'ready', state: document.documentElement.getAttribute('data-boot'), renderer: window.__earthBoot && window.__earthBoot.renderer, theme: document.documentElement.dataset.theme, lang: document.documentElement.lang, dir: document.documentElement.dir }));
  } catch (e) {
    acts.push({ name: 'goto', ok: false, detail: String(e.message).split('\n')[0].slice(0, 160) });
  }

  if (!boot.ready) {
    await capture(ctx, page, s, '00-boot', `boot=${boot.state}`).catch(() => { });
  } else {
    await page.waitForTimeout(350);
    const home = await capture(ctx, page, s, '01-home', '首页概览');
    if (home.blank) acts.push({ name: 'home-nonblank', ok: false, detail: `blank std=${home.stats.std} colors=${home.stats.colors}` });

    /* 设置 */
    await act('settings-open', async () => page.locator('#btnSettings').click(), async () => page.locator('#settings').isVisible());
    await page.waitForTimeout(300);
    await capture(ctx, page, s, '02-settings', '设置面板');
    await page.evaluate(() => { const el = document.getElementById('settings'); if (el) el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(250);
    await capture(ctx, page, s, '03-settings-amap', '设置面板（高德段）');
    await act('toggle-anims', async () => page.locator('#tglAnims').click(), async () => (await page.evaluate(() => document.documentElement.dataset.anims)) === 'off');
    await act('toggle-anims-back', async () => page.locator('#tglAnims').click(), async () => (await page.evaluate(() => document.documentElement.dataset.anims)) === 'on');
    if (s.theme === 'light') await act('toggle-light', async () => page.locator('#tglLight').click(), async () => (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
    await act('settings-close', async () => { await page.locator('#btnSettings').click(); await page.waitForTimeout(450); }, async () => !(await page.locator('#settings').isVisible()));

    /* 列表 */
    await act('open-list', async () => page.locator('#entryFeatured').click(), async () => page.locator('#view-list[data-active]').count().then((n) => n > 0));
    await page.waitForTimeout(300);
    await capture(ctx, page, s, '04-list-featured', '精选八城');
    await act('scope-china', async () => page.locator('#scopeChina').click(), async () => page.locator('#listTitle').textContent().then((t) => !!t && t.length > 0));
    await page.waitForTimeout(300);
    await capture(ctx, page, s, '05-list-china', '中国全境');
    await act('search', async () => page.locator('#citySearch').fill('北'), async () => (await page.locator('#cityList .city-item').count()) >= 1);
    await page.waitForTimeout(200);
    await act('search-clear', async () => page.locator('#searchClear').click(), async () => (await page.locator('#citySearch').inputValue()) === '');
    await act('detail-open', async () => page.locator('#cityList .city-item').first().click(), async () => page.locator('#view-detail[data-active]').count().then((n) => n > 0));
    await page.waitForTimeout(350);
    const detail = await capture(ctx, page, s, '06-detail', '城市展签');
    await act('detail-name', async () => { }, async () => (await page.locator('#cName').textContent() || '').trim().length > 0);
    await act('detail-back', async () => page.locator('#navBack').click(), async () => page.locator('#view-list[data-active]').count().then((n) => n > 0));
    await act('reset-home', async () => page.locator('#btnReset').click(), async () => page.locator('#view-home[data-active]').count().then((n) => n > 0));
    await page.waitForTimeout(250);

    /* 商业决策台 + 智能体 */
    await page.evaluate(() => { const v = document.querySelector('#view-home'); if (v) v.scrollTop = 0; });
    const preset = page.locator('#bizPresetBtns [data-site]').first();
    await act('preset-run', async () => preset.click(), async () => page.locator('#maPanel').isVisible());
    await page.waitForTimeout(120);
    await capture(ctx, page, s, '07-ma-loading', '智能体（加载态）').catch(() => { });
    await page.waitForFunction(() => {
      const blocks = Array.from(document.querySelectorAll('#maReport .ma-sec-block'));
      const states = blocks.map((b) => b.dataset.state);
      return blocks.length > 0 && !states.includes('loading') && !states.includes('idle') && states.some((x) => x === 'ready');
    }, null, { timeout: 30000 }).catch(() => { });
    await page.waitForTimeout(400);
    const ma = await capture(ctx, page, s, '08-ma-report', '智能体报告');
    if (ma.blank) acts.push({ name: 'ma-nonblank', ok: false, detail: 'blank' });
    await act('ma-close', async () => page.locator('#maClose').click(), async () => !(await page.locator('#maPanel').isVisible()));

    /* 日地视角 */
    await act('view-orbit', async () => { await page.locator('#viewOrbit').click(); await page.waitForTimeout(2300); }, async () => (await page.evaluate(() => document.documentElement.dataset.view)) === 'orbit');
    await page.waitForTimeout(1600);
    await capture(ctx, page, s, '09-orbit', '日地视角');
    await act('orbit-earth', async () => { await page.locator('#olEarth').click(); await page.waitForTimeout(500); }, async () => page.locator('#planetCard').isVisible());
    await page.waitForTimeout(2600);
    await capture(ctx, page, s, '10-planet-card', '行星信息卡');
    await page.waitForTimeout(1500);
    await act('orbit-back', async () => { await page.locator('#pcBack').click(); await page.waitForTimeout(3000); }, async () => !(await page.locator('#planetCard').isVisible()));
    await page.waitForTimeout(2400);
    await act('view-earth', async () => { await page.locator('#viewEarth').click(); await page.waitForTimeout(2600); }, async () => (await page.evaluate(() => document.documentElement.dataset.view)) === 'earth');
    await page.evaluate(() => { const v = document.querySelector('.view[data-active]'); if (v) v.scrollTop = 0; });

    /* 上帝视角（主版本桌面档） */
    if (s.target !== 'preview-file' && s.target !== 'preview-http' && (s.ge || s.vp.width >= 1024)) {
      await act('ge-enable', async () => {
        await page.locator('#btnSettings').click();
        await page.locator('#tglGodsEye').click();
      }, async () => (await page.evaluate(() => document.documentElement.dataset.ge)) === 'on');
      await page.waitForTimeout(2500);
      if (await page.locator('#settings').isVisible()) await page.locator('#btnSettings').click().catch(() => { });
      await page.waitForTimeout(800);
      const ge = await capture(ctx, page, s, '11-ge', '上帝视角');
      if (ge.blank) acts.push({ name: 'ge-nonblank', ok: false, detail: 'blank' });
      await act('ge-panel', async () => page.locator('#gePanelBtn').click(), async () => page.locator('#gePanel').isVisible());
      await page.waitForTimeout(300);
      await capture(ctx, page, s, '12-ge-panel', '上帝视角图层面板');
      await act('ge-exit', async () => {
        /* 抽屉是模态：先关抽屉再退出，避免把“面板覆盖退出按钮”误判为点击失败 */
        if (await page.locator('#gePanel').isVisible()) await page.locator('#gePanelClose').click();
        await page.locator('#geExit').click();
      }, async () => (await page.evaluate(() => document.documentElement.dataset.ge)) !== 'on');
    }

    /* 高德 3D（可用则进，不可用则验诚实降级） */
    await act('amap-probe', async () => {
      await page.locator('#btnSettings').click();
      await page.evaluate(() => { const el = document.getElementById('settings'); if (el) el.scrollTop = el.scrollHeight; });
    }, async () => page.locator('#settings').isVisible());
    const amapState = await page.evaluate(() => ({
      disabled: !!document.getElementById('tglAmap3d')?.disabled,
      status: (document.getElementById('amapStatus')?.textContent || '').trim(),
      locked: !!document.getElementById('amapLockedNote') && !document.getElementById('amapLockedNote').hidden,
    }));
    if (!amapState.disabled) {
      await act('amap-enable', async () => page.locator('#tglAmap3d').click(), async () => page.locator('#amap3dStage').isVisible());
      await page.waitForTimeout(2500);
      await capture(ctx, page, s, '13-amap3d', '高德 3D 视图').catch(() => { });
      await page.locator('#amap3dExit').click().catch(() => { });
    } else {
      acts.push({ name: 'amap-disabled', ok: true, detail: amapState.status || 'disabled' });
    }
    await page.locator('#btnSettings').click().catch(() => { });

    /* 视图回首页，收尾 */
    await page.locator('#btnReset').click().catch(() => { });
  }

  const result = {
    id: s.id, target: s.target, mode: s.mode || '', vp: s.vpKey, theme: s.theme, lang: s.lang,
    url, boot, acts, pageErrors, console: consoleMsgs.slice(-30), netFails: netFails.slice(0, 10),
    elapsedMs: Date.now() - t0,
  };
  fs.mkdirSync(path.join(OUT, 'sessions'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'sessions', esc(s.id) + '.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
  fs.appendFileSync(path.join(OUT, 'runs.jsonl'), JSON.stringify({ id: s.id, boot: boot.ready, acts: acts.filter((a) => !a.ok), errors: pageErrors.length }) + '\n');
  await ctx.close().catch(() => { });
  return result;
}

/* ---------------------------- 主流程 ---------------------------- */
let browser = null;
let channel = '';
try {
  const launched = await launchBrowser();
  browser = launched.browser;
  channel = launched.channel;
} catch (e) {
  console.error('[gui-audit] 无法启动浏览器：' + e.message);
  process.exit(2);
}

const health = {};
try {
  if (RUN.some((s) => ['main', 'main-url-offline', 'preview-http'].includes(s.target))) {
    const srv = await startServer('main', PORT, false);
    health.main = srv.health;
  }
  if (RUN.some((s) => s.target === 'main-offline')) {
    const srv = await startServer('offline', OFFLINE_PORT, true);
    health.offline = srv.health;
  }
} catch (e) {
  console.error('[gui-audit] 服务启动失败：' + e.message);
  try { await browser.close(); } catch { /* */ }
  stopServers();
  process.exit(2);
}

const meta = {
  startedAt: now(), node: process.version, playwright: PW_VERSION, browser: channel,
  browserVersion: browser.version(), port: PORT, offlinePort: OFFLINE_PORT,
  headless: !HEADED, health,
};
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'matrix.json'), JSON.stringify({ meta, sessions: RUN.map((s) => ({ id: s.id, target: s.target, vp: s.vpKey, theme: s.theme, lang: s.lang, mode: s.mode || '', query: s.query || '' })) }, null, 2) + '\n', 'utf8');

console.log(`[gui-audit] ${RUN.length} 个会话，浏览器 ${channel} ${browser.version()}，输出 ${OUT}`);
const results = [];
for (let i = 0; i < RUN.length; i += 1) {
  const s = RUN[i];
  const pre = `[${i + 1}/${RUN.length}] ${s.id}`;
  const t0 = Date.now();
  try {
    const r = await drive(browser, s);
    results.push(r);
    const failed = r.acts.filter((a) => !a.ok);
    console.log(`${pre} ${r.boot.ready ? 'ready' : 'BOOT-FAIL'} ${Date.now() - t0}ms acts=${r.acts.length} fail=${failed.length} err=${r.pageErrors.length}`);
    if (failed.length) console.log(`   fail: ${failed.slice(0, 4).map((a) => a.name + ':' + a.detail).join(' | ')}`);
  } catch (e) {
    results.push({ id: s.id, fatal: String(e.message || e).split('\n')[0] });
    console.log(`${pre} FATAL ${e.message.split('\n')[0]}`);
  }
}

await browser.close().catch(() => { });
stopServers();

/* 汇总 */
const findings = Array.from(FIND.values())
  .map((f) => ({ rule: f.rule, key: f.key, count: f.count, sessions: f.sessions.slice(0, 12), captures: f.captures.slice(0, 8), item: f.item }))
  .sort((a, b) => b.count - a.count);
const blanks = REC.filter((r) => r.blank);
const summary = {
  meta: { ...meta, finishedAt: now() },
  sessions: results,
  totals: {
    sessions: results.length,
    bootReady: results.filter((r) => r.boot && r.boot.ready).length,
    bootFail: results.filter((r) => !(r.boot && r.boot.ready)).length,
    fatal: results.filter((r) => r.fatal).length,
    captures: REC.length,
    blankCaptures: blanks.length,
    pageErrors: results.reduce((n, r) => n + (r.pageErrors ? r.pageErrors.length : 0), 0),
    failedActs: results.reduce((n, r) => n + (r.acts ? r.acts.filter((a) => !a.ok).length : 0), 0),
    findings: findings.length,
  },
  blanks,
  findings,
};
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');

const lines = ['# GUI 矩阵审计摘要', '', `- 开始：${meta.startedAt}`, `- 浏览器：${channel} ${meta.browserVersion} / playwright ${PW_VERSION}`, `- 会话：${summary.totals.sessions}（ready ${summary.totals.bootReady} / boot-fail ${summary.totals.bootFail} / fatal ${summary.totals.fatal}）`, `- 截图：${summary.totals.captures}（疑似空白 ${summary.totals.blankCaptures}）`, `- 交互失败：${summary.totals.failedActs}；页面异常：${summary.totals.pageErrors}`, '', '## 会话'];
for (const r of results) {
  const f = r.acts ? r.acts.filter((a) => !a.ok) : [];
  lines.push(`- ${r.id}: ${r.fatal ? 'FATAL ' + r.fatal : (r.boot && r.boot.ready ? 'ready' : 'boot-fail')} · ${r.elapsedMs || 0}ms · acts ${r.acts ? r.acts.length : 0} / fail ${f.length}${f.length ? ' → ' + f.slice(0, 3).map((a) => a.name).join(', ') : ''}`);
}
lines.push('', '## 检出项（按出现次数）');
for (const x of findings.slice(0, 80)) {
  lines.push(`- ${x.rule} ×${x.count} · ${x.item.path || x.item.a || ''} · ${x.item.kind || ''} · ${(x.item.text || x.item.textA || '').slice(0, 30)} · sessions: ${x.sessions.slice(0, 4).join(' / ')}`);
}
fs.writeFileSync(path.join(OUT, 'matrix.md'), lines.join('\n') + '\n', 'utf8');

console.log(`\n[gui-audit] 完成：${summary.totals.sessions} 会话，${summary.totals.captures} 截图，${findings.length} 类检出项`);
console.log(`[gui-audit] 汇总：${path.join(OUT, 'summary.json')}`);
process.exit(summary.totals.bootFail || summary.totals.fatal ? 1 : 0);
