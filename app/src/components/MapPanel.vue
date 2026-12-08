<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { CandidateSite, Verdict } from '@/domain/site/types'
import { dataModeLabel, pick } from '@/domain/site/labels'
import { useLocale } from '@/i18n/useLocale'
import { readMapConfig, type AmapJsapiConfig } from '@/map/config'
import { markJsapiFailed, markJsapiReady, markLocaUnavailable, markSketch } from '@/map/capabilities'
import { MapSecurityError, getLoca } from '@/map/loader'
import { createMap, type MapHandle } from '@/map/map'
import { createTrafficLayer, setBuildingsVisible, type TrafficLayerController } from '@/map/layers'
import { PITCH_PRESETS, describeView, readView, recordView, type PitchPreset, type ViewEvidence } from '@/map/view-evidence'
import { markMapInstance, recordGeEvent } from '@/debug'
import { renderOverlays } from '@/map/overlays'
import { buildLegend, type LegendItem, type LegendReason } from '@/map/legend'
import { attributionLine } from '@/map/compliance'
import {
  createLocaEvidenceController,
  type LocaEvidenceController,
  type LocaLayerId,
  type LocaLayerStat,
  type LocaPickResult,
} from '@/map/loca-evidence'

const props = defineProps<{
  candidates: CandidateSite[]
  selectedId: string | null
  verdicts: Record<string, Verdict>
  compact?: boolean
  /** 候选评分（来自批量结论 ranked）：只用于柱状层高度，不回流判定。 */
  scores?: Record<string, number>
  /** 一次性“定位到该点位”：只移动镜头，不改候选与判定。 */
  focus?: { lngLat: [number, number]; zoom?: number } | null
  /** 叙事分镜驱动的图层显隐（/demo 用）：不传时行为与工作台一致，用户仍可手动开关。 */
  layers?: Partial<Record<LocaLayerId, boolean>> | null
}>()

const emit = defineEmits<{ ready: [map: unknown]; 'focus-evidence': [hit: LocaPickResult] }>()

const { locale, t } = useLocale()
/* 归因固定悬浮在地图右下角；审图号未核实只显示「待核实」，不填号。 */
const attribution = attributionLine()
const container = ref<HTMLElement | null>(null)
const config = ref<AmapJsapiConfig>(readMapConfig())
const status = ref<'loading' | 'ready' | 'disabled' | 'error'>('loading')
const message = ref(t('map.loading'))
const offline = ref(false)
const legend = ref<LegendItem[]>([])
const fullscreen = ref(false)
/* L3 证据图层（单 Loca 容器）：点位/热力默认开，柱体随俯仰，路径无数据则不可用；
   Loca 不可用时开关如实置灰，不影响地图本体与判定。 */
const layerOn = ref<Record<LocaLayerId, boolean>>({ poi: true, heat: true, prism: true, path: true })
const layerStats = ref<LocaLayerStat[]>([])
const locaAvailable = ref(false)
const locaLayers = ['poi', 'heat', 'prism', 'path'] as const
/* L2 3D 研判：三档 pitch、楼块开关默认开、路况默认关；不可用时如实标 unavailable。 */
const view = ref<ViewEvidence | null>(null)
const buildingsOn = ref(true)
const trafficOn = ref(false)
const trafficAvailable = ref(true)
let handle: MapHandle | null = null
let loca: LocaEvidenceController | null = null
let traffic: TrafficLayerController | null = null
/* 程序化切换镜头时高德会做缓动，缓动期间的中间帧不得当成视角证据。 */
let settling = false
let settleTimer: number | null = null

function captureView(reason: string): void {
  view.value = readView(handle?.map ?? null)
  recordView(view.value, reason)
}

function applyPitch(preset: PitchPreset): void {
  if (!handle) return
  try {
    settling = true
    handle.map.setPitch(preset)
    if (settleTimer !== null) window.clearTimeout(settleTimer)
    /* 缓动结束后只记录最终姿态，避免把 44.0° 这类中间帧写进证据。 */
    settleTimer = window.setTimeout(() => {
      settleTimer = null
      settling = false
      captureView(`pitch-${preset}`)
    }, 900)
  } catch {
    settling = false
    /* 镜头设置失败不改变已有证据。 */
  }
}

