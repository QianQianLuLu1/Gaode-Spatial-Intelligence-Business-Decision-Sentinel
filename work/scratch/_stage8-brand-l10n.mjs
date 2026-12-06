import fs from 'node:fs';
const patch = {
  en: {
    'brand.name': 'AMap Spatial Commercial Decision Sentinel',
    'app.title': 'AMap Spatial Commercial Decision Sentinel · Site selection / District resilience / Contingency'
  },
  fr: {
    'brand.name': 'Sentinelle commerciale spatiale AMap',
    'app.title': 'Sentinelle commerciale spatiale AMap · Implantation / Résilience du quartier / Continuité'
  },
  ru: {
    'brand.name': 'Пространственный коммерческий страж AMap',
    'app.title': 'Пространственный коммерческий страж AMap · Локация / Устойчивость района / План на ЧС'
  },
  es: {
    'brand.name': 'Centinela comercial espacial AMap',
    'app.title': 'Centinela comercial espacial AMap · Local / Resiliencia del distrito / Continuidad'
  },
  ar: {
    'brand.name': 'حارس القرار التجاري المكاني AMap',
    'app.title': 'حارس القرار التجاري المكاني AMap · اختيار الموقع / مرونة الحي / استمرارية التشغيل'
  }
};
for (const [lang, kv] of Object.entries(patch)) {
  const p = `src/locales/${lang}.json`;
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  Object.assign(j, kv);
  const sorted = {};
  for (const k of Object.keys(j).sort()) sorted[k] = j[k];
  fs.writeFileSync(p, JSON.stringify(sorted, null, 2) + '\n', 'utf8');
}
console.log('ok');
