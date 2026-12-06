#!/usr/bin/env node
/* 第 8 阶段文案一次性落库：新增品牌/商业决策台键，改写 app / entry / hero / 规划器文案，
   并把界面口径里的「证据不足」统一改为「覆盖不足」（数据层 status 不变）。
   用途：避免 6 份 JSON 手改漂移；执行后可删除。 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LANGS = ['ar', 'zh', 'en', 'fr', 'ru', 'es'];

const BRAND_NOTE = {
  zh: '本作品名称含「高德」，仅用于参赛作品命名与品牌标识；非高德官方出品、非官方合作、非官方推荐，与高德及其关联方不存在隶属、授权或联名关系。地图数据与底图权利归高德及底图提供方所有。',
  en: 'The name contains “高德” solely as the entrant work’s title and brand mark. This work is not produced, endorsed or co-branded by Amap, and has no affiliation, licence or partnership with Amap or its affiliates. Map data and basemap rights belong to Amap and its basemap providers.',
  fr: 'Le nom contient « 高德 » uniquement comme titre et marque de l’œuvre candidate. Cette œuvre n’est ni produite, ni approuvée, ni co-signée par Amap, et n’a aucun lien d’affiliation, de licence ou de partenariat avec Amap ou ses sociétés affiliées. Les droits sur les données cartographiques et le fond de carte appartiennent à Amap et à ses fournisseurs de fond de carte.',
  ru: 'Название содержит «高德» исключительно как наименование и бренд конкурсной работы. Работа не создана, не одобрена и не выпущена совместно с Amap; она не связана с Amap и её аффилированными лицами отношениями подчинения, лицензии или партнёрства. Права на картографические данные и подложку принадлежат Amap и поставщикам подложки.',
  es: 'El nombre contiene «高德» únicamente como título y marca de la obra presentada. Esta obra no está producida, avalada ni cofirmada por Amap, y no mantiene afiliación, licencia ni asociación con Amap o sus filiales. Los derechos sobre los datos cartográficos y el mapa base pertenecen a Amap y a sus proveedores de mapa base.',
  ar: 'يحتوي الاسم على «高德» بوصفه عنوان العمل المشارك وعلامته فقط. هذا العمل ليس من إنتاج Amap ولا يحظى بتأييدها ولا بشراكة علامة معها، ولا توجد علاقة تبعية أو ترخيص أو شراكة مع Amap أو شركاتها التابعة. حقوق بيانات الخرائط والخريطة الأساسية مملوكة لـ Amap ولمزوّدي الخريطة الأساسية.',
};

const APP_DESC = {
  zh: '用高德的立体商业视图与地图数据，为候选门店给出选址分、商圈韧性和应急经营预案；每项结论都带来源、时间、数据模式与免责声明。参赛作品，非高德官方出品。',
  en: 'Using Amap’s 3D commercial view and map data, this work scores candidate stores, assesses trade-area resilience and drafts an emergency operating plan — every conclusion carries its source, time, data mode and disclaimer. Entrant work, not an official Amap product.',
  fr: 'À partir de la vue commerciale 3D et des données cartographiques d’Amap, cette œuvre note les sites candidats, évalue la résilience du bassin de clientèle et rédige un plan d’exploitation d’urgence — chaque conclusion porte sa source, son heure, son mode de données et sa clause de non-responsabilité. Œuvre de concours, non produite par Amap.',
  ru: 'На основе трёхмерного коммерческого вида и картографических данных Amap работа оценивает кандидатные точки, устойчивость торговой зоны и составляет план действий при ЧС — каждый вывод сопровождается источником, временем, режимом данных и дисклеймером. Конкурсная работа, не официальный продукт Amap.',
  es: 'A partir de la vista comercial 3D y los datos cartográficos de Amap, esta obra puntúa locales candidatos, evalúa la resiliencia del área comercial y redacta un plan de operación de emergencia; cada conclusión lleva fuente, hora, modo de datos y aviso legal. Obra de concurso, no un producto oficial de Amap.',
  ar: 'بالاعتماد على العرض التجاري ثلاثي الأبعاد وبيانات الخرائط من Amap، يقيّم هذا العمل المواقع المرشحة ومرونة منطقة التجارة ويضع خطة تشغيل للطوارئ؛ وكل نتيجة تحمل مصدرها ووقتها ونمط بياناتها وإخلاء المسؤولية. عمل مشارك في مسابقة، وليس منتجًا رسميًا من Amap.',
};

const VALUES = {
  'brand.name': { zh: '高德空间智能商业决策哨兵', en: '高德空间智能商业决策哨兵', fr: '高德空间智能商业决策哨兵', ru: '高德空间智能商业决策哨兵', es: '高德空间智能商业决策哨兵', ar: '高德空间智能商业决策哨兵' },
  'brand.sub': { zh: 'AMap Spatial Commercial Decision Sentinel', en: 'AMap Spatial Commercial Decision Sentinel', fr: 'Sentinelle commerciale spatiale AMap', ru: 'Пространственный коммерческий страж AMap', es: 'Centinela comercial espacial AMap', ar: 'حارس القرار التجاري المكاني AMap' },
  'brand.note': BRAND_NOTE,
  'board.title': { zh: '商业决策台', en: 'Commercial decision desk', fr: 'Tableau de décision commerciale', ru: 'Пульт коммерческих решений', es: 'Mesa de decisión comercial', ar: 'منصة القرار التجاري' },
  'board.lead': {
    zh: '选一个候选点，看它值不值得开：门店选址分、商圈韧性、应急经营预案，三项都带证据、来源、时间与数据模式。',
    en: 'Pick a candidate site and see whether it is worth opening: site selection score, trade-area resilience and an emergency operating plan — each with evidence, source, time and data mode.',
    fr: 'Choisissez un site candidat et voyez s’il vaut la peine d’ouvrir : note d’implantation, résilience du bassin de clientèle et plan d’exploitation d’urgence, chacun avec preuve, source, heure et mode de données.',
    ru: 'Выберите кандидатную точку и оцените, стоит ли открываться: балл локации, устойчивость торговой зоны и план действий при ЧС — каждый с доказательством, источником, временем и режимом данных.',
    es: 'Elija un local candidato y vea si vale la pena abrir: puntuación de ubicación, resiliencia del área comercial y plan de operación de emergencia, cada uno con evidencia, fuente, hora y modo de datos.',
    ar: 'اختر موقعًا مرشحًا لترى إن كان يستحق الافتتاح: درجة الموقع، ومرونة منطقة التجارة، وخطة تشغيل الطوارئ، وكل منها بمصدره ووقته ونمط بياناته.',
  },
  'board.empty': {
    zh: '选一个候选点开始研判，或直接点下方预设；结果会和证据一起出来。',
    en: 'Pick a candidate site to start, or choose a preset below — the result comes out with its evidence.',
    fr: 'Choisissez un site pour lancer l’évaluation, ou un préréglage ci-dessous ; le résultat sort avec ses preuves.',
    ru: 'Выберите точку, чтобы начать оценку, или预设 ниже — результат придёт вместе с доказательствами.',
    es: 'Elija un local para empezar, o use un preajuste abajo; el resultado llega con su evidencia.',
    ar: 'اختر موقعًا للبدء، أو استخدم أحد الإعدادات أدناه؛ وستظهر النتيجة مع أدلتها.',
  },
  'board.preset': { zh: '演示预设', en: 'Demo presets', fr: 'Préréglages de démo', ru: 'Демо-наборы', es: 'Preajustes de demo', ar: 'إعدادات العرض' },
  'board.compare': { zh: '长沙三选点对比', en: 'Changsha three-site comparison', fr: 'Comparaison de trois sites à Changsha', ru: 'Сравнение трёх точек в Чанша', es: 'Comparación de tres locales en Changsha', ar: 'مقارنة ثلاثة مواقع في تشانغشا' },
  'board.compareNote': {
    zh: '点位与枢纽坐标为高德实测；评分需逐点研判后生成，未研判的点位只显示坐标、来源与采集时间。',
    en: 'Site and hub coordinates are measured with Amap; scores appear per site after a run, and unassessed sites show only coordinates, source and capture time.',
    fr: 'Les coordonnées des sites et des pôles sont mesurées avec Amap ; les notes apparaissent site par site après évaluation, les sites non évalués n’affichent que coordonnées, source et heure de capture.',
    ru: 'Координаты точек и узлов измерены через Amap; баллы появляются по каждой точке после оценки, неоценённые точки показывают только координаты, источник и время съёмки.',
    es: 'Las coordenadas de locales y nodos están medidas con Amap; las notas aparecen por local tras evaluar, y los locales sin evaluar muestran solo coordenadas, fuente y hora de captura.',
    ar: 'إحداثيات المواقع والمحاور مقيسة عبر Amap؛ وتظهر الدرجات لكل موقع بعد التقييم، أما المواقع غير المقيّمة فتعرض الإحداثيات والمصدر ووقت الالتقاط فقط.',
  },
  'board.selection': { zh: '门店选址分', en: 'Site selection score', fr: 'Note d’implantation', ru: 'Балл локации', es: 'Puntuación de ubicación', ar: 'درجة الموقع' },
  'board.district': { zh: '商圈韧性', en: 'Trade-area resilience', fr: 'Résilience du bassin', ru: 'Устойчивость торговой зоны', es: 'Resiliencia del área comercial', ar: 'مرونة منطقة التجارة' },
  'board.playbook': { zh: '应急经营预案', en: 'Emergency operating plan', fr: 'Plan d’exploitation d’urgence', ru: 'План действий при ЧС', es: 'Plan de operación de emergencia', ar: 'خطة تشغيل الطوارئ' },
  'board.hint.selection': {
    zh: '客流密度、同业竞争、可达性、需求匹配与气候韧性的加权结果。',
    en: 'Weighted result of footfall, competition, accessibility, demand fit and climate resilience.',
    fr: 'Résultat pondéré du flux piéton, de la concurrence, de l’accessibilité, de l’adéquation de la demande et de la résilience climatique.',
    ru: 'Взвешенный результат по потоку людей, конкуренции, доступности, соответствию спроса и климатической устойчивости.',
    es: 'Resultado ponderado de afluencia, competencia, accesibilidad, ajuste de demanda y resiliencia climática.',
    ar: 'نتيجة مرجّحة لكثافة الحركة والمنافسة وسهولة الوصول وملاءمة الطلب والمرونة المناخية.',
  },
  'board.hint.district': {
    zh: '冗余、应急服务、公共交通与替代供给四个维度，最弱一环决定等级。',
    en: 'Redundancy, emergency services, transit and substitute supply — the weakest link sets the grade.',
    fr: 'Redondance, services d’urgence, transports et offre de substitution : le maillon faible fixe la note.',
    ru: 'Резервирование, экстренные службы, транспорт и альтернативное предложение — оценку задаёт слабейшее звено.',
    es: 'Redundancia, servicios de emergencia, transporte y oferta sustitutiva: el eslabón más débil fija la nota.',
    ar: 'التعدد والخدمات الطارئة والنقل والبدائل الأربعة؛ والحلقة الأضعف تحدد التقدير.',
  },
  'board.hint.playbook': {
    zh: '按已评级灾种生成开业前、营业中与停业后的动作清单。',
    en: 'Pre-opening, in-operation and post-closure actions generated from rated hazards.',
    fr: 'Actions avant ouverture, en exploitation et après fermeture, générées à partir des aléas notés.',
    ru: 'Действия до открытия, в работе и после закрытия — по оценённым опасностям.',
    es: 'Acciones antes de abrir, en operación y tras el cierre, según los peligros evaluados.',
    ar: 'إجراءات قبل الافتتاح وأثناء التشغيل وبعد الإغلاق، مولّدة من المخاطر المقيّمة.',
  },
  'board.run': { zh: '研判此点', en: 'Assess this site', fr: 'Évaluer ce site', ru: 'Оценить точку', es: 'Evaluar este local', ar: 'قيّم هذا الموقع' },
  'board.rerun': { zh: '重新研判', en: 'Re-assess', fr: 'Réévaluer', ru: 'Оценить заново', es: 'Reevaluar', ar: 'أعد التقييم' },
  'board.coverage': {
    zh: '覆盖 {{p}}%｜按已覆盖维度给出参考',
    en: 'Coverage {{p}}%｜reference from covered dimensions',
    fr: 'Couverture {{p}} %｜référence sur les dimensions couvertes',
    ru: 'Покрытие {{p}}%｜ориентир по охваченным измерениям',
    es: 'Cobertura {{p}} %｜referencia según dimensiones cubiertas',
    ar: 'التغطية {{p}}%｜مرجع وفق الأبعاد المشمولة',
  },
  'board.suggest': { zh: '建议选点', en: 'Suggested site', fr: 'Site suggéré', ru: 'Предлагаемая точка', es: 'Local sugerido', ar: 'موقع مقترح' },
  'board.evidence': {
    zh: '来源 {{source}} · 采集 {{as_of}} · 数据模式 {{mode}} · 本项目自算',
    en: 'Source {{source}} · captured {{as_of}} · mode {{mode}} · computed by this project',
    fr: 'Source {{source}} · capturé {{as_of}} · mode {{mode}} · calculé par ce projet',
    ru: 'Источник {{source}} · съёмка {{as_of}} · режим {{mode}} · расчёт этого проекта',
    es: 'Fuente {{source}} · capturado {{as_of}} · modo {{mode}} · cálculo de este proyecto',
    ar: 'المصدر {{source}} · الالتقاط {{as_of}} · النمط {{mode}} · حساب هذا المشروع',
  },
  'entry.featuredSub': { zh: '标杆城市', en: 'Benchmark cities', fr: 'Villes de référence', ru: 'Эталонные города', es: 'Ciudades de referencia', ar: 'مدن مرجعية' },
  'board.resilience': {
    zh: '经营韧性子视图（原气候风险研判）',
    en: 'Operating resilience (formerly climate risk)',
    fr: 'Résilience d’exploitation (ex-risque climatique)',
    ru: 'Устойчивость бизнеса (ранее климатический риск)',
    es: 'Resiliencia operativa (antes riesgo climático)',
    ar: 'مرونة التشغيل (كان مخاطر المناخ)',
  },
  'board.sdg': {
    zh: 'SDG 13 气候行动 · 商业智能体研判 × 高德地图数据 × 可验证简报',
    en: 'SDG 13 climate action · business agent × Amap map data × verifiable brief',
    fr: 'ODD 13 action climatique · agent commercial × données Amap × brief vérifiable',
    ru: 'ЦУР 13 климатические действия · коммерческий агент × данные Amap × проверяемая сводка',
    es: 'ODS 13 acción climática · agente comercial × datos Amap × informe verificable',
    ar: 'الهدف 13 العمل المناخي · وكيل تجاري × بيانات Amap × موجز قابل للتحقق',
  },
  'entry.capitalsSub': { zh: '全球对标', en: 'Global benchmarking', fr: 'Benchmark mondial', ru: 'Глобальное сопоставление', es: 'Referencia global', ar: 'مقارنة عالمية' },
  'entry.chinaSub': { zh: '中国商业网络', en: 'China commercial network', fr: 'Réseau commercial chinois', ru: 'Коммерческая сеть Китая', es: 'Red comercial de China', ar: 'الشبكة التجارية الصينية' },
  'app.title': {
    zh: '高德空间智能商业决策哨兵 · 门店选址 / 商圈韧性 / 应急经营',
    en: '高德空间智能商业决策哨兵 · AMap Spatial Commercial Decision Sentinel',
    fr: '高德空间智能商业决策哨兵 · Sentinelle commerciale spatiale AMap',
    ru: '高德空间智能商业决策哨兵 · Пространственный коммерческий страж AMap',
    es: '高德空间智能商业决策哨兵 · Centinela comercial espacial AMap',
    ar: '高德空间智能商业决策哨兵 · حارس القرار التجاري المكاني AMap',
  },
  'app.description': APP_DESC,
  'hero.cta': {
    zh: '开始商业演示 · 长沙五一广场',
    en: 'Start commercial demo · Wuyi Square, Changsha',
    fr: 'Lancer la démo commerciale · place Wuyi, Changsha',
    ru: 'Начать коммерческую демонстрацию · площадь Уи, Чанша',
    es: 'Iniciar demo comercial · Plaza Wuyi, Changsha',
    ar: 'ابدأ العرض التجاري · ساحة ووي، تشانغشا',
  },
  'ma.log.autoDegrade': {
    zh: '在线数据不可达：本轮自动切换为演示样例（模拟数据，非当前观测）',
    en: 'Live data unreachable: this run switched to demo samples (simulated data, not a current observation)',
    fr: 'Données en ligne inaccessibles : cette exécution est passée aux échantillons de démo (données simulées, non une observation actuelle)',
    ru: 'Онлайн-данные недоступны: этот прогон переключён на демонстрационные образцы (смоделированные данные, не текущее наблюдение)',
    es: 'Datos en línea inaccesibles: esta ejecución pasó a muestras de demo (datos simulados, no una observación actual)',
    ar: 'بيانات الإنترنت غير متاحة: تحوّل هذا التشغيل إلى عينات العرض (بيانات محاكاة وليست مشاهدة حالية).',
  },
};

/* 界面口径：把「证据不足 / insufficient evidence」统一改为「覆盖不足 / partial coverage」，
   数据层 status、阈值与 missing_weight 一律不动。 */