function toggleBuildings(): void {
  const next = !buildingsOn.value
  const ok = handle ? setBuildingsVisible(handle.map, next) : false
  /* 只有真的设置成功才改开关状态，避免开关与地图不一致。 */
  if (ok) buildingsOn.value = next
}

function toggleTraffic(): void {
  if (!traffic) {
    trafficAvailable.value = false
    return
  }
  const next = !trafficOn.value
  const ok = traffic.setActive(next)
  if (ok) {
    trafficOn.value = next
  } else {
    trafficAvailable.value = false
    trafficOn.value = false
  }
}

function viewText(): string {
  return describeView(view.value)
}

function toggleLayer(id: LocaLayerId): void {
  const stat = layerStats.value.find((item) => item.id === id)
  if (!stat || stat.features === 0) return
  layerOn.value[id] = !layerOn.value[id]
  loca?.setVisible(id, layerOn.value[id])
}

function layerLabel(id: LocaLayerId): string {
  return {
    poi: t('map.layerPoi'),
    heat: t('map.layerHeat'),
    prism: t('map.layerPrism'),
    path: t('map.layerPath'),
  }[id]
}

function statOf(id: LocaLayerId): LocaLayerStat {
  return (
    layerStats.value.find((item) => item.id === id) ?? {
      id,
      features: 0,
      visible: false,
      reason: locaAvailable.value ? 'NO_DATA' : 'NO_LOCA',
      dataMode: 'frozen-sample' as const,
    }
  )
}

function layerHint(id: LocaLayerId): string {
  if (!locaAvailable.value) return t('map.locaUnavailable')
  if (id === 'prism') return t('map.prismHint')
  return t('map.layerHint')
}

function layerFrozen(stat: LocaLayerStat): string {
  return stat.dataMode === 'frozen-sample' && stat.features > 0 ? ` · ${t('map.layerFrozen')}` : ''
}

/** 点击拾取用容器 DOM 事件换算像素：AMap 的 `click` 会被 Marker 等 DOM 覆盖层吃掉，
 *  而容器本身一定能收到冒泡点击；像素坐标就是 Loca `queryFeature` 要的地图像素。 */
function onContainerClick(event: MouseEvent): void {
  if (!loca) return
  const host = container.value
  if (!host) return
  const rect = host.getBoundingClientRect()
  const x = event.clientX - rect.left
  const y = event.clientY - rect.top
  if (x < 0 || y < 0 || x > rect.width || y > rect.height) return
  const hit = loca.pick([x, y])
  recordGeEvent('map-click', { x: Math.round(x), y: Math.round(y), hit: hit ? 1 : 0 })
  if (hit) emit('focus-evidence', hit)
}

/** 当前俯仰角：优先用最近一次视角证据，取不到时按地图实例读一次。 */
function currentPitch(): number {
  const fromView = view.value?.pitch
  if (typeof fromView === 'number' && Number.isFinite(fromView)) return fromView
  const fromMap = readView(handle?.map ?? null)?.pitch
  return typeof fromMap === 'number' && Number.isFinite(fromMap) ? fromMap : 0
}

/** 同步图层数据与可见性；统计写回面板，同时在 ?ge_debug 落一条 loca-layers 事件。 */
function syncLoca(): void {
  if (!loca) return
  loca.update(props.candidates, { pitch: currentPitch(), scores: props.scores })
  for (const id of locaLayers) loca.setVisible(id, layerOn.value[id])
  layerStats.value = loca.stats()
}

/* 全屏切换：fixed 铺满视口；ESC 退出；退出/进入后触发 resize 让高德画布自适应。 */
function toggleFullscreen(): void {
  fullscreen.value = !fullscreen.value
  window.setTimeout(() => handle?.resize(), 60)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && fullscreen.value) fullscreen.value = false
  window.setTimeout(() => handle?.resize(), 60)
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

function reasonText(reason: LegendReason): string {
  if (!reason) return ''
  const key = {
    NO_GEOMETRY: 'map.reasonNoGeometry',
    PROXY_CIRCLE: 'map.reasonProxy',
    INVALID_COORD: 'map.reasonInvalid',
    OVERLAY_ERROR: 'map.reasonError',
  }[reason]
  return t(key)
}

