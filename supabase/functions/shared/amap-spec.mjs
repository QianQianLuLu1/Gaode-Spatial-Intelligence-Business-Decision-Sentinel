/* 高德 MCP 能力注册表与参数校验（Node / Deno / 单文件预览共用）。
   单一事实源：工具白名单、分组、参数取值域、样例覆盖规格都在这里，禁止在 serve.mjs / index.html /
   build-standalone.mjs 各写一份。工厂形式（createAmapSpec）是为了预览构建可用 toString() 内联，
   因此函数体必须自包含、不引用模块级变量，也不使用 Node/Deno 专有 API。

   ⚠ 白名单 = 2026-12-01 用真实环境 Key 调 `tools/list` 实测冻结的 15 项**精确名称**与入参字段
   （官方概述：12 大核心数据 + 专属地图/导航/打车唤端）。不设 maps_schema_* 通配，未登记名称一律 403。
   上游改字段时先改这里，再跑 node work/check-amap.mjs --spec。 */

export const AMAP_DISCLAIMER = '高德地图数据来自第三方服务，坐标为 GCJ-02，仅供参考，不构成官方结论或防灾指令。';

/* 必录清单（构建与离线校验的硬要求）：12 项核心能力 */
export const AMAP_REQUIRED = [
  { tool: 'maps_geo', args: { address: '天安门', city: '北京' } },
  { tool: 'maps_regeocode', args: { location: '116.397428,39.90923' } },
  { tool: 'maps_ip_location', args: { ip: '220.181.38.148' } },
  { tool: 'maps_weather', args: { city: '北京' } },
  { tool: 'maps_direction_bicycling', args: { origin: '116.397428,39.90923', destination: '116.427281,39.903719' } },
  { tool: 'maps_direction_walking', args: { origin: '116.397428,39.90923', destination: '116.427281,39.903719' } },
  { tool: 'maps_direction_driving', args: { origin: '116.397428,39.90923', destination: '116.427281,39.903719' } },
  { tool: 'maps_direction_transit_integrated', args: { origin: '116.397428,39.90923', destination: '116.427281,39.903719', city: '北京', cityd: '北京' } },
  { tool: 'maps_distance', args: { origins: '116.397428,39.90923', destination: '116.427281,39.903719' } },
  { tool: 'maps_text_search', args: { keywords: '咖啡', city: '北京' } },
  { tool: 'maps_around_search', args: { keywords: '咖啡', location: '116.397428,39.90923', radius: '1000' } },
  { tool: 'maps_search_detail', args: null }, /* null = 有任意一条样例即可（id 依赖上游返回） */
];

/* 唤端三能力：官方 hosted endpoint 专属，实测存在；样例为 best-effort，不计入必录硬要求 */
export const AMAP_OPTIONAL = [
  { tool: 'maps_schema_navi', args: { lon: '116.427281', lat: '39.903719' } },
  { tool: 'maps_schema_take_taxi', args: { slon: '116.397428', slat: '39.90923', sname: '天安门', dlon: '116.427281', dlat: '39.903719', dname: '国贸' } },
  {
    tool: 'maps_schema_personal_map',
    args: {
      orgName: '城市气候风险哨兵',
      lineList: [{ title: '北京半日', pointInfoList: [{ name: '天安门', lon: 116.397428, lat: 39.90923, poiId: 'B000A83M61' }] }],
    },
  },
];

/* 十进制坐标：经度 -180..180、纬度 -90..90，小数 ≤6 位；高德坐标为 GCJ-02
   正则必须放在工厂内部：预览版用 toString() 内联本函数，引用模块级常量会丢作用域（COORD_RE is not defined） */
