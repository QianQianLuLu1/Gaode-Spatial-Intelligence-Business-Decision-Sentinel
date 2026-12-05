#!/usr/bin/env node
/**
 * W2b 几何探针：确认「竞品点」与「商圈边界」能不能拿到几何。
 *
 * 背景：W1 已实测 MCP maps_around_search 归一化后可能不带坐标，导致父级商场全落 unknown。
 * 本探针先验证三件事，再决定覆盖物是「真画」还是「只出图例 + 原因码」：
 *   A. around 返回项是否含 location / id
 *   B. 有 id 时 search_detail 是否返回 location
 *   C. REST 商圈（biz_area）是否返回 polyline 多边形
 *
 * 安全：只从本机 /workbench/ 页面读取 JSAPI 配置，Key 不打印、不落盘（只记布尔）。
 * 退出码：0 正常（无论结论是能画还是不能画）；2 服务不可达。
 */
import { writeFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const EDGE_CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
]

const BASE = process.env.PROBE_BASE || 'http://127.0.0.1:8787'
const POINT = '112.987363,28.194129'
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), 'probe-geometry-2026-12-05.json')

async function postTool(tool, args) {
  const res = await fetch(`${BASE}/api/amap/${encodeURIComponent(tool)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  const body = await res.json().catch(() => null)
  return { status: res.status, body }
}

function pickPois(body) {
  const data = body && body.body && body.body.data
  if (!data || !Array.isArray(data.pois)) return []
  return data.pois
}

function describePoi(poi) {
  if (!poi || typeof poi !== 'object') return { keys: [], hasLocation: false, hasId: false }
  return {
    keys: Object.keys(poi),
    hasLocation: typeof poi.location === 'string' && poi.location.includes(','),
    hasId: typeof poi.id === 'string' && poi.id.length > 0,
    name: typeof poi.name === 'string' ? poi.name : null,
  }
}

async function jsapiKey() {
  const res = await fetch(`${BASE}/workbench/`)
  if (!res.ok) throw new Error(`workbench ${res.status}`)
  const html = await res.text()
  const m = html.match(/__GE_AMAP_JSAPI__ = (.+?);\n/s)
  if (!m) return null
  try { return JSON.parse(m[1]).key || null } catch { return null }
}

async function probeDistrict(keyword, key) {
  if (!key) return { keyword, ok: false, reason: 'no-key' }
  const url = new URL(`${BASE}/_AMapService/v3/config/district`)
  url.searchParams.set('keywords', keyword)
  url.searchParams.set('subdistrict', '0')
  url.searchParams.set('extensions', 'all')
  url.searchParams.set('key', key)
  const res = await fetch(url)
  const body = await res.json().catch(() => null)
  const first = body && Array.isArray(body.districts) ? body.districts[0] : null
  const polyline = first && typeof first.polyline === 'string' ? first.polyline : ''
  return {
    keyword,
    http: res.status,
    status: body && body.status,
    info: body && body.info,
    count: body && Array.isArray(body.districts) ? body.districts.length : 0,
    level: first ? first.level : null,
    name: first ? first.name : null,
    hasPolyline: polyline.length > 0,
    polylinePoints: polyline ? polyline.split('|').filter(Boolean).length : 0,
  }
}

/** C2：在真实浏览器里用 JSAPI 的 DistrictSearch 查商圈面（REST 走 JSAPI Key 会 PLAT_NOMATCH，必须在浏览器内验）。 */
async function probeDistrictBrowser(variants, key) {
  const edgePath = EDGE_CANDIDATES.find((p) => p && existsSync(p))
  if (!edgePath) return [{ ok: false, reason: 'no-browser' }]
  if (!key) return [{ ok: false, reason: 'no-key' }]
  const browser = await chromium.launch({ executablePath: edgePath, headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'zh-CN' })
    await page.goto(`${BASE}/workbench/`, { waitUntil: 'domcontentloaded' })
    return await page.evaluate(async ({ items, jsapiKey }) => {
      const cfg = window.__GE_AMAP_JSAPI__
      window._AMapSecurityConfig = { serviceHost: cfg && cfg.serviceHost ? cfg.serviceHost : '' }
      if (!window.AMap) {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script')
          s.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(jsapiKey)}&plugin=AMap.DistrictSearch`
          s.onload = () => resolve()
          s.onerror = () => reject(new Error('jsapi load failed'))
          document.head.appendChild(s)
        })
      }
      const one = (kw, level) => new Promise((resolve) => {
        const timer = setTimeout(() => resolve({ keyword: kw, level, ok: false, reason: 'timeout' }), 12000)
        try {
          const ds = new AMap.DistrictSearch({ level, extensions: 'all', subdistrict: 0 })
          ds.search(kw, (status, result) => {
            clearTimeout(timer)
            if (status !== 'complete' || !result || !Array.isArray(result.districtList)) {
              resolve({ keyword: kw, level, ok: false, reason: `status:${status}`, info: result && (result.info || result.message || null) })
              return
            }
            const d = result.districtList[0] || {}
            const bounds = Array.isArray(d.boundaries) ? d.boundaries : []
            resolve({
              keyword: kw,
              level,
              ok: true,
              count: result.districtList.length,
              gotLevel: d.level || null,
              name: d.name || null,
              polygons: bounds.length,
              points: bounds.reduce((n, ring) => n + (ring && ring.length ? ring.length : 0), 0),
            })
          })
        } catch (err) {
          clearTimeout(timer)
          resolve({ keyword: kw, level, ok: false, reason: `throw:${err.message}` })
        }
      })
      const out = []
      for (const item of items) out.push(await one(item.kw, item.level))
      return out
    }, { items: variants, jsapiKey: key })
  } finally {
    await browser.close()
  }
}

