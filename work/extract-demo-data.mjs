#!/usr/bin/env node
/* extract-demo-data.mjs — 把演示数据源整理成演示模式静态资产。
 *
 * 来源：data/demo-source/{geo.json,cities.json}（从 2026-12-05 旧页一次性导出，
 * 已由 fix-china-boundary 整改）与 data/demo-source/cities-en.json 英文覆盖层。
 * 不再读取 legacy/ 或根 index.html；构建期与旧页彻底解耦。
 * 只删属性、不改坐标：geometry 原样保留，properties 仅留 name/iso，供渲染与拾取。
 *
 * 用法：
 *   node work/extract-demo-data.mjs                       生成 app/public/demo/{world.geojson,cities.json}
 *   node work/extract-demo-data.mjs --check               只比对，不写盘；不一致 exit 1
 *   node work/extract-demo-data.mjs --source=data/xxx     指定另一个数据源目录（校验用）
 *
 * 前置：数据源的 geometry 已通过边界整改（本脚本不重复边界断言；原 work/legacy/fix-china-boundary.mjs 已随旧页删除）。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_SOURCE_DIR = join(ROOT, 'data', 'demo-source');
const OUT_DIR = join(ROOT, 'app', 'public', 'demo');
const GEO_OUT = join(OUT_DIR, 'world.geojson');
const CITIES_OUT = join(OUT_DIR, 'cities.json');
const CHECK_ONLY = process.argv.includes('--check');
const MAX_GEO_BYTES = 900 * 1024;
const MIN_FEATURES = 170;

function sourceDir() {
  const arg = process.argv.find((item) => item.startsWith('--source'));
  if (!arg) return DEFAULT_SOURCE_DIR;
  const raw = arg.startsWith('--source=') ? arg.slice('--source='.length) : '';
  if (!raw) throw new Error('--source 不能为空，应形如 --source=data/demo-source');
  const dir = resolve(ROOT, raw);
  if (!existsSync(dir)) throw new Error(`数据源目录不存在：${relative(ROOT, dir) || dir}`);
  return dir;
}

function assertArgs() {
  for (const arg of process.argv.slice(2)) {
    if (arg === '--check' || (arg.startsWith('--source=') && arg.length > '--source='.length)) continue;
    throw new Error(`未知或非法参数：${arg}`);
  }
}

async function readJson(file, label) {
  if (!existsSync(file)) throw new Error(`${label} 缺失：${relative(ROOT, file)}`);
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    throw new Error(`${label} JSON 解析失败：${err.message}`);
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

export function buildGeo(source, sourceLabel = 'data/demo-source/geo.json') {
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
      source: `${sourceLabel}#geo`,
      compliance: '边界整改已应用于数据源，见 data/demo-source/README.md',
      properties: '仅保留 name/iso；geometry 未改动',
    },
    features: out,
  };
}

function buildCities(source, overlay) {
  const cities = (source && source.cities) || [];
  if (!cities.length) throw new Error('演示数据源没有城市');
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
    if (!current.equals(bytes)) throw new Error(`${path} 与数据源不一致`);
    return { bytes: bytes.length, changed: false };
  }
  await writeFile(path, bytes);
  return { bytes: bytes.length, changed: true };
}

async function main() {
  assertArgs();
  const dir = sourceDir();
  const label = relative(ROOT, dir).split('\\').join('/');
  const geoSource = await readJson(join(dir, 'geo.json'), 'geo.json');
  const citySource = await readJson(join(dir, 'cities.json'), 'cities.json');
  const overlay = await readJson(join(dir, 'cities-en.json'), 'cities-en.json');
  const geo = buildGeo(geoSource, label);
  const cities = buildCities(citySource, overlay);

  const geoText = JSON.stringify(geo);
  const geoBytes = Buffer.byteLength(geoText);
  if (geoBytes > MAX_GEO_BYTES) throw new Error(`world.geojson ${geoBytes} 字节，超过 ${MAX_GEO_BYTES}`);

  await mkdir(OUT_DIR, { recursive: true });
  const geoResult = await writeOrCheck(GEO_OUT, geoText);
  const citiesResult = await writeOrCheck(CITIES_OUT, JSON.stringify(cities));

  const mode = CHECK_ONLY ? 'check' : 'write';
  console.log(`[demo-data] ${mode} OK：${geo.features.length} 要素 / ${cities.cities.length} 城（源 ${label}）`);
  console.log(`[demo-data] world.geojson ${Math.round(geoResult.bytes / 1024)} KB；cities.json ${citiesResult.bytes} B`);
}

main().catch((err) => {
  console.error('[demo-data] 失败：' + err.message);
  process.exit(1);
});