export function createAmapSpec() {
  const COORD_RE = /^(-?\d{1,3}(?:\.\d{1,6})?),\s*(-?\d{1,2}(?:\.\d{1,6})?)$/;
  const IPV4_RE = /^(\d{1,3}\.){3}\d{1,3}$/;
  const IPV6_RE = /^[0-9a-fA-F:]{2,45}$/;
  const GROUPS = [
    { id: 'geocode', label: '地理编码与定位' },
    { id: 'weather', label: '天气' },
    { id: 'route', label: '路径规划与距离' },
    { id: 'poi', label: 'POI 搜索' },
    { id: 'schema', label: '专属地图 / 导航 / 打车唤端' },
  ];

  /* fields 的 type：text / coord / numstr / int / bool / array；required 为必填字段名 */
  const TOOLS = {
    maps_geo: { capability: 'geo', label: '地理编码', group: 'geocode', required: ['address'], fields: { address: { type: 'text', max: 200 }, city: { type: 'text', max: 50 } } },
    maps_regeocode: { capability: 'regeocode', label: '逆地理编码', group: 'geocode', required: ['location'], fields: { location: { type: 'coord' } } },
    maps_ip_location: { capability: 'ip_location', label: 'IP 定位', group: 'geocode', required: ['ip'], fields: { ip: { type: 'ip' } } },
    maps_weather: { capability: 'weather', label: '天气查询', group: 'weather', required: ['city'], fields: { city: { type: 'text', max: 50 } } },
    maps_direction_bicycling: { capability: 'bicycling', label: '骑行路径规划', group: 'route', required: ['origin', 'destination'], fields: { origin: { type: 'coord' }, destination: { type: 'coord' } } },
    maps_direction_walking: { capability: 'walking', label: '步行路径规划', group: 'route', required: ['origin', 'destination'], fields: { origin: { type: 'coord' }, destination: { type: 'coord' } } },
    maps_direction_driving: { capability: 'driving', label: '驾车路径规划', group: 'route', required: ['origin', 'destination'], fields: { origin: { type: 'coord' }, destination: { type: 'coord' } } },
    maps_direction_transit_integrated: { capability: 'transit', label: '公交路径规划', group: 'route', required: ['origin', 'destination', 'city', 'cityd'], fields: { origin: { type: 'coord' }, destination: { type: 'coord' }, city: { type: 'text', max: 50 }, cityd: { type: 'text', max: 50 } } },
    maps_distance: { capability: 'distance', label: '距离测量', group: 'route', required: ['origins', 'destination'], fields: { origins: { type: 'coord' }, destination: { type: 'coord' }, type: { type: 'text', max: 1, oneOf: ['0', '1', '3'] } } },
    maps_text_search: { capability: 'text_search', label: '关键词 POI 搜索', group: 'poi', required: ['keywords'], fields: { keywords: { type: 'text', max: 200 }, city: { type: 'text', max: 50 }, citylimit: { type: 'bool' } } },
    maps_around_search: { capability: 'around_search', label: '周边 POI 搜索', group: 'poi', required: ['keywords', 'location'], fields: { keywords: { type: 'text', max: 200 }, location: { type: 'coord' }, radius: { type: 'numstr', min: 1, max: 50000 }, strategy: { type: 'int', min: 0, max: 1 } } },
    maps_search_detail: { capability: 'detail', label: 'POI 详情', group: 'poi', required: ['id'], fields: { id: { type: 'text', max: 64 } } },
    maps_schema_navi: { capability: 'navi', label: '导航唤端', group: 'schema', required: ['lon', 'lat'], fields: { lon: { type: 'numstr', min: -180, max: 180 }, lat: { type: 'numstr', min: -90, max: 90 } } },
    maps_schema_take_taxi: {
      capability: 'take_taxi', label: '打车唤端', group: 'schema', required: ['dlon', 'dlat', 'dname'],
      fields: { slon: { type: 'numstr', min: -180, max: 180 }, slat: { type: 'numstr', min: -90, max: 90 }, sname: { type: 'text', max: 100 }, dlon: { type: 'numstr', min: -180, max: 180 }, dlat: { type: 'numstr', min: -90, max: 90 }, dname: { type: 'text', max: 100 } },
    },
    maps_schema_personal_map: {
      capability: 'personal_map', label: '专属地图唤端', group: 'schema', required: ['orgName', 'lineList'],
      fields: {
        orgName: { type: 'text', max: 60 },
        lineList: {
          type: 'array', min: 1, max: 8,
          item: {
            required: ['title', 'pointInfoList'],
            fields: {
              title: { type: 'text', max: 60 },
              pointInfoList: {
                type: 'array', min: 1, max: 20,
                item: { required: ['name', 'lon', 'lat', 'poiId'], fields: { name: { type: 'text', max: 60 }, lon: { type: 'number', min: -180, max: 180 }, lat: { type: 'number', min: -90, max: 90 }, poiId: { type: 'text', max: 64 } } },
              },
            },
          },
        },
      },
    },
  };

  function toolIds() { return Object.keys(TOOLS); }

  /** 归一工具名：大小写不敏感、去首尾空白；非法字符或不在白名单返回 null */
  function normalizeToolName(raw) {
    if (typeof raw !== 'string') return null;
    const name = raw.trim().toLowerCase();
    if (!/^maps_[a-z_]{2,48}$/.test(name)) return null;
    const hit = Object.keys(TOOLS).find((id) => id.toLowerCase() === name);
    return hit || null;
  }

  /** 递归校验字段（object 层由 validateArgs 驱动，此处只处理单个值） */
  function checkValue(rule, raw, fieldPath, deep) {
    if (rule.type === 'text' || rule.type === 'coord' || rule.type === 'ip' || rule.type === 'numstr') {
      if (typeof raw !== 'string') return { ok: false, field: fieldPath, message: 'must be string' };
      const value = raw.trim();
      if (!value) return { ok: false, field: fieldPath, message: 'must not be empty' };
      if (rule.type === 'text') {
        if (value.length > rule.max) return { ok: false, field: fieldPath, message: 'too long' };
        if (rule.oneOf && !rule.oneOf.includes(value)) return { ok: false, field: fieldPath, message: 'not in allowed values' };
      }
      if (rule.type === 'coord') {
        const m = COORD_RE.exec(value);
        if (!m) return { ok: false, field: fieldPath, message: 'must be "lng,lat"' };
        const lon = Number(m[1]), lat = Number(m[2]);
        if (!(lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90)) return { ok: false, field: fieldPath, message: 'out of range' };
      }
      if (rule.type === 'ip' && !IPV4_RE.test(value) && !(value.includes(':') && IPV6_RE.test(value))) {
        return { ok: false, field: fieldPath, message: 'invalid ip' };
      }
      if (rule.type === 'numstr') {
        if (!/^-?\d{1,6}(\.\d{1,8})?$/.test(value)) return { ok: false, field: fieldPath, message: 'must be number string' };
        const n = Number(value);
        if (!(n >= rule.min && n <= rule.max)) return { ok: false, field: fieldPath, message: 'out of range' };
      }
      return { ok: true, value };
    }
    if (rule.type === 'number') {
      if (typeof raw !== 'number' || !Number.isFinite(raw)) return { ok: false, field: fieldPath, message: 'must be number' };
      if (!(raw >= rule.min && raw <= rule.max)) return { ok: false, field: fieldPath, message: 'out of range' };
      return { ok: true, value: raw };
    }
    if (rule.type === 'int') {
      if (typeof raw !== 'number' || !Number.isInteger(raw)) return { ok: false, field: fieldPath, message: 'must be integer' };
      if (raw < rule.min || raw > rule.max) return { ok: false, field: fieldPath, message: 'out of range' };
      return { ok: true, value: raw };
    }
    if (rule.type === 'bool') {
      if (typeof raw !== 'boolean') return { ok: false, field: fieldPath, message: 'must be boolean' };
      return { ok: true, value: raw };
    }
    if (rule.type === 'array') {
      if (deep > 3) return { ok: false, field: fieldPath, message: 'nesting too deep' };
      if (!Array.isArray(raw)) return { ok: false, field: fieldPath, message: 'must be array' };
      if (raw.length < (rule.min || 1)) return { ok: false, field: fieldPath, message: 'too few items' };
      if (raw.length > rule.max) return { ok: false, field: fieldPath, message: 'too many items' };
      const out = [];
      for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        if (!rule.item || typeof item !== 'object' || item == null || Array.isArray(item)) {
          return { ok: false, field: fieldPath + '[' + i + ']', message: 'must be object' };
        }
        for (const key of Object.keys(item)) if (!rule.item.fields[key]) return { ok: false, field: fieldPath + '[' + i + '].' + key, message: 'unknown field' };
        for (const key of rule.item.required) if (!(key in item)) return { ok: false, field: fieldPath + '[' + i + '].' + key, message: 'required field missing' };
        const sub = {};
        for (const key of Object.keys(item)) {
          const r = checkValue(rule.item.fields[key], item[key], fieldPath + '[' + i + '].' + key, deep + 1);
          if (!r.ok) return r;
          sub[key] = r.value;
        }
        out.push(sub);
      }
      return { ok: true, value: out };
    }
    return { ok: false, field: fieldPath, message: 'unsupported rule' };
  }

  function validateArgs(tool, args) {
    const spec = TOOLS[tool];
    if (!spec) return { ok: false, field: 'tool', message: 'unknown tool' };
    if (args == null) args = {};
    if (typeof args !== 'object' || Array.isArray(args)) return { ok: false, field: 'arguments', message: 'arguments must be an object' };
    const keys = Object.keys(args);
    for (const key of keys) if (!spec.fields[key]) return { ok: false, field: key, message: 'unknown field' };
    for (const key of spec.required) if (!(key in args)) return { ok: false, field: key, message: 'required field missing' };
    const clean = {};
    for (const key of keys) {
      const r = checkValue(spec.fields[key], args[key], key, 0);
      if (!r.ok) return r;
      clean[key] = r.value;
    }
    return { ok: true, value: clean };
  }

  /** 规范化参数：键排序 + 已 trim 的值，用于缓存键与样例精确匹配 */
  function canonicalArgs(args) {
    const out = {};
    for (const key of Object.keys(args || {}).sort()) {
      const value = args[key];
      out[key] = typeof value === 'string' ? value.trim() : value;
    }
    return JSON.stringify(out);
  }

  function capabilityOf(tool) { return (TOOLS[tool] && TOOLS[tool].capability) || null; }

  function describe() {
    return toolIds().map((id) => ({
      tool: id,
      capability: TOOLS[id].capability,
      label: TOOLS[id].label,
      group: TOOLS[id].group,
      required: TOOLS[id].required.slice(),
      optional: Object.keys(TOOLS[id].fields).filter((k) => !TOOLS[id].required.includes(k)),
    }));
  }

  return { GROUPS, TOOLS, toolIds, normalizeToolName, validateArgs, canonicalArgs, capabilityOf, describe };
}


