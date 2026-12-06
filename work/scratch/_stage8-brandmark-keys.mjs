/* 阶段 8 收口：顶栏品牌位所需的署名与商标声明键（六语一次性落库，跑完即可删除） */
import { readFileSync, writeFileSync } from 'node:fs';

const KEYS = {
  'brand.mark': ['AMap', 'AMap', 'AMap', 'AMap', 'AMap', 'AMap'],
  'brand.markAria': ['AMap 参赛作品', 'AMap contest entry', 'Participation AMap', 'Заявка AMap', 'Participación AMap', 'مشاركة AMap'],
  'brand.markTitle': [
    'AMap 参赛作品，非高德官方出品',
    'An AMap contest entry — not an official AutoNavi product',
    'Participation au concours AMap — pas un produit officiel AutoNavi',
    'Работа на конкурс AMap — не официальный продукт AutoNavi',
    'Participación en el concurso AMap — no es un producto oficial de AutoNavi',
    'مشاركة في مسابقة Amap — ليست منتجًا رسميًا من AutoNavi'
  ]
};

const LANGS = ['zh', 'en', 'fr', 'ru', 'es', 'ar'];
for (const lang of LANGS) {
  const file = 'src/locales/' + lang + '.json';
  const dict = JSON.parse(readFileSync(file, 'utf8'));
  const i = LANGS.indexOf(lang);
  for (const [k, v] of Object.entries(KEYS)) dict[k] = v[i];
  writeFileSync(file, JSON.stringify(dict, null, 2) + '\n', 'utf8');
}
console.log('ok');
