import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.resolve(here, '..', '..', 'offline-preview', '高德空间智能商业决策哨兵-离线预览.html');
const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const page = await browser.newPage();
await page.goto(pathToFileURL(file).href, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => ['ready', 'failed', 'timeout'].includes(document.documentElement.getAttribute('data-boot')), null, { timeout: 60000 });
await page.evaluate(() => {
  window.__AMAP_LOG = [];
  const orig = window.fetch;
  window.fetch = async function (url, init) {
    const u = String(url);
    const hit = u.indexOf('/api/amap/') > -1;
    const res = await orig.call(this, url, init);
    if (!hit) return res;
    let body = '';
    try { body = (await res.clone().text()).slice(0, 180); } catch (_e) { body = '<no body>'; }
    window.__AMAP_LOG.push({ url: u.slice(0, 70), init: init && init.body ? String(init.body).slice(0, 140) : '', status: res.status, body });
    return res;
  };
});
await page.click('#bizPresetBtns button >> nth=0');
await page.waitForFunction(() => { const el = document.querySelector('#maState'); return el && el.dataset.state === 'DONE'; }, null, { timeout: 120000 });
console.log((await page.evaluate(() => window.__AMAP_LOG)).map((x) => JSON.stringify(x)).join('\n'));
await browser.close();
