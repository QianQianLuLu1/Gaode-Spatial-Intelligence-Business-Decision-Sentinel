/* 只读契约探测：玻璃降级计算样式 + 关键控件可点性 + 文案实测。用完即删（证据文件除外）。 */
import { chromium } from 'file:///D:/项目/网站/高德/纤璐-城市气候风险哨兵/work/gui/node_modules/playwright/index.mjs';

const BASE = 'http://127.0.0.1:8788';
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'zh-CN' });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
const page = await ctx.newPage();
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.documentElement.getAttribute('data-boot') === 'ready', null, { timeout: 60000 });
await page.waitForTimeout(2500);

const out = {};
out.boot = await page.evaluate(() => document.documentElement.getAttribute('data-boot'));
out.storyNote = await page.evaluate(() => document.querySelector('.story-note')?.textContent?.trim());
out.spin = await page.evaluate(() => ({ text: document.querySelector('#btnSpin')?.textContent?.trim(), aria: document.querySelector('#btnSpin')?.getAttribute('aria-label') }));
out.maInput = await page.evaluate(() => document.querySelector('#maInput')?.getAttribute('aria-label'));
out.panel = await page.evaluate(() => {
  const el = document.querySelector('.panel');
  const cs = getComputedStyle(el);
  return { bg: cs.backgroundColor, img: cs.backgroundImage.slice(0, 120), blur: cs.backdropFilter, glass: document.documentElement.getAttribute('data-glass') };
});

/* 玻璃关闭 */
await page.click('#btnSettings');
await page.waitForTimeout(400);
out.glassBefore = await page.evaluate(() => document.querySelector('#tglGlass')?.getAttribute('aria-checked'));
if (out.glassBefore !== 'true') { await page.click('#tglGlass'); await page.waitForTimeout(400); }
await page.click('#tglGlass');
await page.waitForTimeout(600);
out.panelOff = await page.evaluate(() => {
  const el = document.querySelector('.panel');
  const cs = getComputedStyle(el);
  return { bg: cs.backgroundColor, img: cs.backgroundImage.slice(0, 120), blur: cs.backdropFilter, glass: document.documentElement.getAttribute('data-glass') };
});
/* 找出能命中 .panel 的规则（CSSOM 遍历） */
out.matched = await page.evaluate(() => {
  const hits = [];
  const walk = (rules) => {
    for (const r of rules) {
      if (r.type === 4) { /* media */ }
      if (r.cssRules) { walk(r.cssRules); continue; }
      if (!r.selectorText) continue;
      try {
        if (document.querySelector('.panel') && r.selectorText.includes('panel') && document.querySelector('.panel').matches(r.selectorText)) {
          hits.push({ sel: r.selectorText, bg: r.style.background || r.style.backgroundColor || '', media: (r.parentRule && r.parentRule.conditionText) || '' });
        }
      } catch { /* */ }
    }
  };
  for (const sheet of document.styleSheets) { try { walk(sheet.cssRules); } catch { /* */ } }
  return hits.slice(-25);
});

/* #maBtn 可点性现场 */
out.maBtn = await page.evaluate(() => {
  const el = document.querySelector('#maBtn');
  const r = el.getBoundingClientRect();
  const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  const cs = getComputedStyle(el);
  return { w: r.width, h: r.height, top: top && (top.id || top.className), display: cs.display, vis: cs.visibility, pe: cs.pointerEvents, anim: cs.animationName };
});

/* 关闭玻璃后 #btnLang 可点性 */
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
out.btnLang = await page.evaluate(() => {
  const el = document.querySelector('#btnLang') || document.querySelector('#langSelect');
  if (!el) return { missing: true };
  const r = el.getBoundingClientRect();
  const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  const cs = getComputedStyle(el);
  return { id: el.id, tag: el.tagName, value: el.value || '', w: r.width, h: r.height, top: top && (top.id || top.className), display: cs.display, vis: cs.visibility, anim: cs.animationName };
});
out.langOptions = await page.evaluate(() => [...document.querySelectorAll('#langSelect option')].map((o) => o.value));

console.log(JSON.stringify(out, null, 2));
await browser.close();
