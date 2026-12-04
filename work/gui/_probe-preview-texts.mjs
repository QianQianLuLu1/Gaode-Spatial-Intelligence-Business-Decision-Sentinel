import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.resolve(here, '..', '..', 'offline-preview', '高德空间智能商业决策哨兵-离线预览.html');
const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const page = await browser.newPage();
await page.goto(pathToFileURL(file).href, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => ['ready', 'failed', 'timeout'].includes(document.documentElement.getAttribute('data-boot')), null, { timeout: 60000 });
await page.click('#bizPresetBtns button >> nth=0');
await page.waitForFunction(() => ['DONE', 'FALLBACK'].includes((document.querySelector('#maState') || {}).dataset?.state || ''), null, { timeout: 120000 });
const out = await page.evaluate(() => ({
  maMode: (document.querySelector('#maMode') || {}).textContent,
  meta: (document.querySelector('.ma-meta') || {}).textContent,
  panel: (document.querySelector('#maPanel') || {}).textContent,
  archives: [...document.querySelectorAll('#maArchives .ma-arch')].map((x) => x.textContent.slice(0, 40)),
  briefBtn: [...document.querySelectorAll('#maReport button')].map((b) => b.textContent.trim()).filter(Boolean),
  reportHead: (document.querySelector('#maReport') || {}).textContent.slice(0, 400)
}));
console.log(JSON.stringify(out, null, 1));
await browser.close();