function timeText(asOf: string | null): string {
  if (!asOf) return t('map.noTime')
  const parsed = Date.parse(asOf)
  if (!Number.isFinite(parsed)) return asOf.slice(0, 16)
  const d = new Date(parsed)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function redraw() {
  const items = props.candidates.map((candidate) => ({
    candidate,
    verdict: props.verdicts[candidate.id] ?? ('supplement' as Verdict),
  }))
  /* 演示页的紧凑地图只解释当前选中点；12 条图例在 300 px 面板里会盖住地图。 */
  const legendItems = props.compact
    ? props.selectedId
      ? items.filter((item) => item.candidate.id === props.selectedId)
      : []
    : items
  legend.value = buildLegend(legendItems, locale.value)
  if (!handle) return
  renderOverlays(handle, items, props.selectedId, locale.value)
  legend.value = buildLegend(legendItems, locale.value)
  /* L3 证据图层独立于 clearMap：每次重绘后同步数据与可见性。 */
  syncLoca()
}

async function setup() {
  /* 离线单文件没有服务端与高德 JSAPI 网络，如实提示，不发请求也不伪装成加载失败。 */
  if (typeof location !== 'undefined' && location.protocol === 'file:') {
    offline.value = true
    status.value = 'disabled'
    message.value = t('map.offline')
    markSketch(props.candidates.length > 0)
    redraw()
    return
  }
  if (!config.value.enabled) {
    status.value = 'disabled'
    message.value = t('map.noConfig')
    markSketch(props.candidates.length > 0)
    redraw()
    return
  }
  await nextTick()
  if (!container.value) return
  try {
    const center = props.candidates[0]?.lngLat ?? [112.987363, 28.194129]
    handle = await createMap(container.value, config.value, center)
    status.value = 'ready'
    /* L3 证据图层：单 Loca 容器；加载失败返回 null，开关置灰并如实提示，不阻塞地图。 */
    loca = createLocaEvidenceController(handle.map)
    locaAvailable.value = loca !== null
    /* LOCA 是否真到位以适配器为准：灯不预支绿灯。 */
    markJsapiReady(locaAvailable.value)
    /* 适配器建不起来时区分“没加载到 Loca”与“类名/参数不匹配”。 */
    if (!locaAvailable.value) markLocaUnavailable(getLoca() ? 'API_MISMATCH' : 'LOAD_FAILED')
    traffic = createTrafficLayer(handle.AMap, handle.map)
    trafficAvailable.value = traffic !== null
    attachNavigationControls(handle.AMap, handle.map)
    bindCameraEvents(handle.map)
    /* 图层拾取只写「当前聚焦证据 id」，不参与判定。 */
    container.value?.addEventListener('click', onContainerClick)
    /* ?ge_debug 下暴露只读探针：图层统计与像素拾取，便于验收与后续 WI 定位，不含任何 Key。 */
    const ge = (window as unknown as { __GE?: Record<string, unknown> }).__GE
    if (ge) {
      ge.locaStats = () => loca?.stats() ?? []
      ge.locaPick = (x: number, y: number) => loca?.pick([x, y]) ?? null
      ge.locaDebugPick = (x: number, y: number) => loca?.debugPick?.([x, y]) ?? null
      ge.locaPoints = () => loca?.debugPoints?.() ?? []
      ge.map = handle.map
    }
    /* 建图实例计数：P1-2/P1-4 用它证明切换抽屉与图层不重建地图。 */
    markMapInstance('workbench-main')
    captureView('init')
    emit('ready', handle.map)
    redraw()
  } catch (err) {
    status.value = 'error'
    /* 安全密钥校验失败给用户看结论，不把上游 info 原文糊到界面上。 */
    message.value =
      err instanceof MapSecurityError
        ? t('map.securityFailed')
        : err instanceof Error
          ? err.message
          : t('map.loadFailed')
    markJsapiFailed(err instanceof Error ? err.message : message.value)
    markSketch(props.candidates.length > 0)
  }
}

onMounted(setup)

/* ControlBar（旋转）/ ToolBar（缩放）：官方 AMap.plugin 异步挂载，位置固定在抽屉右上角。
   控件加载失败不影响地图本体与镜头证据，只记录调试事件。 */
function attachNavigationControls(amap: any, map: any): void {
  try {
    amap.plugin(['AMap.ControlBar', 'AMap.ToolBar'], () => {
      try {
        map.addControl(new amap.ControlBar({ position: { top: '12px', right: '12px' } }))
        map.addControl(new amap.ToolBar({ position: { top: '84px', right: '12px' } }))
      } catch {
        recordView(readView(map), 'controls-failed')
      }
    })
  } catch {
    recordView(readView(map), 'controls-failed')
  }
}

/* 镜头变化 → 视角证据。moveend/zoomend/rotateend/pitchchange 覆盖拖拽、缩放、旋转、俯仰。 */
let cameraTimer: number | null = null
function bindCameraEvents(map: any): void {
  const handler = (): void => {
    if (settling) return
    if (cameraTimer !== null) window.clearTimeout(cameraTimer)
    cameraTimer = window.setTimeout(() => {
      cameraTimer = null
      captureView('camera')
    }, 120)
  }
  for (const name of ['moveend', 'zoomend', 'rotateend', 'pitchchange']) {
    try {
      map.on(name, handler)
    } catch {
      /* 个别事件在当前版本不存在时跳过，其余事件仍能记录。 */
    }
  }
}

watch(
  () => props.candidates,
  () => redraw(),
  { deep: true },
)

watch(
  () => props.selectedId,
  (id) => {
    const candidate = props.candidates.find((item) => item.id === id)
    if (candidate && handle) handle.setCenter(candidate.lngLat)
    redraw()
  },
)

watch(
  () => props.focus,
  (next) => {
    if (next && handle) handle.setCenter(next.lngLat)
  },
)

/* 分镜推进时只改图层可见性；无数据的图层仍由 loca 适配器如实拒绝建层。 */
watch(
  () => props.layers,
  (next) => {
    if (!next) return
    for (const id of locaLayers) {
      const wanted = next[id]
      if (typeof wanted !== 'boolean') continue
      layerOn.value[id] = wanted
      loca?.setVisible(id, wanted)
    }
  },
  { deep: true },
)

watch(locale, () => {
  message.value = offline.value ? t('map.offline') : message.value
  redraw()
})

onBeforeUnmount(() => {
  container.value?.removeEventListener('click', onContainerClick)
  loca?.destroy()
  loca = null
  traffic?.destroy()
  traffic = null
  if (cameraTimer !== null) window.clearTimeout(cameraTimer)
  if (settleTimer !== null) window.clearTimeout(settleTimer)
  handle?.destroy()
  handle = null
})
</script>

<template>
  <section class="map-panel" :class="{ compact, offline, fullscreen }">
    <header>
      <h3>{{ t('map.title') }}</h3>
      <div class="head-tools">
        <span class="status-chip" :data-status="status">
          {{ status === 'ready' ? t('map.statusReady') : status === 'disabled' ? t('map.statusDisabled') : status === 'error' ? t('map.statusError') : t('map.statusLoading') }}
        </span>
        <button
          v-if="status === 'ready'"
          type="button"
          class="fullscreen-btn"
          :title="fullscreen ? t('map.exitFullscreen') : t('map.fullscreen')"
          @click="toggleFullscreen"
        >
          {{ fullscreen ? t('map.exitFullscreen') : t('map.fullscreen') }}
        </button>
      </div>
    </header>

    <div v-if="status === 'disabled' || status === 'error'" class="map-placeholder">
      <p>{{ message }}</p>
      <ul>
        <li v-for="candidate in candidates" :key="candidate.id">
          <span class="dot" :style="{ background: verdicts[candidate.id] === 'go' ? '#1f8f5f' : verdicts[candidate.id] === 'drop' ? '#b9473f' : '#c6861a' }" />
          {{ pick(candidate.name, candidate.nameEn, locale) }} · {{ candidate.lngLat[0] }}, {{ candidate.lngLat[1] }}
        </li>
      </ul>
    </div>

    <div class="map-stage">
      <div v-if="status === 'ready'" class="map-tools" :aria-label="t('map.judge3d')">
        <span class="tools-label">{{ t('map.judge3d') }}</span>
        <button
          v-for="preset in PITCH_PRESETS"
          :key="preset"
          type="button"
          class="tool-btn"
          :class="{ active: view?.pitch === preset }"
          :title="t('map.pitchHint')"
          @click="applyPitch(preset)"
        >
          {{ t('map.pitchPreset', { deg: preset }) }}
        </button>
        <button type="button" class="tool-btn" :class="{ active: buildingsOn }" @click="toggleBuildings">
          {{ t('map.buildings') }} {{ buildingsOn ? t('map.on') : t('map.off') }}
        </button>
        <button
          type="button"
          class="tool-btn"
          :class="{ active: trafficOn, unavailable: !trafficAvailable }"
          :disabled="!trafficAvailable"
          :title="trafficAvailable ? t('map.trafficHint') : t('map.layerUnavailable')"
          @click="toggleTraffic"
        >
          {{ t('map.traffic') }} {{ trafficAvailable ? (trafficOn ? t('map.on') : t('map.off')) : t('map.layerUnavailable') }}
        </button>
        <span class="view-evidence">{{ t('map.viewEvidence') }} {{ viewText() }}</span>
        <span class="tools-sep" />
        <span class="tools-label">{{ t('map.evidenceLayers') }}</span>
        <button
          v-for="id in locaLayers"
          :key="id"
          type="button"
          class="tool-btn"
          :class="{ active: layerOn[id] && statOf(id).features > 0, unavailable: !statOf(id).features }"
          :disabled="!locaAvailable || !statOf(id).features"
          :title="layerHint(id)"
          @click="toggleLayer(id)"
        >
          {{ layerLabel(id) }}
          {{ statOf(id).features ? `${statOf(id).features} ${layerOn[id] ? t('map.on') : t('map.off')}${layerFrozen(statOf(id))}` : locaAvailable ? t('map.layerNoData') : t('map.layerUnavailable') }}
        </button>
      </div>
      <div ref="container" class="map-canvas" :class="{ hidden: status === 'disabled' || status === 'error' }" />
      <p v-if="status === 'loading'" class="map-loading">{{ t('map.loading') }}</p>
      <ol v-if="legend.length" class="map-legend" :aria-label="t('map.legendAria')">
        <li v-for="item in legend" :key="item.id" :data-kind="item.kind">
          <span class="legend-label">{{ item.label }}</span>
          <span class="legend-meta">{{ pick(item.source, item.sourceEn, locale) }} · {{ timeText(item.asOf) }} · {{ dataModeLabel(item.dataMode, locale) }}</span>
          <span v-if="item.reason" class="legend-reason">{{ reasonText(item.reason) }}</span>
        </li>
        <li class="legend-note">{{ t('map.legendProxyNote') }}</li>
      </ol>
      <p v-if="status === 'ready'" class="map-attribution" :title="t('map.attributionHint')">{{ attribution }}</p>
    </div>
  </section>
</template>

<style scoped>
.map-panel {
  display: flex;
  flex-direction: column;
  min-height: 420px;
  border: 1px solid var(--line);
  border-radius: 12px;
  overflow: hidden;
  background: var(--bg);
}

.map-panel.compact {
  min-height: 300px;
}

/* 离线包没有在线地图：收起空的地图舞台，只留诚实提示与坐标列表 */
.map-panel.offline {
  min-height: 0;
}

/* 全屏证据视图：fixed 铺满视口，图例随之放大；ESC 或按钮退出 */
.map-panel.fullscreen {
  position: fixed;
  inset: 0;
  z-index: 2000;
  min-height: 0;
  border-radius: 0;
  border: 0;
}

.map-panel.fullscreen .map-canvas,
.map-panel.fullscreen .map-stage {
  min-height: 0;
  flex: 1;
}

.map-panel.fullscreen .map-legend {
  max-width: min(40%, 360px);
  font-size: 12px;
}

.head-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}

