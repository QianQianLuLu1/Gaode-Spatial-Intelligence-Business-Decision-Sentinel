/* 阶段 8 收口：商业决策台与预设计划所需的展示键（六语一次性落库，跑完即可删除） */
import { readFileSync, writeFileSync } from 'node:fs';

const KEYS = {
  'board.sourceLocal': ['本地档案', 'Local archive', 'Archive locale', 'Локальный архив', 'Archivo local', 'أرشيف محلي'],
  'board.timeUnknown': ['时间待核实', 'time to verify', 'heure à vérifier', 'время уточняется', 'hora por verificar', 'الوقت قيد التحقق'],
  'board.coverShort': ['覆盖 {{p}}%', '{{p}}% covered', '{{p}}% couvert', 'покрытие {{p}}%', '{{p}}% cubierto', 'تغطية {{p}}%'],
  'board.playbookCount': ['{{n}} 类灾种 · 最严 {{level}}', '{{n}} hazards · worst {{level}}', '{{n}} aléas · max {{level}}', 'рисков: {{n}} · макс. {{level}}', '{{n}} amenazas · máx. {{level}}', '{{n}} مخاطر · الأشد {{level}}'],
  'board.capturedAt': ['采集 {{t}}', 'captured {{t}}', 'relevé {{t}}', 'снято {{t}}', 'captado {{t}}', 'تم الالتقاط {{t}}'],
  'board.hub': ['枢纽 {{name}}', 'hub {{name}}', 'pôle {{name}}', 'узел {{name}}', 'nodo {{name}}', 'محور {{name}}'],
  'board.siteScore': ['{{score}} 分', 'score {{score}}', 'note {{score}}', '{{score}} балл(ов)', '{{score}} puntos', '{{score}} نقطة'],
  'board.compareCount': ['{{done}}/{{all}} 已研判', '{{done}}/{{all}} assessed', '{{done}}/{{all}} évalués', 'оценено {{done}}/{{all}}', '{{done}}/{{all}} evaluados', 'تم تقييم {{done}}/{{all}}'],
  'board.presetSite': ['{{city}}·{{name}}', '{{city}} · {{name}}', '{{city}} · {{name}}', '{{city}} · {{name}}', '{{city}} · {{name}}', '{{city}} · {{name}}'],
  'board.presetCity': ['长沙', 'Changsha', 'Changsha', 'Чанша', 'Changsha', 'تشانغشا'],
  'board.modeSample': ['演示样例（模拟数据）', 'demo sample (simulated data)', 'échantillon démo (données simulées)', 'демо-набор (смоделированные данные)', 'muestra demo (datos simulados)', 'عينة تجريبية (بيانات محاكاة)'],
  'board.runQuery': [
    '研判{{site}}的门店选址分、商圈韧性与应急经营预案',
    'Assess site score, district resilience and operating playbook for {{site}}',
    'Évaluer score d\'implantation, résilience du quartier et plan d\'exploitation pour {{site}}',
    'Оценить балл локации, устойчивость района и план действий для {{site}}',
    'Evaluar puntuación de ubicación, resiliencia del distrito y plan operativo para {{site}}',
    'قيّم درجة الموقع ومرونة النطاق وخطة التشغيل لـ {{site}}'
  ],
  'ma.why.geo': ['空间锚点', 'spatial anchor', 'ancre spatiale', 'пространственный якорь', 'ancla espacial', 'مرتكز مكاني'],
  'ma.why.heat': ['高温阈值', 'heat threshold', 'seuil de chaleur', 'порог жары', 'umbral de calor', 'عتبة الحرارة'],
  'ma.why.air': ['空气质量', 'air quality', 'qualité de l\'air', 'качество воздуха', 'calidad del aire', 'جودة الهواء'],
  'ma.why.flood': ['洪涝径流', 'flood runoff', 'ruissellement', 'паводковый сток', 'escorrentía', 'جريان الفيضان'],
  'ma.why.quakes': ['近期地震', 'recent quakes', 'séismes récents', 'недавние землетрясения', 'sismos recientes', 'زلازل حديثة'],
  'ma.why.fire': ['野火热点', 'wildfire hotspots', 'foyers de feu', 'очаги пожаров', 'focos de incendio', 'بؤر حرائق'],
  'ma.why.disasters': ['多灾种预警', 'multi-hazard alerts', 'alertes multi-aléas', 'мультирисковые оповещения', 'alertas multirriesgo', 'تنبيهات متعددة المخاطر'],
  'ma.why.sdg': ['SDG 背景', 'SDG context', 'contexte ODD', 'контекст ЦУР', 'contexto ODS', 'سياق أهداف التنمية']
};

const LANGS = ['zh', 'en', 'fr', 'ru', 'es', 'ar'];
const queue = [];
for (const [key, values] of Object.entries(KEYS)) {
  LANGS.forEach((lang, i) => queue.push({ lang, key, value: values[i] }));
}

for (const lang of LANGS) {
  const file = 'src/locales/' + lang + '.json';
  const dict = JSON.parse(readFileSync(file, 'utf8'));
  for (const item of queue) if (item.lang === lang) dict[item.key] = item.value;
  writeFileSync(file, JSON.stringify(dict, null, 2) + '\n', 'utf8');
}
console.log('written', queue.length, 'entries across', LANGS.length, 'languages');