const REPLACE = {
  zh: [[/证据不足/g, '覆盖不足']],
  en: [
    [/insufficient evidence/gi, 'partial coverage'],
    [/evidence insufficient/gi, 'partial coverage'],
    [/insufficient or unreachable evidence/gi, 'coverage gaps or unreachable sources'],
  ],
  fr: [[/preuves insuffisantes/gi, 'couverture partielle']],
  ru: [
    [/Недостаточно доказательств/g, 'Частичное покрытие'],
    [/Недостаток доказательств/g, 'Пробелы покрытия'],
    [/недостаточно доказательств/gi, 'покрытие частичное'],
  ],
  es: [[/evidencia insuficiente/gi, 'cobertura parcial']],
  ar: [
    [/أدلة غير كافية/g, 'تغطية جزئية'],
    [/الأدلة غير كافية/g, 'التغطية جزئية'],
    [/نقص الأدلة/g, 'فجوات التغطية'],
  ],
};

/* 规划器：城市范围扩展到中国全境与全球首都，并给出三个默认商业问法；工具清单与 JSON 键不动 */
const PLANNER = {
  zh: {
    from: '城市限定八城：北京beijing/东京tokyo/新加坡singapore/巴黎paris/伦敦london/纽约newyork/里约rio/悉尼sydney；',
    to: '城市可为精选八城（北京beijing/东京tokyo/新加坡singapore/巴黎paris/伦敦london/纽约newyork/里约rio/悉尼sydney）、中国全境 34 个省级中心（如长沙changsha）或全球首都；',
  },
  en: {
    from: 'Cities are limited to eight: Beijing beijing / Tokyo tokyo / Singapore singapore / Paris paris / London london / New York newyork / Rio rio / Sydney sydney.',
    to: 'Cities may be any of the eight benchmark cities (Beijing beijing / Tokyo tokyo / Singapore singapore / Paris paris / London london / New York newyork / Rio rio / Sydney sydney), the 34 provincial-level centres of China (e.g. Changsha changsha) or world capitals.',
  },
};
const PLANNER_TAIL = {
  zh: '默认问法为商业决策问题：门店选址对比（如长沙五一广场 / 洋湖 / 梅溪湖）、商圈韧性、应急经营预案。',
  en: 'Default questions are commercial: compare candidate store sites (e.g. Wuyi Square / Yanghu / Meixihu in Changsha), trade-area resilience, emergency operating plan.',
};

