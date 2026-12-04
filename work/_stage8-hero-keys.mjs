/* 阶段 8 收口：首页展厅主文案与信标说明改为商业口径（六语一次性落库，跑完即可删除） */
import { readFileSync, writeFileSync } from 'node:fs';

const KEYS = {
  'exhibition.title': [
    '高德空间智能商业决策哨兵',
    'AMap Spatial Commercial Decision Sentinel',
    'Sentinelle de décision commerciale spatiale Amap',
    'Пространственный коммерческий страж Amap',
    'Centinela comercial espacial Amap',
    'حارس القرار التجاري المكاني Amap'
  ],
  'exhibition.subtitle': [
    '长沙三选点 · 门店选址分 / 商圈韧性 / 应急经营预案',
    'Three Changsha sites · site score / district resilience / operating playbook',
    'Trois sites à Changsha · score d\'implantation / résilience du quartier / plan d\'exploitation',
    'Три точки в Чанше · балл локации / устойчивость района / план действий',
    'Tres puntos de Changsha · puntuación / resiliencia / plan operativo',
    'ثلاثة مواقع في تشانغشا · درجة الموقع / مرونة النطاق / خطة التشغيل'
  ],
  'exhibition.intro': [
    '同一份空间数据，三种经营判断：值不值得开、扛不扛得住、出事怎么运营。',
    'One map, three operating calls: whether to open, whether it holds, how to trade through a shock.',
    'Une même carte, trois jugements d\'exploitation : ouvrir ou non, tenir ou non, comment continuer après un choc.',
    'Одна карта — три деловых решения: открывать ли, выдержит ли, как работать при сбое.',
    'Un mismo mapa, tres decisiones: si conviene abrir, si aguanta, cómo operar ante una crisis.',
    'خريطة واحدة، ثلاثة أحكام تجارية: هل تفتح، وهل تصمد، وكيف تشغّل عند الصدمة.'
  ],
  'hero.note': [
    '彩色信标表示已有商业研判档案（颜色＋形状＋文字编码）。演示会调用真实高德与开放数据接口；不可达时切换到明确标注的样例——不静默伪造。',
    'Colored beacons mark existing commercial assessments (color + shape + text). The demo calls live AMap and open-data endpoints; if unreachable it switches to clearly labeled samples — never silently fabricated.',
    'Les repères colorés signalent les évaluations commerciales existantes (couleur + forme + texte). La démo appelle les services Amap et les données ouvertes en direct ; en cas d\'indisponibilité, elle bascule sur des échantillons explicitement étiquetés — jamais de fabrication silencieuse.',
    'Цветные маркеры — сохранённые коммерческие оценки (код цветом, формой и текстом). Демо обращается к реальным API Amap и открытым данным; при недоступности переключается на явно помеченные образцы — без тихой подделки.',
    'Las balizas de color indican evaluaciones comerciales existentes (codificación por color, forma y texto). La demo llama a las API de Amap y a datos abiertos; si no están disponibles, cambia a muestras etiquetadas — nunca fabricación silenciosa.',
    'المنارات الملوّنة تشير إلى تقييمات تجارية محفوظة (ترميز باللون والشكل والنص). يستدعي العرض واجهات Amap والبيانات المفتوحة فعليًا؛ وعند تعذّر الوصول يتحوّل إلى عينات موسومة بوضوح — دون تلفيق صامت.'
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
