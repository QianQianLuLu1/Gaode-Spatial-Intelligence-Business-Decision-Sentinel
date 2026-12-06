import fs from 'node:fs';

let s = fs.readFileSync('index.html', 'utf8');
const before = s;
s = s.split("'{{base}}。商业研判档案：{{risk}}{{basis}}'").join("'{{base}}商业研判档案：{{risk}}{{basis}}'");
if (s !== before) fs.writeFileSync('index.html', s, 'utf8');

for (const l of ['zh', 'en', 'fr', 'ru', 'es', 'ar']) {
  const p = `src/locales/${l}.json`;
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (typeof j['ma.beacon.aria'] === 'string' && j['ma.beacon.aria'].includes('{{base}}。')) {
    j['ma.beacon.aria'] = j['ma.beacon.aria'].split('{{base}}。').join('{{base}}');
    const sorted = {};
    for (const k of Object.keys(j).sort()) sorted[k] = j[k];
    fs.writeFileSync(p, JSON.stringify(sorted, null, 2) + '\n', 'utf8');
  }
}
console.log('ok');
