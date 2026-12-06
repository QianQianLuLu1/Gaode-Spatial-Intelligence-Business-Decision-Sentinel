#!/usr/bin/env node
/* ==========================================================================
   work/motion-scenarios.mjs — 分区加载 / 呈现动画场景验证（开发期工具，不进交付链路）
   --------------------------------------------------------------------------
   覆盖：
     A 点击 → 加载态当帧可见（状态区 + 三卡骨架 + 目标行 loading + aria-busy）
     B 最低显示时长：--t-hold 内不得提前切 ready；实际更慢则自然延长
     C 加载→呈现：自上而下逐块落位（延迟递增、时长/缓动取令牌）
     D 空数据 / E 接口异常：如实呈现，不留骨架
     边界：E1 连点（第二次点击不打断在跑的研判）· E2 重复刷新（无骨架、无入场动画）
          E3 弱网（800ms 延迟仍按真实进度延长）· E4 减少动效（无动画、仍可感知加载）· E5 CLS
   产物：work/motion-artifacts/*.png、--out 指定的 JSON（默认 work/motion-after.json）
   运行：node work/motion-scenarios.mjs [--port 8912] [--out work/motion-after.json] [--mode before|after]
   ========================================================================== */

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const argv = process.argv.slice(2);
const opt = (name, def) => {
  const eq = argv.find((a) => a.startsWith('--' + name + '='));
  if (eq) return eq.slice(name.length + 3);
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def;
};
const PORT = Number(opt('port', 8912));
const MODE = opt('mode', 'after');
const OUT = path.join(ROOT, opt('out', 'work/motion-after.json'));
const ART = path.join(HERE, 'motion-artifacts');
const BASE = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* playwright 依赖定位：优先 work/gui，其次仓库内开发工具目录；浏览器优先 chromium，缺失时用系统 Edge */
let pw = null;
for (const dir of ['gui', '.gui-tools']) {
  try { pw = createRequire(path.join(HERE, dir, 'package.json'))('playwright'); break; } catch (_e) { /* 下一个候选 */ }
}
if (!pw) throw new Error('缺少 playwright：在 work/gui 或 work/.gui-tools 下执行 npm i playwright');

fs.rmSync(ART, { recursive: true, force: true });
fs.mkdirSync(ART, { recursive: true });

const results = [];
function check(scenario, name, pass, detail) {
  results.push({ scenario, name, pass: !!pass, detail: detail == null ? '' : String(detail) });
}

const server = spawn(process.execPath, ['serve.mjs', '--offline'], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), GE_NO_ENV: '1', GE_OFFLINE: '1' },
  stdio: ['ignore', 'pipe', 'pipe']
});
server.stderr.on('data', (d) => console.log('[server]', String(d).trim()));
const stopServer = () => { try { server.kill(); } catch (_e) { /* 已退出 */ } };
process.on('exit', stopServer);
for (let i = 0; i < 40; i += 1) {
  try { const r = await fetch(`${BASE}/api/health`); if (r.ok) break; } catch (_e) { /* 启动中 */ }
  await sleep(200);
}

let browser;
try { browser = await pw.chromium.launch({ headless: true }); }
catch (_e) { browser = await pw.chromium.launch({ channel: 'msedge', headless: true }); }
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/401|Failed to load resource/i.test(m.text())) errors.push('[console] ' + m.text()); });

