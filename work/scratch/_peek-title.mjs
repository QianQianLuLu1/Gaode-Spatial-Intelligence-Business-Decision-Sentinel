import { readFileSync } from 'node:fs';
const file = 'offline-preview/高德空间智能商业决策哨兵-离线预览.html';
const s = readFileSync(file, 'utf8');
const m = s.match(/window\.__I18N_PREVIEW_OVERRIDES__ = ([\s\S]*?);<\/script>/);
const j = JSON.parse(m[1]);
for (const l of Object.keys(j)) console.log(l, JSON.stringify(j[l]['app.title'] || ''));
