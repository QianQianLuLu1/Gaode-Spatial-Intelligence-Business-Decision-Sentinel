import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.resolve(here, '..', '..', 'offline-preview', '高德空间智能商业决策哨兵-离线预览.html');
const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const page = await browser.newPage();
const logs = [];
page.on('console', (m) => logs.push(m.type() + ': ' + m.text().slice(0, 100)));
await page.goto(pathToFileURL(file).href, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.documentElement.getAttribute('data-boot') === 'ready', null, { timeout: 60000 });
await page.click('#bizPresetBtns button >> nth=0');
await page.waitForFunction(() => (document.querySelector('#maState') || {}).dataset?.state === 'DONE', null, { timeout: 120000 });
await page.waitForTimeout(1000);
const info = await page.evaluate(() => {
  const sels = [...document.querySelectorAll('#langSelect')].map((s) => ({ id: s.id, n: s.options.length, disabled: s.disabled, opts: [...s.options].map((o) => o.value).join(',') }));
  return { sels, count: document.querySelectorAll('#langSelect').length };
});
console.log(JSON.stringify(info));
try {
  await page.selectOption('#langSelect', 'en', { timeout: 8000 });
  console.log('select ok');
} catch (e) {
  console.log('select fail:', String(e.message).split('\n').slice(0, 3).join(' | '));
}
console.log(logs.slice(-6).join('\n'));
await browser.close();