/* ---------------------------- 页面采样器 ---------------------------- */
const INSTALL = () => {
  window.__M = { t0: 0, site: '', frames: [], anims: [], shifts: 0, firstLoading: null, firstReady: null };
  try {
    new PerformanceObserver((list) => {
      for (const en of list.getEntries()) if (!en.hadRecentInput) window.__M.shifts += en.value;
    }).observe({ type: 'layout-shift', buffered: true });
  } catch (_e) { /* 老浏览器无 layout-shift */ }
  const board = document.getElementById('bizBoard');
  if (board) {
    board.addEventListener('click', (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest('[data-site]') : null;
      if (!btn || window.__M.t0) return;
      window.__M.t0 = performance.now();
      window.__M.site = btn.dataset.site;
    }, true);
  }
  const record = (now) => {
    const cards = {};
    document.querySelectorAll('#bizBoard .bizCard').forEach((el) => {
      cards[el.dataset.bizCard] = el.dataset.state;
      el.getAnimations().forEach((a) => {
        const t = a.effect.getTiming();
        const tag = 'card:' + el.dataset.bizCard;
        if (!window.__M.anims.some((x) => x.tag === tag && x.start === Math.round(a.startTime))) {
          window.__M.anims.push({ tag, delay: t.delay, duration: t.duration, easing: t.easing, start: Math.round(a.startTime) });
        }
      });
    });
    const sec = {};
    document.querySelectorAll('#maReport .ma-sec-block').forEach((el) => {
      const st = el.dataset.state || 'idle';
      sec[st] = (sec[st] || 0) + 1;
      if (window.__M.t0 && st === 'loading' && window.__M.firstLoading == null) window.__M.firstLoading = now - window.__M.t0;
      if (window.__M.t0 && st === 'ready' && window.__M.firstReady == null && el.dataset.sec === 'summary') window.__M.firstReady = now - window.__M.t0;
      const body = el.querySelector('.ma-sec-body');
      if (body) {
        body.getAnimations().forEach((a) => {
          const t = a.effect.getTiming();
          const tag = 'sec:' + el.dataset.sec;
          if (!window.__M.anims.some((x) => x.tag === tag && x.start === Math.round(a.startTime))) {
            window.__M.anims.push({ tag, delay: t.delay, duration: t.duration, easing: t.easing, start: Math.round(a.startTime) });
          }
        });
      }
    });
    window.__M.frames.push({ t: Math.round(now - (window.__M.t0 || now)), cards, sec });
    if (window.__M.frames.length < 500) requestAnimationFrame(record);
  };
  requestAnimationFrame(record);
};

const snap = () => ({
  status: (document.getElementById('bizBoardStatus') || {}).textContent || '',
  statusState: (document.getElementById('bizBoardStatus') || {}).dataset ? (document.getElementById('bizBoardStatus').dataset.state || '') : '',
  spinnerVisible: Array.from(document.querySelectorAll('#bizBoardStatus .sk-chase, #bizCompareList .sk-chase')).some((n) => n.getClientRects().length > 0),
  cards: Array.from(document.querySelectorAll('#bizBoard .bizCard')).map((el) => ({
    kind: el.dataset.bizCard,
    state: el.dataset.state || '',
    busy: el.getAttribute('aria-busy'),
    skelVisible: (() => { const s = el.querySelector('.bizCard-skel'); return !!(s && s.getClientRects().length); })(),
    value: (() => { const v = el.querySelector('.bizCard-value'); return v && !v.hidden ? v.textContent : ''; })(),
    ev: (() => { const e = el.querySelector('.bizCard-ev'); return e && !e.hidden ? e.textContent : ''; })(),
    note: (() => { const n = el.querySelector('[data-role="state"]'); return n && !n.hidden ? n.textContent : ''; })(),
    height: Math.round(el.getBoundingClientRect().height)
  })),
  rows: Array.from(document.querySelectorAll('#bizCompareList .bizCompare-row')).map((li) => ({ key: li.dataset.key, state: li.dataset.state || '', busy: li.getAttribute('aria-busy'), text: li.textContent })),
  count: (document.getElementById('bizCompareCount') || {}).textContent || '',
  emptyHidden: !(document.getElementById('bizBoardEmpty') || {}).hidden,
  sec: Array.from(document.querySelectorAll('#maReport .ma-sec-block')).map((el) => ({ id: el.dataset.sec, state: el.dataset.state || '', bodyH: Math.round((el.querySelector('.ma-sec-body') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height) })),
  reportText: (document.getElementById('maReport') || {}).innerText || ''
});

const shot = async (name) => {
  try { await page.screenshot({ path: path.join(ART, name + '.png') }); } catch (_e) { /* 截图失败不阻断断言 */ }
};
/* 真实鼠标点击：先收起智能体面板（避免遮挡首页决策台），把按钮滚进可视区，再按中心点左键 */
const clickPreset = async (index = 0) => {
  await page.evaluate(() => { const p = document.getElementById('maPanel'); if (p) p.hidden = true; });
  await page.evaluate((i) => {
    const btn = document.querySelectorAll('#bizPresetBtns [data-site]')[i];
    if (btn) btn.scrollIntoView({ block: 'center' });
  }, index);
  await page.waitForTimeout(120);
  const box = await page.locator('#bizPresetBtns [data-site]').nth(index).boundingBox();
  if (!box) throw new Error('预设按钮不可见');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  /* 点击必须真的落到决策台上（board 层 capture 监听记 t0），否则后续断言全无意义 */
  await page.waitForFunction(() => window.__M && window.__M.t0 > 0, null, { timeout: 3000 });
};

/* ---------------------------- 载入 ---------------------------- */
await page.goto(`${BASE}/index.html?ma_debug`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window._BIZ && !!window.__MA && !!document.querySelector('#bizPresetBtns [data-site]'), null, { timeout: 25000 });
await page.evaluate(INSTALL);
/* 等主线程静下来再点：首帧预算（50ms）只该衡量点击后的反馈，不该把页面自带的启动收尾算进去 */
await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))));
await page.waitForTimeout(400);
const boot = await page.evaluate(snap);

