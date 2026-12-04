import { chromium } from 'file:///D:/项目/网站/高德/纤璐-城市气候风险哨兵/work/gui/node_modules/playwright/index.mjs';
const BASE = 'http://127.0.0.1:8788';
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'zh-CN' });
const page = await ctx.newPage();
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.documentElement.getAttribute('data-boot') === 'ready', null, { timeout: 60000 });
await page.waitForTimeout(2000);
await page.click('#btnSettings'); await page.waitForTimeout(500);
await page.click('#tglGlass');
const seq = [];
for (const ms of [200, 600, 1200, 2500, 5000]) {
  await page.waitForTimeout(ms - (seq.at(-1)?.ms || 0));
  seq.push(await page.evaluate((ms) => {
    const el = document.querySelector('.panel'); const cs = getComputedStyle(el);
    return { ms, glass: document.documentElement.getAttribute('data-glass'), theme: document.documentElement.getAttribute('data-theme'), bg: cs.backgroundColor, img: cs.backgroundImage.slice(0, 30), blur: cs.backdropFilter };
  }, ms));
}
console.log(JSON.stringify(seq, null, 2));
await browser.close();
