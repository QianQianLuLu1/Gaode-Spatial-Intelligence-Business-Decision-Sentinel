import fs from 'node:fs';

const fix = {
  ru: ['City Climate Risk Sentinel', 'Пространственный коммерческий страж AMap'],
  es: ['City Climate Risk Sentinel', 'Centinela comercial espacial AMap'],
  ar: ['City Climate Risk Sentinel', 'حارس القرار التجاري المكاني AMap']
};
for (const [lang, [from, to]] of Object.entries(fix)) {
  const p = `src/locales/${lang}.json`;
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  for (const k of Object.keys(j)) {
    if (typeof j[k] === 'string' && j[k].includes(from)) j[k] = j[k].split(from).join(to);
  }
  const sorted = {};
  for (const k of Object.keys(j).sort()) sorted[k] = j[k];
  fs.writeFileSync(p, JSON.stringify(sorted, null, 2) + '\n', 'utf8');
}
console.log('ok');