/* ============================ A/B/C 点击研判 ============================ */
await clickPreset(0);
await page.waitForTimeout(180);
const loading = await page.evaluate(snap);
await shot('A-点击后加载态');
await page.waitForTimeout(900);
const ready = await page.evaluate(snap);
await shot('A-呈现后');
await page.waitForTimeout(500);
const data = await page.evaluate(() => window.__M);

const timeline = data.frames;
const firstLoadingFrame = timeline.find((f) => Object.values(f.cards).every((v) => v === 'loading'));
check('A', '点击后 50ms 内三卡进入加载态', firstLoadingFrame && firstLoadingFrame.t <= 50, firstLoadingFrame ? `${firstLoadingFrame.t}ms` : '未进入加载态');
check('A', '加载态三卡骨架可见', loading.cards.every((c) => c.state === 'loading' && c.skelVisible), JSON.stringify(loading.cards.map((c) => [c.kind, c.state, c.skelVisible])));
check('A', '加载态三卡 aria-busy=true', loading.cards.every((c) => c.busy === 'true'), loading.cards.map((c) => c.busy).join(','));
check('A', '状态提示区有文案', /正在研判/.test(loading.status), loading.status);
check('A', '状态提示区有加载环', loading.spinnerVisible || MODE === 'before', String(loading.spinnerVisible));
check('A', '目标对比行 loading 且 aria-busy', loading.rows.some((r) => r.state === 'loading' && r.busy === 'true'), JSON.stringify(loading.rows));
check('A', '加载期间不显示旧数值（三卡 value 为空）', loading.cards.every((c) => !c.value), loading.cards.map((c) => c.value).join('|'));

const holdMs = data.firstReady == null ? null : data.firstReady;
check('B', '最低显示时长 ≥ 590ms', holdMs != null && holdMs >= 590, `${holdMs}ms`);
const earlyReady = timeline.find((f) => f.t < 590 && Object.values(f.cards).some((v) => v !== 'loading') && f.t > 40);
check('B', '最低时长内不提前切换', !earlyReady, earlyReady ? `${earlyReady.t}ms` : '');

const secAnims = data.anims.filter((a) => a.tag.startsWith('sec:'));
const cardAnims = data.anims.filter((a) => a.tag.startsWith('card:'));
/* 同一分区可能因两轮研判各播一次：按 tag 去重后校验阶梯 */
const secOnce = [];
for (const a of secAnims) if (!secOnce.some((x) => x.tag === a.tag)) secOnce.push(a);
check('C', '报告分区有呈现动画（≥8 块）', secOnce.length >= 8, `${secOnce.length}`);
check('C', '呈现动画时长取 --t-in（≈420ms）', secAnims.every((a) => a.duration >= 380 && a.duration <= 460), JSON.stringify(secAnims.map((a) => a.duration)));
check('C', '呈现动画缓动取 --ease', secAnims.every((a) => String(a.easing).includes('cubic-bezier')), secAnims[0] ? secAnims[0].easing : '');
/* 分区自上而下的顺序 = MA_SEC_DEFS 登记顺序（渲染按该顺序逐块落位，DOM 顺序不代表呈现顺序） */
const defOrder = await page.evaluate(() => window.__MA.sections.defs.map((d) => d.id));
const ordered = secOnce.slice().sort((a, b) => defOrder.indexOf(a.tag.slice(4)) - defOrder.indexOf(b.tag.slice(4)));
const delaysTopDown = ordered.every((a, i) => i === 0 || a.delay >= ordered[i - 1].delay);
const stepOk = ordered.every((a) => Math.abs(a.delay - Math.min(defOrder.indexOf(a.tag.slice(4)) * 60, 480)) <= 6);
check('C', '自上而下：延迟按登记顺序递增', delaysTopDown, ordered.map((a) => a.tag + ':' + a.delay).join(' '));
check('C', '延迟阶梯取 --t-step（60ms/级，8 级封顶）', stepOk, ordered.map((a) => a.delay).join(','));
check('C', '决策台三卡有呈现动画', cardAnims.length >= (MODE === 'before' ? 0 : 3), `${cardAnims.length}`);