.fullscreen-btn {
  padding: 1px 10px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--card);
  color: var(--muted);
  font-size: 12px;
  line-height: 1.6;
  cursor: pointer;
}

.fullscreen-btn:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.map-panel.offline .map-stage {
  display: none;
}

header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 1px solid var(--line);
  background: var(--card);
}

h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.status-chip {
  padding: 1px 8px;
  border: 1px solid transparent;
  border-radius: 4px;
  font-size: 12px;
  line-height: 1.5;
}

.status-chip[data-status='ready'] {
  background: var(--accent-soft);
  border-color: var(--accent-soft);
  color: var(--accent);
}

.status-chip[data-status='error'] {
  background: var(--danger-soft);
  border-color: var(--danger-soft);
  color: var(--danger);
}

.status-chip[data-status='loading'],
.status-chip[data-status='disabled'] {
  background: var(--warn-soft);
  border-color: var(--warn-soft);
  color: var(--warn);
}

.map-canvas {
  flex: 1;
  min-height: 360px;
}

.map-panel.compact .map-canvas,
.map-panel.compact .map-stage {
  min-height: 240px;
}

.map-panel.compact .map-legend {
  max-width: min(54%, 260px);
  max-height: 148px;
  overflow-y: auto;
  font-size: 10px;
}

