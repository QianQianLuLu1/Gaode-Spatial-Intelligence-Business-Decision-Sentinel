import { readFileSync } from 'node:fs';
const s = readFileSync('index.html', 'utf8');
const re = /<script id="(data-cities|data-amap-demo)"[^>]*>([\s\S]*?)<\/script>/g;
let m;
while ((m = re.exec(s))) {
  try {
    const j = JSON.parse(m[2]);
    console.log(m[1], 'OK', j.exhibition ? j.exhibition.title : 'sites ' + j.sites.length);
  } catch (e) { console.log(m[1], 'BAD', e.message); }
}
