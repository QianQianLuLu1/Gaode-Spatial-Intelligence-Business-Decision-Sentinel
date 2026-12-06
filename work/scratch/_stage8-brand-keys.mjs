/* 阶段 8 收口：把语言包里的旧品牌名与芯片问法统一改为商业口径（一次性，跑完即可删除） */
import { readFileSync, writeFileSync } from 'node:fs';

const RULES = {
  zh: [
    ['城市气候风险哨兵', '高德空间智能商业决策哨兵'],
    ['气候风险透镜', '商业机会透镜'],
    ['气候风险档案', '商业研判档案'],
    ['气候风险视角', '商业机会视角'],
    ['说明证据缺口', '说明数据覆盖范围与来源']
  ],
  en: [
    ['City Climate Risk Sentinel', 'AMap Spatial Commercial Decision Sentinel'],
    ['Climate Risk Lens', 'Commercial Opportunity Lens'],
    ['Climate risk archive', 'Commercial assessment archive']
  ],
  fr: [
    ['Sentinelle du risque climatique urbain', 'Sentinelle de décision commerciale spatiale Amap'],
    ['Regard sur le risque climatique', 'Regard sur l\'opportunité commerciale'],
    ['Archive des risques climatiques', 'Archive des évaluations commerciales']
  ],
  ru: [
    ['«Городской страж климатических рисков»', '«Пространственный коммерческий страж Amap»'],
    ['Городской страж климатических рисков', 'Пространственный коммерческий страж Amap'],
    ['Климатические риски', 'Коммерческие возможности'],
    ['Архив климатических рисков', 'Архив коммерческих оценок']
  ],
  es: [
    ['Centinela del riesgo climático urbano', 'Centinela comercial espacial Amap'],
    ['Una mirada al riesgo climático', 'Una mirada a la oportunidad comercial'],
    ['Archivo de riesgos climáticos', 'Archivo de evaluaciones comerciales']
  ],
  ar: [
    ['حارس مخاطر المناخ الحضري', 'حارس القرار التجاري المكاني Amap'],
    ['عدسة المخاطر المناخية', 'عدسة الفرص التجارية'],
    ['أرشيف مخاطر المناخ', 'أرشيف التقييمات التجارية']
  ]
};

const CHIP = {
  zh: '看{{city}}这个点值不值得开：选址分、商圈韧性、应急预案',
  en: 'Assess whether {{city}} is worth opening: site score, district resilience, playbook',
  fr: 'Évaluer si {{city}} vaut l\'ouverture : score d\'implantation, résilience, plan d\'exploitation',
  ru: 'Стоит ли открываться в {{city}}: балл локации, устойчивость района, план действий',
  es: '¿Conviene abrir en {{city}}? Puntuación de ubicación, resiliencia y plan operativo',
  ar: 'هل يستحق الفتح في {{city}}؟ درجة الموقع ومرونة النطاق وخطة التشغيل'
};

for (const [lang, rules] of Object.entries(RULES)) {
  const file = 'src/locales/' + lang + '.json';
  const dict = JSON.parse(readFileSync(file, 'utf8'));
  let hits = 0;
  for (const key of Object.keys(dict)) {
    if (typeof dict[key] !== 'string') continue;
    let v = dict[key];
    for (const [from, to] of rules) if (v.includes(from)) { v = v.split(from).join(to); hits += 1; }
    dict[key] = v;
  }
  dict['ma.chip.query'] = CHIP[lang];
  writeFileSync(file, JSON.stringify(dict, null, 2) + '\n', 'utf8');
  console.log(lang, 'replacements', hits);
}
