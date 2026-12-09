#!/usr/bin/env node
/* check-demo.mjs — 演示模式门禁：HTTP 资产 + 真浏览器地球渲染。
 *
 * 演示模式是统一入口的 ?mode=demo（2026-12-09 起不再有独立 /demo 页面）。
 * 前置：node serve.mjs 已在 BASE 启动；本机有 Edge。
 * 用法：node work/check-demo.mjs [--base=http://127.0.0.1:8787]
 * 退出码：0 全通过；1 有失败项；2 服务不可达 / 浏览器缺失。
 */
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const baseArg = args.find((item) => item.startsWith('--base='));
const BASE = (baseArg ? baseArg.slice('--base='.length) : (process.env.WORKBENCH_BASE || 'http://127.0.0.1:8787')).replace(/\/$/, '');

const EDGE_CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);
const edgePath = EDGE_CANDIDATES.find((item) => existsSync(item));

const failures = [];
function record(ok, message) {
  if (!ok) failures.push(message);
  console.log(`${ok ? '✓' : '✗'} ${message}`);
}

async function get(path) {
  const res = await fetch(BASE + path, { signal: AbortSignal.timeout(20_000) });
  return { res, text: await res.text() };
}

async function main() {
  try {
    const health = await fetch(BASE + '/api/health', { signal: AbortSignal.timeout(5_000) });
    if (health.status !== 200) throw new Error(`health HTTP ${health.status}`);
  } catch (err) {
    console.error('[demo] 服务不可达：' + BASE + '（' + err.message + '）');
    process.exit(2);
  }

  const demo = await get('/workbench/?mode=demo');
  record(demo.res.status === 200, `GET /workbench/?mode=demo 返回 200 — HTTP ${demo.res.status}`);
  record(demo.text.includes('id="app"'), '统一入口含 Vue 挂载点 #app');

  const redirect = await fetch(BASE + '/demo', { redirect: 'manual', signal: AbortSignal.timeout(20_000) });
  record(redirect.status === 301 && (redirect.headers.get('location') || '').startsWith('/workbench/?mode=demo'),
    `旧书签 /demo 301 到统一入口演示模式 — HTTP ${redirect.status} → ${redirect.headers.get('location')}`);
  try { await redirect.arrayBuffer(); } catch { /* 301 无体，取消失败不影响判定 */ }

  const geo = await get('/workbench/demo/world.geojson');
  record(geo.res.status === 200, `world.geojson 返回 200 — HTTP ${geo.res.status}`);
  let featureCount = 0;
  try {
    const parsed = JSON.parse(geo.text);
    featureCount = Array.isArray(parsed.features) ? parsed.features.length : 0;
  } catch {
    featureCount = 0;
  }
  record(featureCount >= 170, `world.geojson 要素充足 — ${featureCount}`);

  const cities = await get('/workbench/demo/cities.json');
  record(cities.res.status === 200, `cities.json 返回 200 — HTTP ${cities.res.status}`);
  let cityCount = 0;
  try {
    const parsed = JSON.parse(cities.text);
    cityCount = Array.isArray(parsed.cities) ? parsed.cities.length : 0;
  } catch {
    cityCount = 0;
  }
  record(cityCount === 8, `cities.json 城市数 — ${cityCount}`);

  if (!edgePath) {
    console.error('[demo] 未找到 Edge，可用 BROWSER_PATH 指定 Chromium 内核浏览器路径');
    process.exit(2);
  }

  const browser = await chromium.launch({ executablePath: edgePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto(BASE + '/workbench/?mode=demo', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#globe-status[data-status="ready"]', { timeout: 30_000 });
    const canvas = await page.evaluate(() => {
      const el = document.querySelector('.globe-host canvas');
      return el ? { width: el.width, height: el.height } : null;
    });
    record(Boolean(canvas && canvas.width > 0 && canvas.height > 0), `地球 canvas 已渲染 — ${canvas ? `${canvas.width}×${canvas.height}` : '无 canvas'}`);

    const pills = await page.$$eval('.mode-pill', (els) => els.map((el) => ({
      text: (el.textContent ?? '').trim(),
      active: el.classList.contains('active'),
      tag: el.tagName,
    })));
    record(pills.length === 2 && pills.map((item) => item.text).join('|') === '工作|演示',
      `演示模式顶栏有工作/演示分段控件 — ${pills.map((item) => item.text).join('、')}`);
    record(pills[1]?.active === true && pills.every((item) => item.tag === 'BUTTON'),
      '演示为当前态，且切换是页内按钮而非跨页链接');

    const cards = await page.$$eval('.candidate-card', (els) => els.map((el) => ({
      id: el.getAttribute('data-site'),
      name: el.querySelector('strong')?.textContent?.trim() ?? '',
      verdict: el.querySelector('.verdict-chip')?.textContent?.trim() ?? '',
    })));
    record(cards.length === 3, `三张候选卡 — ${cards.length}`);
    record(cards.map((item) => item.id).join(',') === 'site-a,site-b,site-c'
      && cards.map((item) => item.name).join('|') === '五一广场 A 铺|洋湖 B 铺|梅溪湖 C 铺',
      `候选卡顺序与名称 — ${cards.map((item) => item.name).join('、')}`);
    record(cards.map((item) => item.verdict).join('|') === '可进入谈判|补证|放弃',
      `判定标签来自 domain — ${cards.map((item) => item.verdict).join('、')}`);

    await page.click('.candidate-card[data-site="site-c"]');
    await page.waitForSelector('.verdict-detail[data-site="site-c"]', { timeout: 10_000 });
    const detailText = (await page.$eval('.verdict-detail', (el) => el.textContent ?? '')).replace(/\s+/g, ' ');
    record(detailText.includes('放弃') && detailText.includes('竞争'),
      '点 C 铺展开判定依据（放弃 / 竞争）');
    record(Boolean(await page.$('.map-panel')), '地图证据视图已嵌入');

    await page.click('.theme-toggle');
    await page.waitForSelector('#globe-status[data-status="ready"]', { timeout: 30_000 });
    const light = await page.$eval('.globe-stage', (el) => el.classList.contains('mode-light'));
    record(light, '地球底色切到浅色并重建完成');

    record(errors.length === 0, `页面无 JS 异常 — ${errors.slice(0, 2).join('；') || '0 条'}`);
  } finally {
    await browser.close();
  }

  console.log(`\n${failures.length === 0 ? '全部通过' : failures.length + ' 项失败'}`);
  process.exit(failures.length === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('[demo] 验收异常：' + (err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
