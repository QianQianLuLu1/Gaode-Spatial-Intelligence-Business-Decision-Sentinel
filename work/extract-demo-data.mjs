#!/usr/bin/env node
/* extract-demo-data.mjs — 把旧主版本内联的合规地球数据抽成演示模式静态资产。
 *
 * 来源：legacy/index-2026-12-05.html 的 `#data-geo` 与 `#data-cities`（已由 fix-china-boundary 整改）；
 * 根 index.html 仍存在时优先用它，便于回滚对照。
 * 只删属性、不改坐标：geometry 原样保留，properties 仅留 name/iso，供渲染与拾取。
 *
 * 用法：
 *   node work/extract-demo-data.mjs            生成 app/public/demo/{world.geojson,cities.json}
 *   node work/extract-demo-data.mjs --check    只比对，不写盘；不一致 exit 1
 *
 * 前置：node work/fix-china-boundary.mjs --check 必须通过（本脚本不重复边界断言）。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HTML = existsSync(join(ROOT, 'index.html'))
  ? join(ROOT, 'index.html')
  : join(ROOT, 'legacy', 'index-2026-12-05.html');
const OUT_DIR = join(ROOT, 'app', 'public', 'demo');
const GEO_OUT = join(OUT_DIR, 'world.geojson');
const CITIES_OUT = join(OUT_DIR, 'cities.json');
const I18N_SOURCE = join(ROOT, 'work', 'demo-i18n.json');
const CHECK_ONLY = process.argv.includes('--check');
const MAX_GEO_BYTES = 900 * 1024;
const MIN_FEATURES = 170;

function jsonBlock(html, id) {
  const open = `<script id="${id}" type="application/json">`;
  const start = html.indexOf(open);
  if (start < 0) throw new Error(`index.html 未找到数据块 #${id}`);
  const end = html.indexOf('</script>', start + open.length);
  if (end < 0) throw new Error(`数据块 #${id} 缺少结束标签`);
  const raw = html.slice(start + open.length, end);
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(`数据块 #${id} JSON 解析失败：${err.message}`);
  }
}

function isValidRing(ring) {
  return Array.isArray(ring) && ring.length >= 4 && ring.every(
    (pt) => Array.isArray(pt) && Number.isFinite(pt[0]) && Number.isFinite(pt[1]),
  );
}

function cleanGeometry(geometry, featureName) {
  if (!geometry) return null;
  const polys = geometry.type === 'Polygon'
    ? [geometry.coordinates]
    : geometry.type === 'MultiPolygon'
      ? geometry.coordinates
      : null;
  if (!polys) return null;
  const ringsOk = polys.every((poly) => Array.isArray(poly) && poly.length > 0 && isValidRing(poly[0]));
  if (!ringsOk) throw new Error(`要素「${featureName}」外环非法`);
  return { type: geometry.type, coordinates: geometry.coordinates };
}

export function buildGeo(source) {
  const features = (source && source.features) || [];
  const out = [];
  for (const feature of features) {
    const props = feature.properties || {};
    const name = String(props.NAME || props.ADMIN || props.name || '').trim();
    const iso = String(props.ISO_A3 || props.iso || '').trim();
    const geometry = cleanGeometry(feature.geometry, name || iso || 'unknown');
    if (!geometry) continue;
    out.push({ type: 'Feature', properties: { name, iso }, geometry });
  }
  if (out.length < MIN_FEATURES) throw new Error(`有效要素仅 ${out.length}，少于 ${MIN_FEATURES}`);
  if (!out.some((item) => item.properties.name === 'China')) throw new Error('要素集中缺少 China，拒绝生成');
  return {
    type: 'FeatureCollection',
    metadata: {
      source: 'index.html#data-geo',
      compliance: 'node work/fix-china-boundary.mjs --check',
      properties: '仅保留 name/iso；geometry 未改动',
    },
    features: out,
  };
}

function buildCities(source, overlay) {
  const cities = (source && source.cities) || [];
  if (!cities.length) throw new Error('#data-cities 没有城市');
  const translations = new Map((overlay?.cities || []).map((item) => [item.id, item]));
  const cleaned = cities.map((city) => {
    if (!Number.isFinite(city.lat) || !Number.isFinite(city.lon)) {
      throw new Error(`城市「${city.zh || city.id}」坐标非法`);
    }
    if (city.lat < -90 || city.lat > 90 || city.lon < -180 || city.lon > 180) {
      throw new Error(`城市「${city.zh || city.id}」坐标越界`);
    }
    const tr = translations.get(city.id);
    if (!tr) throw new Error(`城市「${city.zh || city.id}」缺少英文覆盖条目`);
    const { curEn, id: _id, ...rest } = tr;
    const merged = { ...city, ...rest };
    if (curEn) merged.cur = { ...city.cur, en: curEn };
    return merged;
  });
  return { exhibition: { ...(source.exhibition || {}), ...(overlay?.exhibition || {}) }, cities: cleaned };
}

async function writeOrCheck(path, value) {
  const bytes = Buffer.from(value);
  if (CHECK_ONLY) {
    if (!existsSync(path)) throw new Error(`缺少生成物 ${path}，先运行 npm run demo:data`);
    const current = await readFile(path);
    if (!current.equals(bytes)) throw new Error(`${path} 与 index.html 源数据不一致`);
    return { bytes: bytes.length, changed: false };
  }
  await writeFile(path, bytes);
  return { bytes: bytes.length, changed: true };
}

async function main() {
  const html = await readFile(HTML, 'utf8');
  const overlay = JSON.parse(await readFile(I18N_SOURCE, 'utf8'));
  const geo = buildGeo(jsonBlock(html, 'data-geo'));
  const cities = buildCities(jsonBlock(html, 'data-cities'), overlay);

  const geoText = JSON.stringify(geo);
  const geoBytes = Buffer.byteLength(geoText);
  if (geoBytes > MAX_GEO_BYTES) throw new Error(`world.geojson ${geoBytes} 字节，超过 ${MAX_GEO_BYTES}`);

  await mkdir(OUT_DIR, { recursive: true });
  const geoResult = await writeOrCheck(GEO_OUT, geoText);
  const citiesResult = await writeOrCheck(CITIES_OUT, JSON.stringify(cities));

  const mode = CHECK_ONLY ? 'check' : 'write';
  console.log(`[demo-data] ${mode} OK：${geo.features.length} 要素 / ${cities.cities.length} 城`);
  console.log(`[demo-data] world.geojson ${Math.round(geoResult.bytes / 1024)} KB；cities.json ${citiesResult.bytes} B`);
}

main().catch((err) => {
  console.error('[demo-data] 失败：' + err.message);
  process.exit(1);
});
