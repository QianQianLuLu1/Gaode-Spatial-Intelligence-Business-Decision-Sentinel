/* 阶段 8 收口：城市展签的商业读数与辅助信息折叠（六语一次性落库，跑完即可删除） */
import { readFileSync, writeFileSync } from 'node:fs';

const KEYS = {
  'detail.biz': ['商业读数', 'Business readout', 'Lecture commerciale', 'Бизнес-показатели', 'Lectura comercial', 'قراءة تجارية'],
  'detail.bizHint': [
    '暂无该城点位研判：在首页决策台点长沙预设或向智能体提问即可生成。',
    'No assessment for this city yet: pick a Changsha preset on the home board or ask the agent.',
    'Aucune évaluation pour cette ville : choisissez un site de Changsha sur le tableau d\'accueil ou interrogez l\'agent.',
    'Оценки по этому городу пока нет: выберите точку в Чанше на главной панели или спросите агента.',
    'Aún no hay evaluación de esta ciudad: elige un punto de Changsha en el panel de inicio o pregunta al agente.',
    'لا يوجد تقييم لهذه المدينة بعد: اختر موقعًا من تشانغشا في لوحة البداية أو اسأل الوكيل.'
  ],
  'detail.planCount': ['{{n}} 类', '{{n}} hazards', '{{n}} aléas', 'рисков: {{n}}', '{{n}} amenazas', '{{n}} مخاطر'],
  'detail.aux': ['实时天气与汇率（辅助信息）', 'Live weather & rates (supporting info)', 'Météo et taux en direct (info complémentaire)', 'Погода и курсы (справочно)', 'Clima y tipos en vivo (información auxiliar)', 'الطقس والأسعار المباشرة (معلومات مساندة)']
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