for (const lang of LANGS) {
  const file = path.join(ROOT, 'src', 'locales', lang + '.json');
  const data = JSON.parse(readFileSync(file, 'utf8'));
  for (const [key, byLang] of Object.entries(VALUES)) {
    if (byLang[lang] == null) throw new Error(`${lang}: 缺少 ${key} 的译文`);
    data[key] = byLang[lang];
  }
  for (const [key, value] of Object.entries(data)) {
    let next = value;
    for (const [re, to] of REPLACE[lang] || []) next = next.replace(re, to);
    data[key] = next;
  }
  const planner = PLANNER[lang];
  if (planner) {
    const key = 'prompt.ma.planner';
    if (data[key].includes(planner.to)) {
      if (!data[key].includes(PLANNER_TAIL[lang])) data[key] += PLANNER_TAIL[lang];
    } else if (data[key].includes(planner.from)) {
      data[key] = data[key].replace(planner.from, planner.to) + PLANNER_TAIL[lang];
    } else {
      throw new Error(`${lang}: planner 文案未命中锚点`);
    }
  }
  if (lang === 'en' && !data['prompt.ma.planner'].includes('business operations sentinel')) throw new Error('en planner 角色名缺失');
  const sorted = {};
  for (const key of Object.keys(data).sort()) sorted[key] = data[key];
  writeFileSync(file, JSON.stringify(sorted, null, 2) + '\n', 'utf8');
  console.log(`[stage8-locales] ${lang}: ${Object.keys(sorted).length} 键`);
}
