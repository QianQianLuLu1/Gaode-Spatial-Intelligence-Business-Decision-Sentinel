import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const file = 'D:/项目/网站/高德/纤璐-城市气候风险哨兵/offline-preview/高德空间智能商业决策哨兵-离线预览.html';
const b = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const p = await b.newPage();
await p.goto(pathToFileURL(file).href);
await p.waitForFunction(() => document.documentElement.getAttribute('data-boot') === 'ready');
const out = await p.evaluate(() => {
  const s = document.querySelector('#langSelect');
  const r = s.getBoundingClientRect();
  const st = getComputedStyle(s);
  let e = s, anc = [];
  while (e && e !== document.body) { const cs = getComputedStyle(e); anc.push(e.tagName + '#' + (e.id || '') + ':' + cs.display + '/' + cs.visibility); e = e.parentElement; }
  return { w: r.width, h: r.height, top: r.top, vis: st.visibility, disp: st.display, anc };
});
console.log(JSON.stringify(out, null, 1));
await b.close();
