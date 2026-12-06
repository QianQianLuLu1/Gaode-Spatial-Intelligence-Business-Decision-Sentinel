<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { CandidateSite, Verdict } from '@/domain/site/types'
import { dataModeLabel, pick } from '@/domain/site/labels'
import { useLocale } from '@/i18n/useLocale'
import { readMapConfig, type AmapJsapiConfig } from '@/map/config'
import { createMap, type MapHandle } from '@/map/map'
import { renderOverlays } from '@/map/overlays'
import { buildLegend, type LegendItem, type LegendReason } from '@/map/legend'
import { createHeatController, heatPointsOf, type HeatController } from '@/map/heat'

const props = defineProps<{
  candidates: CandidateSite[]
  selectedId: string | null
  verdicts: Record<string, Verdict>
  compact?: boolean
}>()

const { locale, t } = useLocale()
const container = ref<HTMLElement | null>(null)
const config = ref<AmapJsapiConfig>(readMapConfig())
const status = ref<'loading' | 'ready' | 'disabled' | 'error'>('loading')
const message = ref(t('map.loading'))
const offline = ref(false)
const legend = ref<LegendItem[]>([])
const fullscreen = ref(false)
/* Loca 热力层：默认开；Loca 未加载成功时开关置灰并如实提示，不影响地图本体。 */
const heatVisible = ref(true)
const heatAvailable = ref(false)
let handle: MapHandle | null = null
let heat: HeatController | null = null

function toggleHeat(): void {
  heatVisible.value = !heatVisible.value
  heat?.setVisible(heatVisible.value)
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
  /* Loca 热力层独立于 clearMap：每次重绘后同步数据与可见性。 */
  heat?.update(heatPointsOf(props.candidates))
  heat?.setVisible(heatVisible.value)
}

async function setup() {
  /* 离线单文件没有服务端与高德 JSAPI 网络，如实提示，不发请求也不伪装成加载失败。 */
  if (typeof location !== 'undefined' && location.protocol === 'file:') {
    offline.value = true
    status.value = 'disabled'
    message.value = t('map.offline')
    redraw()
    return
  }
  if (!config.value.enabled) {
    status.value = 'disabled'
    message.value = t('map.noConfig')
    redraw()
    return
  }
  await nextTick()
  if (!container.value) return
  try {
    const center = props.candidates[0]?.lngLat ?? [112.987363, 28.194129]
    handle = await createMap(container.value, config.value, center)
    status.value = 'ready'
    /* Loca 热力层：加载失败返回 null，开关置灰并如实提示，不阻塞地图。 */
    heat = createHeatController(handle.map)
    heatAvailable.value = heat !== null
    redraw()
  } catch (err) {
    status.value = 'error'
    message.value = err instanceof Error ? err.message : t('map.loadFailed')
  }
}

onMounted(setup)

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

watch(locale, () => {
  message.value = offline.value ? t('map.offline') : message.value
  redraw()
})

onBeforeUnmount(() => {
  heat?.destroy()
  heat = null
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
          :class="{ 'heat-off': !heatVisible }"
          :disabled="!heatAvailable"
          :title="heatAvailable ? (heatVisible ? t('map.heatHide') : t('map.heatShow')) : t('map.heatUnavailable')"
          @click="toggleHeat"
        >
          {{ heatAvailable ? (heatVisible ? t('map.heatOn') : t('map.heatOff')) : t('map.heatUnavailable') }}
        </button>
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
      <div ref="container" class="map-canvas" :class="{ hidden: status === 'disabled' || status === 'error' }" />
      <p v-if="status === 'loading'" class="map-loading">{{ t('map.loading') }}</p>
      <ol v-if="legend.length" class="map-legend" :aria-label="t('map.legendAria')">
        <li v-for="item in legend" :key="item.id" :data-kind="item.kind">
          <span class="legend-label">{{ item.label }}</span>
          <span class="legend-meta">{{ pick(item.source, item.sourceEn, locale) }} · {{ timeText(item.asOf) }} · {{ dataModeLabel(item.dataMode, locale) }}</span>
          <span v-if="item.reason" class="legend-reason">{{ reasonText(item.reason) }}</span>
        </li>
      </ol>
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
  pointer-events: auto;
  font-size: 10px;
}

.map-stage {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 360px;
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