.map-stage {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 360px;
}

.map-tools {
  position: absolute;
  z-index: 4;
  top: 10px;
  left: 12px;
  display: flex;
  /* 单行横向滚动：折行会把工具条撑到半张地图上，点不到下面的图层要素。 */
  flex-wrap: nowrap;
  overflow-x: auto;
  overflow-y: hidden;
  align-items: center;
  gap: 6px;
  max-width: calc(100% - 96px);
  max-height: 40px;
  padding: 6px 8px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgb(255 255 255 / 92%);
  box-shadow: 0 2px 10px rgb(0 0 0 / 6%);
  scrollbar-width: thin;
}

.tools-sep {
  width: 1px;
  height: 14px;
  background: var(--line);
  margin: 0 2px;
}

.tools-label {
  color: var(--muted);
  font-size: 11px;
}

.tool-btn {
  padding: 3px 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  font-size: 11px;
  font-family: inherit;
  cursor: pointer;
}

.tool-btn.active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}

.tool-btn.unavailable,
.tool-btn:disabled {
  color: var(--muted);
  border-style: dashed;
  cursor: not-allowed;
}

.view-evidence {
  color: var(--muted);
  font-size: 11px;
  white-space: nowrap;
}

.map-legend {
  position: absolute;
  left: 12px;
  bottom: 12px;
  z-index: 3;
  margin: 0;
  padding: 8px 10px;
  list-style: none;
  max-width: min(46%, 320px);
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.94);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.08);
  font-size: 11px;
  line-height: 1.45;
  pointer-events: none;
}