check('A', '就绪后三卡有数值', ready.cards.every((c) => c.state === 'ready' && c.value), JSON.stringify(ready.cards.map((c) => [c.kind, c.state, c.value])));
check('A', '就绪后骨架隐藏', ready.cards.every((c) => !c.skelVisible), JSON.stringify(ready.cards.map((c) => c.skelVisible)));
check('A', '就绪后 aria-busy=false', ready.cards.every((c) => c.busy === 'false'), ready.cards.map((c) => c.busy).join(','));
check('A', '状态提示区收尾为空', ready.status === '', ready.status);
check('A', '对比计数含「已研判」', /已研判/.test(ready.count), ready.count);
check('A', '报告分区全部收口（无 loading/idle）', ready.sec.every((s) => !['loading', 'idle'].includes(s.state)), ready.sec.filter((s) => ['loading', 'idle'].includes(s.state)).map((s) => s.id).join(','));

/* 布局偏移：骨架↔内容块高差 + layout-shift 累计 */
const loadingSec = Object.fromEntries(loading.sec.map((s) => [s.id, s.bodyH]));
const readySec = Object.fromEntries(ready.sec.map((s) => [s.id, s.bodyH]));
const drift = Object.keys(loadingSec)
  .filter((id) => loadingSec[id] > 0 && readySec[id] > 0)
  .map((id) => ({ id, delta: Math.abs(readySec[id] - loadingSec[id]) }));
check('E5', '加载中分区骨架高度均非零（loading 不塌陷）', loading.sec.filter((s) => s.state === 'loading').every((s) => s.bodyH > 0), JSON.stringify(loading.sec.filter((s) => s.state === 'loading').map((s) => [s.id, s.bodyH])));
check('E5', 'layout-shift 累计 < 0.1（良好区间）', data.shifts < 0.1, data.shifts.toFixed(4));

/* 内容不变量文案快照（改动前后逐字比对） */
const text = {
  cards: ready.cards.map((c) => c.kind + '=' + c.value + '||' + c.ev),
  count: ready.count,
  rows: ready.rows.map((r) => r.key + '=' + r.text),
  status: ready.status,
  mode: await page.evaluate(() => ((document.getElementById('bizBoardMode') || {}).textContent || ''))
};

/* ============================ D 空数据 ============================ */
/* 先等在跑的研判收尾（含 --t-hold 尾巴），避免旧回包把空/错态盖掉 */
await page.waitForFunction(() => !(window.__MA && window.__MA.MA && window.__MA.MA.busy), null, { timeout: 12000 });
await page.waitForTimeout(700);
const EMPTY = {
  v: 4, city: '', city_id: '', risk_level: null, sufficient: false, missing: [], summary: '', basis_mode: '', basis_text: '',
  findings: [], cards: [], steps: [], sources: [], sdg: null, audit: { pass: true, issues: [] },
  business: { available: false, selection: { dimensions: [] }, district: { dimensions: [] }, playbook: { scenarios: [], unavailable: [] }, excluded: [], observed: [], evidence: [], disclaimer: '' }
};
await page.evaluate((a) => { window._BIZ.state.latest = a; window._BIZ.ui.state = 'empty'; window._BIZ.ui.site = ''; window._BIZ.render(); }, EMPTY);
await page.waitForTimeout(200);
const emptyState = await page.evaluate(snap);
check('D', '空档案不出现骨架', emptyState.cards.every((c) => !c.skelVisible), JSON.stringify(emptyState.cards.map((c) => c.skelVisible)));
check('D', '空档案不臆造分数（三卡无数值）', emptyState.cards.every((c) => !c.value && c.state !== 'ready'), JSON.stringify(emptyState.cards.map((c) => [c.state, c.value])));
check('D', '空档案给出空态说明', emptyState.cards.every((c) => c.state === 'empty') && emptyState.emptyHidden, JSON.stringify(emptyState.cards.map((c) => c.state)));
await shot('D-空数据');

