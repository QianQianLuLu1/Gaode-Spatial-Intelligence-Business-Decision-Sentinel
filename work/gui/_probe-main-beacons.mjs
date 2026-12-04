import { chromium } from 'playwright';

const b = await chromium.launch();
const p = await b.newPage();
await p.goto('http://localhost:8787/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.documentElement.getAttribute('data-boot') === 'ready', null, { timeout: 60000 });
await p.keyboard.press('Escape');
await p.evaluate(() => { const b = document.querySelector('#bizPresetBtns button'); if (b) b.click(); });
await p.waitForFunction(() => ['DONE', 'FALLBACK'].includes((document.querySelector('#maState') || {}).dataset?.state || ''), null, { timeout: 120000 });
await p.waitForTimeout(1200);
const out = await p.evaluate(() => ({
  beacons: [...document.querySelectorAll('button.blabel')].map((x) => ({ txt: (x.textContent || '').trim().slice(0, 20), aria: (x.getAttribute('aria-label') || '').slice(0, 80), cls: x.className })),
  archives: [...document.querySelectorAll('#maArchives .ma-arch')].map((x) => (x.textContent || '').trim().slice(0, 40)),
  archivePanel: (document.querySelector('#maArchives') || {}).textContent,
  reportCity: (document.querySelector('#maReport') || {}).textContent.slice(0, 60),
  storeKeys: Object.keys(localStorage)
}));
console.log(JSON.stringify(out, null, 1).slice(0, 3500));
await b.close();
