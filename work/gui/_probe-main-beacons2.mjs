import { chromium } from 'playwright';

const b = await chromium.launch();
const p = await b.newPage();
await p.goto('http://localhost:8787/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => document.documentElement.getAttribute('data-boot') === 'ready', null, { timeout: 60000 });
await p.keyboard.press('Escape');
await p.evaluate(() => { const btn = document.querySelector('#bizPresetBtns button'); if (btn) btn.click(); });
await p.waitForFunction(() => ['DONE', 'FALLBACK'].includes((document.querySelector('#maState') || {}).dataset?.state || ''), null, { timeout: 120000 });
await p.waitForTimeout(1500);
const out = await p.evaluate(() => {
  const cs = [...document.querySelectorAll('button.blabel')].filter((x) => /长沙/.test(x.textContent || ''))
    .map((x) => ({ txt: x.textContent.trim().slice(0, 12), aria: (x.getAttribute('aria-label') || '').slice(-50) }));
  return {
    cs,
    total: document.querySelectorAll('button.blabel').length,
    archives: [...document.querySelectorAll('#maArchives .ma-arch')].map((x) => x.textContent.trim().slice(0, 40)),
    archSection: (document.querySelector('#maArchives') || {}).textContent.trim().slice(0, 200),
    state: (document.querySelector('#maState') || {}).dataset?.state
  };
});
console.log(JSON.stringify(out, null, 1));
await b.close();
