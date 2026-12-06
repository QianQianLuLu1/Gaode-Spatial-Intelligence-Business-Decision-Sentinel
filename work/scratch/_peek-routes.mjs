import { readFileSync } from 'node:fs';
const m = JSON.parse(readFileSync('data/samples/manifest.json', 'utf8'));
const arr = m.routes;
const hits = arr.filter((x) => Number(x.lat) === 28.2282 || (x.lat >= 28 && x.lat <= 28.3 && x.lon > 112));
console.log('hits', hits.length);
for (const h of hits) console.log(h.host + h.path, h.file);
