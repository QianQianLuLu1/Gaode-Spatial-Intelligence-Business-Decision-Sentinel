import { chromium } from 'file:///D:/项目/网站/高德/纤璐-城市气候风险哨兵/work/gui/node_modules/playwright/index.mjs';
const BASE = 'http://127.0.0.1:8788';
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'zh-CN' });
const page = await ctx.newPage();
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.documentElement.getAttribute('data-boot') === 'ready', null, { timeout: 60000 });
await page.waitForTimeout(2000);
await page.click('#btnSettings'); await page.waitForTimeout(400);
await page.click('#tglGlass'); await page.waitForTimeout(500);
const info = await page.evaluate(() => {
  const el = document.querySelector('.panel');
  const cs = getComputedStyle(el);
  return {
    glass: document.documentElement.getAttribute('data-glass'),
    theme: document.documentElement.getAttribute('data-theme'),
    panelVar: JSON.stringify(cs.getPropertyValue('--panel')),
    bgColor: cs.backgroundColor, bgImage: cs.backgroundImage.slice(0, 80), blur: cs.backdropFilter,
    styleAttr: el.getAttribute('style'),
    bgPriority: cs.getPropertyPriority('background-color'),
  };
});
/* 手动再设一次属性，验证是否 CSS 规则本身有效 */
await page.evaluate(() => document.documentElement.setAttribute('data-glass', 'off'));
await page.waitForTimeout(300);
const manual = await page.evaluate(() => {
  const el = document.querySelector('.panel'); const cs = getComputedStyle(el);
  return { bgColor: cs.backgroundColor, bgImage: cs.backgroundImage.slice(0, 60), panelVar: JSON.stringify(cs.getPropertyValue('--panel')) };
});
/* 列出所有 .panel 的 background 相关规则 */
const rules = await page.evaluate(() => {
  const out = [];
  const walk = (list, media) => {
    for (const r of list) {
      if (r.media) { walk(r.cssRules, r.conditionText); continue; }
      if (r.cssRules && !r.selectorText) { walk(r.cssRules, media); continue; }
      if (!r.selectorText) continue;
      if (!/panel/.test(r.selectorText)) continue;
      if (!/background/.test(r.cssText)) continue;
      let hit = false;
      try { hit = document.querySelector('.panel').matches(r.selectorText); } catch { /* */ }
      out.push({ sel: r.selectorText, media, hit, bg: r.style.background, bgc: r.style.backgroundColor });
    }
  };
  for (const s of document.styleSheets) { try { walk(s.cssRules, ''); } catch { out.push({ err: 'sheet blocked' }); } }
  return out;
});
console.log(JSON.stringify({ info, manual, rules }, null, 2));
await browser.close();
