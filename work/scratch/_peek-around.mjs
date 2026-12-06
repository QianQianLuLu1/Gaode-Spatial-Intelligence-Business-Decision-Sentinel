import fs from 'node:fs';
const m = JSON.parse(fs.readFileSync('data/samples/amap/manifest.json','utf8'));
const hit = m.entries ? m.entries.filter(e=>e.tool==='maps_around_search') : (m.samples||[]).filter(e=>e.tool==='maps_around_search');
console.log(JSON.stringify(hit.slice(0,2), null, 1).slice(0, 900));
