/* 阶段 8 收口：应急预案卡片的后缀文案（六语一次性落库，跑完即可删除） */
import { readFileSync, writeFileSync } from 'node:fs';

const VALUES = [
  '类灾种 · 最严 {{level}}',
  'hazards · worst {{level}}',
  'aléas · max {{level}}',
  'рисков · макс. {{level}}',
  'amenazas · máx. {{level}}',
  'مخاطر · الأشد {{level}}'
];

const LANGS = ['zh', 'en', 'fr', 'ru', 'es', 'ar'];
for (const lang of LANGS) {
  const file = 'src/locales/' + lang + '.json';
  const dict = JSON.parse(readFileSync(file, 'utf8'));
  dict['board.playbookSuffix'] = VALUES[LANGS.indexOf(lang)];
  writeFileSync(file, JSON.stringify(dict, null, 2) + '\n', 'utf8');
}
console.log('ok');
