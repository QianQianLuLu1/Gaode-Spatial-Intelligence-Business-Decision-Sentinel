import { chromium } from 'playwright';

const b = await chromium.launch();
const p = await b.newPage();
await p.goto('http://localhost:8787/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.documentElement.getAttribute('data-boot') === 'ready', null, { timeout: 60000 });
await p.keyboard.press('Escape');
await p.evaluate(() => { const btn = document.querySelector('#storyCta'); if (btn) btn.click(); });
await p.waitForFunction(() => (document.querySelector('#maState') || {}).dataset?.state === 'DONE', null, { timeout: 150000 });
await p.waitForTimeout(800);
const before = await p.evaluate(() => ({ arch: [...document.querySelectorAll('#maArchives .ma-arch')].map((x) => x.textContent.trim()), raw: localStorage.getItem('ma_profiles')?.slice(0, 120) }));
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.documentElement.getAttribute('data-boot') === 'ready', null, { timeout: 60000 });
await p.click('#maBtn');
await p.waitForSelector('#maPanel:not([hidden])', { timeout: 5000 });
await p.waitForTimeout(1200);
const after = await p.evaluate(() => ({
  arch: [...document.querySelectorAll('#maArchives .ma-arch')].map((x) => x.textContent.trim()),
  raw: localStorage.getItem('ma_profiles')?.slice(0, 120),
  panelText: (document.querySelector('#maArchives') || {}).textContent.slice(0, 120)
}));
console.log(JSON.stringify({ before, after }, null, 1));
await b.close();