/* ============================ E 接口异常 ============================ */
/* 走真实失败链路（maFinishError → bizBoardError）：先在页面里摆出 loading（与点击当帧一致），再由错误归位 */
await page.evaluate(() => {
  window._BIZ.state.latest = null;
  window._BIZ.ui.state = 'loading';
  window._BIZ.ui.site = 'yanghu';
  window._BIZ.ui.err = '';
  window._BIZ.ui.settled = false;
  window._BIZ.ui.loadAt = performance.now();
  window._BIZ.render();
});
await page.waitForTimeout(120);
const stillLoading = await page.evaluate(snap);
check('E', '（前置）错误发生前处于加载态', stillLoading.cards.every((c) => c.state === 'loading'), JSON.stringify(stillLoading.cards.map((c) => c.state)));
await page.evaluate(() => window._BIZ.error('模拟接口异常'));
await page.waitForTimeout(150);
const errState = await page.evaluate(snap);
check('E', '错误态三卡均为 error', errState.cards.every((c) => c.state === 'error'), JSON.stringify(errState.cards.map((c) => c.state)));
check('E', '错误态有 i18n 文案', /不可用/.test(errState.status) && errState.cards.every((c) => c.note), errState.status + '|' + errState.cards.map((c) => c.note).join(''));
check('E', '错误态无骨架残留', errState.cards.every((c) => !c.skelVisible), JSON.stringify(errState.cards.map((c) => c.skelVisible)));
check('E', '错误态 aria-busy=false', errState.cards.every((c) => c.busy === 'false'), errState.cards.map((c) => c.busy).join(','));
check('E', '错误态对比行转「该点研判失败」', errState.rows.some((r) => r.state === 'error' && /失败/.test(r.text)), JSON.stringify(errState.rows.map((r) => [r.key, r.state])));
await shot('E-接口异常');

/* ============================ E2 重复刷新 ============================ */
await page.evaluate(() => { window.__M2 = 0; });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window._BIZ && !!document.querySelector('#bizPresetBtns [data-site]'), null, { timeout: 25000 });
await page.evaluate(() => {
  window.__BOOT = { anims: 0, skel: 0, other: 0 };
  const isReveal = (a) => {
    const el = a.effect && a.effect.target;
    return !!(el && el.closest && (el.closest('#maReport .ma-sec-body') || el.closest('#bizBoard .bizCard') || el.closest('#bizBoard')));
  };
  const scan = () => {
    const list = document.getAnimations();
    window.__BOOT.anims += list.filter(isReveal).length;
    window.__BOOT.other += list.filter((a) => !isReveal(a)).length;
    window.__BOOT.skel += Array.from(document.querySelectorAll('#bizBoard .bizCard-skel')).filter((n) => n.getClientRects().length).length;
  };
  scan();
  requestAnimationFrame(() => requestAnimationFrame(scan));
});
await page.waitForTimeout(400);
const bootState = await page.evaluate(snap);
const bootScan = await page.evaluate(() => window.__BOOT);
check('E2', '刷新后首屏无卡片骨架', bootScan.skel === 0, bootScan.skel);
check('E2', '刷新后首屏不播分区/卡片呈现动画', bootScan.anims === 0, `${bootScan.anims}（页面自身入场动画 ${bootScan.other} 条，非本次改造引入）`);
check('E2', '刷新后决策台直接可用', bootState.cards.every((c) => ['ready', 'empty', 'idle'].includes(c.state)), JSON.stringify(bootState.cards.map((c) => c.state)));

/* ============================ E3 弱网 ============================ */
await page.route('**/api/amap/**', async (route) => { await sleep(800); await route.continue(); });
await page.evaluate(INSTALL);
const t3 = Date.now();
await clickPreset(0);
await page.waitForTimeout(500);
const slowMid = await page.evaluate(snap);
check('E3', '弱网 500ms 时仍在加载', slowMid.cards.every((c) => c.state === 'loading'), JSON.stringify(slowMid.cards.map((c) => c.state)));
await page.waitForFunction(() => Array.from(document.querySelectorAll('#bizBoard .bizCard')).every((el) => ['ready', 'empty', 'error'].includes(el.dataset.state)), null, { timeout: 15000 });
const slowDone = await page.evaluate(snap);
const slowMs = Date.now() - t3;
check('E3', '弱网下加载跟随真实进度（≥800ms）', slowMs >= 800, `${slowMs}ms`);
check('E3', '弱网恢复后无骨架残留', slowDone.cards.every((c) => !c.skelVisible), JSON.stringify(slowDone.cards.map((c) => c.skelVisible)));
await shot('E3-弱网');
await page.unroute('**/api/amap/**');