async function main() {
  let health
  try {
    const res = await fetch(`${BASE}/api/health`)
    health = await res.json()
  } catch (err) {
    console.error(`[probe] 服务不可达：${BASE}（${err.message}）`)
    process.exit(2)
  }
  const jsapi = health && health.amap_jsapi ? health.amap_jsapi : null
  console.log(`[probe] health ok；jsapi=${jsapi ? jsapi.status || jsapi.enabled : 'n/a'}`)

  const around = await postTool('maps_around_search', { keywords: '咖啡', location: POINT, radius: '1000' })
  const pois = pickPois(around)
  const first = describePoi(pois[0])
  const aroundSummary = {
    http: around.status,
    ok: around.body ? around.body.ok === true : false,
    dataMode: around.body ? around.body.data_mode : null,
    count: pois.length,
    firstKeys: first.keys,
    hasLocation: first.hasLocation,
    hasId: first.hasId,
    anyLocation: pois.some((p) => typeof p.location === 'string' && p.location.includes(',')),
    anyId: pois.some((p) => typeof p.id === 'string' && p.id.length > 0),
  }
  console.log(`[probe] A around：${aroundSummary.count} 条；坐标 ${aroundSummary.anyLocation}；id ${aroundSummary.anyId}`)

  let detail = null
  if (aroundSummary.anyId) {
    const idPoi = pois.find((p) => typeof p.id === 'string' && p.id)
    const resp = await postTool('maps_search_detail', { id: idPoi.id })
    const data = resp.body && resp.body.data
    detail = {
      http: resp.status,
      ok: resp.body ? resp.body.ok === true : false,
      hasLocation: !!(data && typeof data.location === 'string' && data.location.includes(',')),
      keys: data && typeof data === 'object' ? Object.keys(data) : [],
    }
  } else {
    detail = { skipped: true, reason: 'around 未返回 id' }
  }
  console.log(`[probe] B detail：${detail.skipped ? '跳过' : `坐标 ${detail.hasLocation}`}`)

  const key = await jsapiKey()
  const d1 = await probeDistrict('五一广场', key)
  const d2 = await probeDistrict('五一商圈', key)
  console.log(`[probe] C1 REST 商圈：${d1.hasPolyline ? '有面' : '无面'}（${d1.info || 'n/a'}）`)

  let browserDistrict = null
  if (process.argv.includes('--browser')) {
    browserDistrict = await probeDistrictBrowser([
      { kw: '五一广场', level: 'biz_area' },
      { kw: '五一商圈', level: 'biz_area' },
      { kw: '五一广场商圈', level: 'biz_area' },
      { kw: '长沙', level: 'district' },
    ], key)
    for (const item of browserDistrict) {
      console.log(`[probe] C2「${item.keyword}」/${item.level}：${item.ok ? `${item.polygons} 面 / ${item.points} 点（${item.gotLevel}）` : `${item.reason}${item.info ? ' / ' + item.info : ''}`}`)
    }
  }

  const district = [...[d1, d2], ...(browserDistrict || [])]
  const bizOk = (browserDistrict || []).some((item) => item.ok && item.level === 'biz_area' && item.polygons > 0)

  const result = {
    probedAt: new Date().toISOString(),
    base: BASE,
    point: POINT,
    around: aroundSummary,
    detail,
    district,
    decision: {
      competitorGeometry: aroundSummary.anyLocation ? 'bone' : (detail.hasLocation ? 'detail' : 'none'),
      tradeAreaGeometry: bizOk ? 'polygon' : (d1.hasPolyline || d2.hasPolyline ? 'polygon-rest' : 'circle'),
    },
  }
  writeFileSync(OUT, JSON.stringify(result, null, 2))
  console.log(`[probe] 结论：竞品=${result.decision.competitorGeometry}，商圈=${result.decision.tradeAreaGeometry}`)
  console.log(`[probe] 写入 ${OUT}`)
}

main().catch((err) => {
  console.error(`[probe] 失败：${err.message}`)
  process.exit(1)
})
