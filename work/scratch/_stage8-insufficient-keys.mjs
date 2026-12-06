/* 阶段 8 收口：把界面与简报里的「证据不足」统一换成「覆盖不足」口径（六语一次性，跑完即可删除）
   仅替换自然语言词面，不改 assessment_status 的 'insufficient' 取值与契约字段。 */
import { readFileSync, writeFileSync } from 'node:fs';

const MAP = {
  zh: [['证据不足', '覆盖不足']],
  en: [['insufficient evidence', 'partial coverage'], ['Insufficient evidence', 'Partial coverage']],
  fr: [['preuves insuffisantes', 'couverture partielle'], ['Preuves insuffisantes', 'Couverture partielle']],
  ru: [['Недостаточно доказательств', 'Частичное покрытие'], ['недостаточно доказательств', 'частичное покрытие']],
  es: [['evidencia insuficiente', 'cobertura parcial'], ['Evidencia insuficiente', 'Cobertura parcial']],
  ar: [['أدلة غير كافية', 'تغطية جزئية']]
};

for (const [lang, rules] of Object.entries(MAP)) {
  const file = 'src/locales/' + lang + '.json';
  const dict = JSON.parse(readFileSync(file, 'utf8'));
  let hits = 0;
  for (const key of Object.keys(dict)) {
    if (typeof dict[key] !== 'string') continue;
    let v = dict[key];
    for (const [from, to] of rules) if (v.includes(from)) { v = v.split(from).join(to); hits += 1; }
    dict[key] = v;
  }
  writeFileSync(file, JSON.stringify(dict, null, 2) + '\n', 'utf8');
  console.log(lang, 'hits', hits);
}
