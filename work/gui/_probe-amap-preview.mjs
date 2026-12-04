import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.resolve(here, '..', '..', 'offline-preview', '高德空间智能商业决策哨兵-离线预览.html');
const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const page = await browser.newPage();
await page.goto(pathToFileURL(file).href, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => ['ready', 'failed', 'timeout'].includes(document.documentElement.getAttribute('data-boot')), null, { timeout: 60000 });
const out = await page.evaluate(async () => {
  const cases = [
    ['maps_geo', { address: '长沙五一广场', city: '长沙' }],
    ['maps_around_search', { keywords: '商场', location: '112.987363,28.194129', radius: '1500' }],
    ['maps_around_search', { keywords: '商场', location: '112.987363,28.194129', radius: 1500 }],
    ['maps_direction_walking', { origin: '112.987363,28.194129', destination: '112.984666,28.194886' }]
  ];
  const res = [];
  for (const [tool, args] of cases) {
    const r = await fetch('/api/amap/' + tool, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ge-mode': 'mock' }, body: JSON.stringify(args) }).catch((e) => ({ status: 0, err: String(e) }));
    let body = null;
    try { body = await r.json(); } catch (_e) { body = null; }
    res.push({ tool, args, status: r.status, err: r.err || null, ok: body && body.ok, mode: body && body.data_mode, pois: body && body.pois && body.pois.length });
  }
  return res;
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
