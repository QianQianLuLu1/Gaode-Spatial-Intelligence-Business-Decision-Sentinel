/* GCJ-02 ↔ WGS84 统一转换入口（对接 Cesium 图层的唯一入口）。
 *
 * 高德全系数据（POI、路线、地理编码、逆地理编码、距离）坐标均为 GCJ-02（火星坐标）；
 * 主版本三维地球（Three.js 的 data-geo）与上帝视角（Cesium + GeoJSON/WMS）一律 WGS84。
 * 两者不得直接混用：任何要把高德坐标投到 Cesium/Three 图层的路径，必须先经本模块转换；
 * 反向（把 WGS84 的城市点交给高德工具查询）同样必须转换。规则见 MAP-COMPLIANCE-NOTES.md 第八节。
 *
 * 算法为业界公开的 WGS84→GCJ-02 正向偏移 + 迭代反解（非测绘级，误差在城市尺度约 1–5 m），
 * 不用于 surveying/导航定位，仅用于演示图层对齐。零依赖、Web 标准 API。
 */

const PI = Math.PI;
const A = 6378245.0;                 /* 克拉索夫斯基椭球长半轴 */
const EE = 0.00669342162296594323;   /* 第一偏心率平方 */

function outOfChina(lng, lat) {
  return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

function transformLat(x, y) {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
  ret += (20.0 * Math.sin(y * PI) + 40.0 * Math.sin(y / 3.0 * PI)) * 2.0 / 3.0;
  ret += (160.0 * Math.sin(y / 12.0 * PI) + 320.0 * Math.sin(y * PI / 30.0)) * 2.0 / 3.0;
  return ret;
}

function transformLng(x, y) {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
  ret += (20.0 * Math.sin(x * PI) + 40.0 * Math.sin(x / 3.0 * PI)) * 2.0 / 3.0;
  ret += (150.0 * Math.sin(x / 12.0 * PI) + 300.0 * Math.sin(x / 30.0 * PI)) * 2.0 / 3.0;
  return ret;
}

function assertFinite(lng, lat) {
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || lng < -180 || lng > 180 || lat < -90 || lat > 90) {
    throw new RangeError('invalid coordinate: lng/lat must be finite and within ±180/±90');
  }
}

/** WGS84 → GCJ-02（把 Cesium/GeoJSON 坐标交给高德工具前使用） */
export function wgs84ToGcj02(lng, lat) {
  assertFinite(lng, lat);
  if (outOfChina(lng, lat)) return { lng, lat };
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = lat / 180.0 * PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / ((A * (1 - EE)) / (magic * sqrtMagic) * PI);
  dLng = (dLng * 180.0) / (A / sqrtMagic * Math.cos(radLat) * PI);
  return { lng: lng + dLng, lat: lat + dLat };
}

/** GCJ-02 → WGS84（把高德返回的坐标投到 Cesium/Three 图层前必须调用） */
export function gcj02ToWgs84(lng, lat) {
  assertFinite(lng, lat);
  if (outOfChina(lng, lat)) return { lng, lat };
  let wLng = lng, wLat = lat;
  /* 迭代反解：5 次已收敛到亚米级残差，避免一次线性相减的米级系统偏差 */
  for (let i = 0; i < 5; i++) {
    const g = wgs84ToGcj02(wLng, wLat);
    wLng += lng - g.lng;
    wLat += lat - g.lat;
  }
  return { lng: wLng, lat: wLat };
}

/** 坐标串 "lng,lat" → 数值对象；非法返回 null */
export function parseLngLat(text) {
  if (typeof text !== 'string') return null;
  const parts = text.split(',');
  if (parts.length !== 2) return null;
  const lng = Number(parts[0].trim()), lat = Number(parts[1].trim());
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return { lng, lat };
}

const KNOWN = new Set(['GCJ-02', 'WGS84', 'BD-09']);

/** 坐标系守卫：图层代码在接收坐标时必须显式声明来源坐标系，未知则抛错，杜绝“默认当 WGS84” */
export function assertCoordSys(name) {
  if (!KNOWN.has(name)) throw new Error('unknown coordinate system: ' + String(name));
  return name;
}