/* ============================ E1 连点 ============================ */
await page.evaluate(INSTALL);
await page.evaluate(() => { window._BIZ.state.latest = null; window._BIZ.ui.state = 'idle'; window._BIZ.render(); });
await clickPreset(0);
await page.waitForTimeout(120);
const click2 = await page.evaluate(() => {
  const btns = document.querySelectorAll('#bizPresetBtns [data-site]');
  if (btns.length < 2) return 'no-second-site';
  btns[1].click();
  return window.__MA && window.__MA.MA && window.__MA.MA.busy ? 'busy-guarded' : 'started';
});
await page.waitForTimeout(600);
const afterDouble = await page.evaluate(snap);
check('E1', '第二个点位连点被忙碌判定挡住（不打断在跑的研判）', click2 !== 'started', click2);
check('E1', '连点后仍只有最后一次进入加载', afterDouble.cards.every((c) => ['loading', 'ready'].includes(c.state)), JSON.stringify(afterDouble.cards.map((c) => c.state)));
await page.waitForTimeout(1500);

/* ============================ E4 减少动效 ============================ */
await page.emulateMedia({ reducedMotion: 'reduce' });
await page.evaluate(() => { window._BIZ.state.latest = null; window._BIZ.ui.state = 'idle'; window._BIZ.ui.site = ''; window._BIZ.render(); });
await page.waitForTimeout(300);
await page.evaluate(INSTALL);
await page.waitForFunction(() => !(window.__MA && window.__MA.MA && window.__MA.MA.busy), null, { timeout: 8000 });
await clickPreset(0);
await page.waitForTimeout(150);
const rmLoading = await page.evaluate(snap);
const rmData = await page.evaluate(() => window.__M);
check('E4', '减少动效下仍有可感知加载（骨架可见）', rmLoading.cards.every((c) => c.state === 'loading' && c.skelVisible), JSON.stringify(rmLoading.cards.map((c) => [c.state, c.skelVisible])));
check('E4', '减少动效下加载环隐藏（无残影）', !rmLoading.spinnerVisible, String(rmLoading.spinnerVisible));
await page.waitForTimeout(1000);
const rmReadyData = await page.evaluate(() => window.__M);
const rmReadySnap = await page.evaluate(snap);
check('E4', '减少动效下不播分区呈现动画', rmReadyData.anims.filter((a) => a.tag.startsWith('sec:')).length === 0, rmReadyData.anims.length);
check('E4', '减少动效下最终仍能切到就绪', rmReadySnap.cards.every((c) => ['ready', 'empty', 'error'].includes(c.state)), JSON.stringify(rmReadySnap.cards.map((c) => c.state)));
await shot('E4-减少动效');
await page.emulateMedia({ reducedMotion: null });

/* ============================ 收尾 ============================ */
const payload = {
  capturedAt: new Date().toISOString(),
  mode: MODE,
  base: BASE,
  holdMs,
  firstLoadingMs: data.firstLoading,
  shifts: data.shifts,
  anims: data.anims.map((a) => ({ tag: a.tag, delay: a.delay, duration: a.duration })),
  timeline: timeline.slice(0, 40),
  boot,
  loading,
  ready,
  text,
  emptyState: { status: emptyState.status, cards: emptyState.cards.map((c) => [c.kind, c.state, c.note]) },
  errorState: { status: errState.status, cards: errState.cards.map((c) => [c.kind, c.state, c.note]) },
  results,
  failed: results.filter((r) => !r.pass).length,
  pageErrors: errors.slice(0, 12)
};
fs.writeFileSync(OUT, JSON.stringify(payload, null, 2) + '\n', 'utf8');
console.log(`[motion] ${MODE} 断言 ${results.length} 条，失败 ${payload.failed} 条；hold=${holdMs}ms，分区动画=${data.anims.filter((a) => a.tag.startsWith('sec:')).length}，CLS=${data.shifts.toFixed(4)}`);
for (const f of results.filter((r) => !r.pass)) console.log(`  ✗ [${f.scenario}] ${f.name} — ${f.detail}`);
if (errors.length) console.log('  pageErrors: ' + errors.slice(0, 3).join(' | '));
console.log(`[motion] 产物：${path.relative(ROOT, ART)}/、${path.relative(ROOT, OUT)}`);

await browser.close();
stopServer();
process.exit(payload.failed ? 1 : 0);
