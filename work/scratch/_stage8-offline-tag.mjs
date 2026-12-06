import fs from 'node:fs';
const vals = {
  zh: '离线演示模式 · ', en: 'Offline demo · ', fr: 'Démo hors ligne · ',
  ru: 'Офлайн-демо · ', es: 'Demo sin conexión · ', ar: 'عرض دون اتصال · '
};
for (const [lang, val] of Object.entries(vals)) {
  const p = `src/locales/${lang}.json`;
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  j['ma.report.offlineTag'] = val;
  const sorted = {};
  for (const k of Object.keys(j).sort()) sorted[k] = j[k];
  fs.writeFileSync(p, JSON.stringify(sorted, null, 2) + '\n', 'utf8');
}
console.log('ok');
