import { chromium } from 'playwright';

const b = await chromium.launch();
const p = await b.newPage();
await p.goto('http://localhost:8787/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.documentElement.getAttribute('data-boot') === 'ready', null, { timeout: 60000 });
await p.keyboard.press('Escape');
await p.evaluate(() => { const btn = document.querySelector('#storyCta'); if (btn) btn.click(); });
await p.waitForFunction(() => ['DONE', 'FALLBACK'].includes((document.querySelector('#maState') || {}).dataset?.state || ''), null, { timeout: 150000 });
await p.waitForTimeout(1500);
const out = await p.evaluate(() => ({
  state: (document.querySelector('#maState') || {}).dataset?.state,
  archives: [...document.querySelectorAll('#maArchives .ma-arch')].map((x) => x.textContent.trim().slice(0, 40)),
  archRaw: localStorage.getItem('ma_profiles')?.slice(0, 300),
  beacons: [...document.querySelectorAll('button.blabel')].map((x) => (x.textContent || '').trim().slice(0, 12)),
  scope: document.querySelector('#scopeChina')?.getAttribute('aria-pressed')
}));
console.log(JSON.stringify(out, null, 1));
await b.close();
