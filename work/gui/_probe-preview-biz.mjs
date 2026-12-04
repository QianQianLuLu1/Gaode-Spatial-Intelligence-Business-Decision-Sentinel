import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.resolve(here, '..', '..', 'offline-preview', '高德空间智能商业决策哨兵-离线预览.html');
const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const page = await browser.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('[err]', m.text().slice(0, 140)); });
await page.goto(pathToFileURL(file).href, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => ['ready', 'failed', 'timeout'].includes(document.documentElement.getAttribute('data-boot')), null, { timeout: 60000 });
await page.click('#bizPresetBtns button >> nth=0');
await page.waitForFunction(() => { const el = document.querySelector('#maState'); return el && el.dataset.state === 'DONE'; }, null, { timeout: 120000 });
const info = await page.evaluate(() => {
  const latest = (window._BIZ && window._BIZ.state && window._BIZ.state.latest) || null;
  const keys = Object.keys(localStorage).filter((k) => /profile/i.test(k));
  const raw = keys.length ? localStorage.getItem(keys[0]) : '';
  const arr = raw ? JSON.parse(raw) : [];
  const a = latest || (arr[0] && arr[0].archive) || null;
  if (!a || !a.business) return { empty: true, keys, profiles: arr.length };
  return {
    city: a.city,
    sel: { score: a.business.selection.score, coverage: a.business.selection.coverage, missing_weight: a.business.selection.missing_weight, missing: a.business.selection.missing },
    dims: a.business.selection.dimensions,
    dist: { grade: a.business.district.grade, coverage: a.business.district.coverage },
    play: (a.business.playbook.scenarios || []).map((s) => s.hazard + ':' + s.level),
    evidenceTools: (a.business.evidence || []).map((e) => e.tool + ':' + e.mode)
  };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
