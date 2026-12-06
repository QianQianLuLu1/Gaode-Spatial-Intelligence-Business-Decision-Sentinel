import { readFileSync } from 'node:fs';
const r = JSON.parse(readFileSync('work/gui-results.json', 'utf8'));
const arr = r.tests || r.cases || r.results || [];
const f = arr.find((x) => x && x.id === 'P-005');
console.log(JSON.stringify(f, null, 1).slice(0, 3000));
console.log('keys', Object.keys(r));