.map-legend li {
  display: grid;
  gap: 1px;
  padding: 3px 0;
  border-top: 1px dashed rgba(0, 0, 0, 0.06);
}

.map-legend li:first-child {
  border-top: 0;
}

.legend-label {
  font-weight: 600;
  color: var(--ink);
}

.legend-meta {
  color: var(--muted);
}

.legend-reason {
  color: #a05a1f;
}

.legend-note {
  color: var(--muted);
  font-size: 0.92em;
  line-height: 1.4;
}

/* 归因固定在右下角：抽屉分屏、紧凑卡、全屏三种容器都跟着地图走，不被图例遮挡。 */
.map-attribution {
  position: absolute;
  right: 10px;
  bottom: 8px;
  z-index: 3;
  margin: 0;
  padding: 2px 6px;
  border-radius: 4px;
  background: rgb(255 255 255 / 82%);
  color: #4a5560;
  font-size: 10px;
  line-height: 1.4;
  pointer-events: none;
  white-space: nowrap;
}

.map-canvas.hidden {
  display: none;
}

.map-loading {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  pointer-events: none;
}

.map-placeholder {
  flex: 1;
  padding: 16px;
  font-size: 13px;
  color: var(--muted);
}

.map-placeholder ul {
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 8px;
}

.map-placeholder li {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ink);
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
</style>
