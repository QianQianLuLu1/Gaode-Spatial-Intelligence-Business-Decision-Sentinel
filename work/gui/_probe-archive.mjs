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
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('#maArchives .ma-arch')][0];
  if (btn) btn.click();
});
await page.waitForTimeout(600);
console.log(JSON.stringify(await page.evaluate(() => {
  const a = (window.MA && MA.run && MA.run.archive) || null;
  const st = (window.store && window.store.get && window.store.get('ma_archives')) || null;
  return {
    last: a && { engine: a.engine, data_mode: a.data_mode, basis_mode: a.basis_mode, sources: (a.sources || []).map((s) => s.name) },
    saved: Array.isArray(st) ? st.map((x) => ({ engine: x.engine, data_mode: x.data_mode, basis_mode: x.basis_mode })) : st,
    meta: (document.querySelector('.ma-meta') || {}).textContent
  };
}), null, 1));
await browser.close();
