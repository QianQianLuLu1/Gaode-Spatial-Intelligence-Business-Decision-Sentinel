<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import type { CandidateSite, Verdict } from '@/domain/site/types'
import { dataModeLabel, pick } from '@/domain/site/labels'
import { useLocale } from '@/i18n/useLocale'
import { dispatch, registerEscapeDismisser, useViewState } from '@/composables/viewMachine'
import { readMapConfig, type AmapJsapiConfig } from '@/map/config'
import { markJsapiFailed, markJsapiReady, markLocaUnavailable, markSketch } from '@/map/capabilities'
import { MapSecurityError, getLoca } from '@/map/loader'
import { type MapHandle } from '@/map/map'
import { acquireMap, releaseMap, resumeMap, pauseMap } from '@/map/runtime'
import { createBaseLayerController, createTrafficLayer, setBuildingsVisible, type BaseMode, type TrafficLayerController } from '@/map/layers'
import { CAMERA_PRESETS, accessBearing, cameraFor, describeView, readView, recordView, type CameraPreset, type PitchPreset, type ViewEvidence } from '@/map/view-evidence'
import { markMapInstance, recordGeEvent } from '@/debug'
import { renderOverlays } from '@/map/overlays'
import { buildLegend, type LegendItem, type LegendReason } from '@/map/legend'
import { attributionLine } from '@/map/compliance'
import {
  LOCA_LAYER_IDS,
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
  /** 深链直达俯仰角：只接受 PITCH_PRESETS 里的档位，地图就绪后应用一次。 */
  pitch?: PitchPreset | null
  /** 宿主让位中（GC-6）：地图不是当前舞台，不写相机、不记视角证据。 */
  suspended?: boolean
}>()

const emit = defineEmits<{
  ready: [map: unknown]
  'focus-evidence': [hit: LocaPickResult]
  'focus-layer': [layerId: LocaLayerId]
}>()

const { locale, t } = useLocale()
/* 归因固定悬浮在地图右下角；审图号未核实只显示「待核实」，不填号。
   文案随语言切换：中文走官方口径，英文不再残留中文字符。 */
const attribution = computed(() => attributionLine(locale.value))
const container = ref<HTMLElement | null>(null)
const config = ref<AmapJsapiConfig>(readMapConfig())
const status = ref<'loading' | 'ready' | 'disabled' | 'error'>('loading')
const message = ref(t('map.loading'))
/* 宿主尺寸守门：报告面板/窄屏隐藏时容器是 0×0，此时不得 resize、不得写图层。
   地图实例保留（GC-6 隐藏不卸载），只暂停渲染，恢复可见后再重算。 */
const hostSize = ref({ width: 0, height: 0 })
const hostHidden = computed(() => hostSize.value.width <= 0 || hostSize.value.height <= 0)
let hostObserver: ResizeObserver | null = null
let setupStarted = false
const offline = ref(false)
const legend = ref<LegendItem[]>([])
const fullscreen = ref(false)
/* L3 证据图层（单 Loca 容器）：点位/热力默认开，柱体随俯仰，路径无数据则不可用；
   Loca 不可用时开关如实置灰，不影响地图本体与判定。 */
const layerOn = ref<Record<LocaLayerId, boolean>>({ poi: true, heat: true, prism: true, path: true, grid: false, district: true, link: true })
const layerStats = ref<LocaLayerStat[]>([])
const locaAvailable = ref(false)
const locaLayers = LOCA_LAYER_IDS
/* L2 3D 研判：三档 pitch、楼块开关默认开、路况默认关；不可用时如实标 unavailable。 */
const view = ref<ViewEvidence | null>(null)
/* 当前镜头预设：只用于按钮高亮与「主轴缺失」提示，不参与判定。 */
const activePreset = ref<CameraPreset['id'] | null>(null)
const presetProxy = ref(false)
const buildingsOn = ref(true)
const trafficOn = ref(false)
const trafficAvailable = ref(true)
/* 底图模式：标准/卫星；卫星不可用时按钮标 unavailable，不静默切回。 */
const baseMode = ref<BaseMode>('standard')
const baseAvailable = ref(true)
let handle: MapHandle | null = null
let loca: LocaEvidenceController | null = null
let traffic: TrafficLayerController | null = null
let baseLayers: ReturnType<typeof createBaseLayerController> = null
/* 程序化切换镜头时高德会做缓动，缓动期间的中间帧不得当成视角证据。 */
let settling = false
let settleTimer: number | null = null

/** 读容器实际像素尺寸：隐藏时 clientWidth/Height 为 0。 */
function measureHost(): { width: number; height: number } {
  const el = container.value
  return el ? { width: el.clientWidth, height: el.clientHeight } : { width: 0, height: 0 }
}

/** 尺寸变化：0×0 暂停 Loca；从隐藏恢复时重算视口并重画（不重建实例）。 */
function onHostResize(): void {
  const wasHidden = hostHidden.value
  hostSize.value = measureHost()
  if (hostHidden.value) {
    loca?.pause()
    return
  }
  if (!wasHidden) return
  if (!handle) {
    void setup()
    return
  }
  handle.resize()
  loca?.resume()
  redraw()
}

/** 尺寸观察器：只观察地图画布容器，0×0 与恢复都由它统一收口。 */
function observeHost(): void {
  const el = container.value
  if (!el || typeof ResizeObserver === 'undefined') return
  hostSize.value = measureHost()
  hostObserver = new ResizeObserver(() => onHostResize())
  hostObserver.observe(el)
}

function disconnectHost(): void {
  hostObserver?.disconnect()
  hostObserver = null
}

/* 相机态由视图状态机持有（GC-4）：2d = 平视、3d = 斜视、god = 演示地球舞台。
   这里只做地图侧落地与读取，不再自己按 pitch 分类。 */
const machine = useViewState()
const cameraMode = computed(() => machine.value.camera)
/* 平视 / 斜视两档俯仰。视图模式保持 viewMode:'3D' 不变：
   官方核对（work/AMAP-LOCA-API-CHECK.md 二.2）要求地图必须是 3D，否则 LOCA 图层失去高度信息。 */
const FLAT_PITCH = 0
const OBLIQUE_PITCH = 45

function captureView(reason: string): void {
  /* 0×0 时 map.getCenter() 会构造 LngLat(NaN, NaN) 抛错：隐藏期间不写视角证据。 */
  if (props.suspended || hostHidden.value) return
  view.value = readView(handle?.map ?? null)
  if (view.value) {
    dispatch({ type: 'camera/set', camera: view.value.pitch > 0 ? '3d' : '2d', source: 'map', reason })
  }
  recordView(view.value, reason, machine.value.camera)
}

/**
 * 缓动结束再记录视角：固定 900ms 会在地图较慢时抓到中间帧（实测 19.7°），
 * 这里按 150ms 轮询俯仰是否到位，最多约 2.4s；超时就按实际值记录，不阻塞交互。
 */
function settleTo(targetPitch: number, reason: string, attempt = 0): void {
  if (settleTimer !== null) window.clearTimeout(settleTimer)
  settleTimer = window.setTimeout(() => {
    settleTimer = null
    if (props.suspended || hostHidden.value) {
      settling = false
      return
    }
    const actual = readView(handle?.map ?? null)?.pitch
    if (typeof actual === 'number' && Math.abs(actual - targetPitch) > 1 && attempt < 15) {
      settleTo(targetPitch, reason, attempt + 1)
      return
    }
    settling = false
    captureView(reason)
  }, 150)
}

/**
 * 四个业务镜头：一次同时设缩放/俯仰/旋转并切换配套图层。
 * 主轴优先取当前候选的步行 LineString；取不到时旋转回落 0 并标 proxy（不假装有主轴）。
 */
function applyCameraPreset(id: CameraPreset['id']): void {
  if (!handle || props.suspended || hostHidden.value) return
  const candidate = props.candidates.find((item) => item.id === props.selectedId) ?? props.candidates[0] ?? null
  const camera = cameraFor(id, accessBearing(candidate))
  try {
    settling = true
    handle.map.setZoom(camera.zoom)
    handle.map.setPitch(camera.pitch)
    handle.map.setRotation(camera.rotation)
    for (const layerId of locaLayers) {
      const wanted = camera.layers[layerId as keyof CameraPreset['layers']]
      if (typeof wanted !== 'boolean') continue
      layerOn.value[layerId] = wanted
      loca?.setVisible(layerId, wanted)
    }
    activePreset.value = id
    presetProxy.value = camera.rotationSource === 'proxy'
    settleTo(camera.pitch, `preset-${id}`)
  } catch {
    settling = false
    /* 镜头设置失败不改变已有证据。 */
  }
}

function applyPitch(preset: PitchPreset): void {
  if (!handle || props.suspended || hostHidden.value) return
  try {
    settling = true
    handle.map.setPitch(preset)
    settleTo(preset, `pitch-${preset}`)
  } catch {
    settling = false
    /* 镜头设置失败不改变已有证据。 */
  }
}

/** 显式切 2D / 3D：只改俯仰档位，视图模式与图层可见性都不动。 */
function applyCameraMode(next: '2d' | '3d'): void {
  if (!handle || props.suspended || hostHidden.value) return
  const target = next === '2d' ? FLAT_PITCH : OBLIQUE_PITCH
  try {
    settling = true
    handle.map.setPitch(target)
    dispatch({ type: 'camera/set', camera: next, source: 'map', reason: `camera-${next}` })
    /* 离开了任何镜头预设：预设高亮不能再留着，否则按钮状态与实际镜头不符。 */
    activePreset.value = null
    presetProxy.value = false
    settleTo(target, `camera-${next}`)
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

/** 底图切换：只有官方 setLayers 成功才改状态；失败把按钮标为不可用，不留「看起来切了」的假象。 */
function setBaseMode(mode: BaseMode): void {
  if (baseMode.value === mode) return
  const ok = baseLayers ? baseLayers.setMode(mode) : false
  if (ok) baseMode.value = mode
  else baseAvailable.value = false
}

function toggleTraffic(): void {  if (!traffic) {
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

function cameraLabel(id: CameraPreset['id']): string {
  return {
    overview: t('map.cameraOverview'),
    street: t('map.cameraStreet'),
    entrance: t('map.cameraEntrance'),
    rivals: t('map.cameraRivals'),
  }[id]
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
    grid: t('map.layerGrid'),
    district: t('map.layerDistrict'),
    link: t('map.layerLink'),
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
  const stat = statOf(id)
  /* 无数据不是「灰掉不解释」：把原因码写进 title，与图例里的原因同源。 */
  if (stat.features === 0) return t('map.layerNoDataReason', { code: stat.reason })
  if (id === 'prism') return t('map.prismHint')
  return t('map.layerHint')
}

function layerFrozen(stat: LocaLayerStat): string {
  if (stat.reason === 'SIMPLIFIED' && stat.features > 0) return ` · ${t('map.simplifiedNote')}`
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
  if (!loca || hostHidden.value) return
  loca.update(props.candidates, { pitch: currentPitch(), scores: props.scores })
  for (const id of locaLayers) loca.setVisible(id, layerOn.value[id])
  layerStats.value = loca.stats()
}

/* 工具条只留三个高频动作，参数进弹出层：11 个按钮平铺时 375 px 宽下点不准也读不清。 */
const panel = ref<'view' | 'layers' | null>(null)

function togglePanel(next: 'view' | 'layers'): void {
  panel.value = panel.value === next ? null : next
}

const layersOn = computed(
  () => locaLayers.filter((id) => layerOn.value[id] && statOf(id).features > 0).length,
)

function fitCandidates(): void {
  handle?.fitView?.()
}

function onLegendItem(item: LegendItem): void {
  if (!item.layerId) return
  toggleLayer(item.layerId)
  emit('focus-layer', item.layerId)
}

/* 全屏切换：fixed 铺满视口；ESC 退出；退出/进入后触发 resize 让高德画布自适应。 */
function toggleFullscreen(): void {
  fullscreen.value = !fullscreen.value
  window.setTimeout(() => handle?.resize(), 60)
}

/* Esc 走机器的唯一 window 监听：气泡与全屏各登记一个 dismisser，
   LIFO 先于 pop()，所以 Esc 不会越过它们去退返回栈。 */
let offDismisser: (() => void) | null = null

function attachDismisser(): void {
  offDismisser?.()
  offDismisser = registerEscapeDismisser(
    () => panel.value !== null || fullscreen.value,
    () => {
      if (panel.value) {
        panel.value = null
        return
      }
      fullscreen.value = false
      window.setTimeout(() => handle?.resize(), 60)
    },
  )
}

function detachDismisser(): void {
  offDismisser?.()
  offDismisser = null
}

onMounted(attachDismisser)
onBeforeUnmount(detachDismisser)
/* 统一入口用 KeepAlive 缓存两种模式：切走只触发 onDeactivated，dismisser 要自己摘掉。 */
onActivated(attachDismisser)
onDeactivated(detachDismisser)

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
  /* 0×0 时不写覆盖物：AMap 的 lngLatToContainer 在零尺寸下会构造 Pixel(NaN, NaN)。
     图例照常更新，恢复可见后 onHostResize() 会补一次 redraw。 */
  if (!handle || hostHidden.value) return
  renderOverlays(handle, items, props.selectedId, locale.value)
  legend.value = buildLegend(legendItems, locale.value)
  /* L3 证据图层独立于 clearMap：每次重绘后同步数据与可见性。 */
  syncLoca()
}

async function setup() {
  if (setupStarted) return
  setupStarted = true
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
  if (!container.value) {
    setupStarted = false
    return
  }
  hostSize.value = measureHost()
  /* 不可见（0×0）就不建图：零尺寸下建 AMap.Map / Loca 容器会按 0 视口投影抛 NaN。
     等尺寸观察器报出首次可见尺寸后再进来建图。 */
  if (hostHidden.value) {
    setupStarted = false
    return
  }
  try {
    const center = props.candidates[0]?.lngLat ?? [112.987363, 28.194129]
    /* S2：经 MapRuntime 申请地图。已存在则复用并计数，不重建 AMap.Map 实例。
       模式切换只调 setCamera/setLayers，销毁只发生在引用计数归零时。 */
    const runtime = await acquireMap(container.value, config.value, center)
    handle = runtime.handle
    status.value = 'ready'
    /* L3 证据图层：单 Loca 容器；加载失败返回 null，开关置灰并如实提示，不阻塞地图。 */
    loca = createLocaEvidenceController(handle.map)
    locaAvailable.value = loca !== null
    /* 建图期间容器若已被隐藏（报告面板在 setup 后立刻打开），先把 Loca 渲染循环停掉。 */
    if (hostHidden.value) loca?.pause()
    /* LOCA 是否真到位以适配器为准：灯不预支绿灯。 */
    markJsapiReady(locaAvailable.value)
    /* 适配器建不起来时区分“没加载到 Loca”与“类名/参数不匹配”。 */
    if (!locaAvailable.value) markLocaUnavailable(getLoca() ? 'API_MISMATCH' : 'LOAD_FAILED')
    traffic = createTrafficLayer(handle.AMap, handle.map)
    trafficAvailable.value = traffic !== null
    baseLayers = createBaseLayerController(handle.AMap, handle.map)
    baseAvailable.value = baseLayers !== null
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
    /* 建图实例计数：P1-2/P1-4 用它证明切换抽屉与图层不重建地图。
       ID 必须能区分实例：固定字符串无法回答「有没有重建过」这个问题。 */
    markMapInstance(`map-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`)
    captureView('init')
    emit('ready', handle.map)
    redraw()
    /* 深链要求的角度在地图就绪后才能落地；失败只回落到当前角度，不报错。 */
    if (typeof props.pitch === 'number') applyPitch(props.pitch)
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

onMounted(() => {
  observeHost()
  void setup()
})

/* ControlBar（旋转）/ ToolBar（缩放）：官方 AMap.plugin 异步挂载，位置固定在抽屉右上角。
   控件加载失败不影响地图本体与镜头证据，只记录调试事件。 */
function attachNavigationControls(amap: any, map: any): void {
  try {
    amap.plugin(['AMap.ControlBar', 'AMap.ToolBar'], () => {
      try {
        map.addControl(new amap.ControlBar({ position: { top: '12px', right: '12px' } }))
        map.addControl(new amap.ToolBar({ position: { top: '84px', right: '12px' } }))
      } catch {
        recordView(readView(map), 'controls-failed', machine.value.camera)
      }
    })
  } catch {
    recordView(readView(map), 'controls-failed', machine.value.camera)
  }
}

/* 镜头变化 → 视角证据。moveend/zoomend/rotateend/pitchchange 覆盖拖拽、缩放、旋转、俯仰。 */
let cameraTimer: number | null = null
function bindCameraEvents(map: any): void {
  const handler = (): void => {
    if (settling || hostHidden.value) return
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
    if (candidate && handle && !props.suspended) handle.setCenter(candidate.lngLat)
    redraw()
  },
)

watch(
  () => props.focus,
  (next) => {
    if (next && handle && !props.suspended) handle.setCenter(next.lngLat)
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

watch(
  () => props.pitch,
  (next) => {
    if (typeof next === 'number') applyPitch(next)
  },
)

watch(locale, () => {
  message.value = offline.value ? t('map.offline') : message.value
  redraw()
})

/* S2 让位规则：弹窗打开 → pause（停 LOCA 动画与轮询，地图保持最后帧不黑屏）；
   关闭 → resume + resize（弹窗开合改变了可视区高度，不 resize 点位会跑出视口）。
   镜头不变——让位不应改变用户正在看的位置。 */
watch(
  () => machine.value.dialog,
  (dialog) => {
    if (dialog === 'none') resumeMap()
    else pauseMap()
  },
)

onBeforeUnmount(() => {
  disconnectHost()
  container.value?.removeEventListener('click', onContainerClick)
  loca?.destroy()
  loca = null
  traffic?.destroy()
  traffic = null
  baseLayers?.destroy()
  baseLayers = null
  if (cameraTimer !== null) window.clearTimeout(cameraTimer)
  if (settleTimer !== null) window.clearTimeout(settleTimer)
  /* S2：释放引用而非直接销毁。引用计数归零时 MapRuntime 才真正 destroy，
     这样 KeepAlive 之外的卸载路径（路由离开、缓存淘汰）也不会无谓重建地图。 */
  handle = null
  releaseMap()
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
          <span class="dot" :style="{ background: verdicts[candidate.id] === 'go' ? 'var(--color-primary)' : verdicts[candidate.id] === 'drop' ? 'var(--color-destructive)' : 'var(--color-accent)' }" />
          {{ pick(candidate.name, candidate.nameEn, locale) }} · {{ candidate.lngLat[0] }}, {{ candidate.lngLat[1] }}
        </li>
      </ul>
    </div>

    <div class="map-stage">
      <div v-show="status === 'ready'" class="map-tools">
        <div class="tools-actions" role="group" :aria-label="t('map.judge3d')">
          <button
            type="button"
            class="tool-action"
            :class="{ active: panel === 'view' }"
            :aria-expanded="panel === 'view'"
            aria-controls="map-tools-view"
            :title="t('map.pitchHint')"
            @click="togglePanel('view')"
          >
            <span>{{ t('map.judge3d') }}</span>
            <span class="tool-state">{{ view ? t('map.pitchPreset', { deg: view.pitch }) : t('map.pitchHint') }}</span>
          </button>
          <button
            type="button"
            class="tool-action"
            :class="{ active: panel === 'layers' }"
            :aria-expanded="panel === 'layers'"
            aria-controls="map-tools-layers"
            @click="togglePanel('layers')"
          >
            <span>{{ t('map.evidenceLayers') }}</span>
            <span class="tool-state">{{ layersOn }}/{{ locaLayers.length }}</span>
          </button>
          <button type="button" class="tool-action" :title="t('map.locateHint')" @click="fitCandidates">
            <span>{{ t('map.locate') }}</span>
            <span class="tool-state">{{ candidates.length }}</span>
          </button>
        </div>

        <div v-if="panel === 'view'" id="map-tools-view" class="tools-popover" role="group" :aria-label="t('map.judge3d')">
          <div class="popover-row">
            <span class="tools-label">{{ t('map.viewModeGroup') }}</span>
            <button
              type="button"
              class="tool-btn"
              :class="{ active: cameraMode === '2d' }"
              :aria-pressed="cameraMode === '2d'"
              :disabled="cameraMode === 'god'"
              :title="cameraMode === 'god' ? t('map.viewModeGodHint') : t('map.viewModeHint')"
              @click="applyCameraMode('2d')"
            >
              {{ t('map.viewMode2d') }}
            </button>
            <button
              type="button"
              class="tool-btn"
              :class="{ active: cameraMode === '3d' }"
              :aria-pressed="cameraMode === '3d'"
              :disabled="cameraMode === 'god'"
              :title="cameraMode === 'god' ? t('map.viewModeGodHint') : t('map.viewModeHint')"
              @click="applyCameraMode('3d')"
            >
              {{ t('map.viewMode3d') }}
            </button>
          </div>
          <div class="popover-row">
            <span class="tools-label">{{ t('map.cameraGroup') }}</span>
            <button
              v-for="preset in CAMERA_PRESETS"
              :key="preset.id"
              type="button"
              class="tool-btn"
              :class="{ active: activePreset === preset.id }"
              :aria-pressed="activePreset === preset.id"
              :title="t('map.cameraHint')"
              @click="applyCameraPreset(preset.id)"
            >
              {{ cameraLabel(preset.id) }}
            </button>
          </div>
          <p v-if="presetProxy" class="tools-note">{{ t('map.cameraProxy') }}</p>
          <div class="popover-row">
            <span class="tools-label">{{ t('map.baseGroup') }}</span>
            <button
              type="button"
              class="tool-btn"
              :class="{ active: baseMode === 'standard' }"
              :aria-pressed="baseMode === 'standard'"
              :disabled="!baseAvailable"
              @click="setBaseMode('standard')"
            >
              {{ t('map.baseStandard') }}
            </button>
            <button
              type="button"
              class="tool-btn"
              :class="{ active: baseMode === 'satellite', unavailable: !baseAvailable }"
              :aria-pressed="baseMode === 'satellite'"
              :disabled="!baseAvailable"
              :title="baseAvailable ? t('map.baseHint') : t('map.layerUnavailable')"
              @click="setBaseMode('satellite')"
            >
              {{ baseAvailable ? t('map.baseSatellite') : t('map.layerUnavailable') }}
            </button>
          </div>
          <div class="popover-row">
            <button type="button" class="tool-btn" :class="{ active: buildingsOn }" :aria-pressed="buildingsOn" @click="toggleBuildings">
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
          </div>
          <p class="view-evidence">{{ t('map.viewEvidence') }} {{ viewText() }}</p>
        </div>

        <div v-if="panel === 'layers'" id="map-tools-layers" class="tools-popover" role="group" :aria-label="t('map.evidenceLayers')">
          <div class="popover-row wrap">
            <button
              v-for="id in locaLayers"
              :key="id"
              type="button"
              class="tool-btn"
              role="switch"
              :aria-checked="Boolean(layerOn[id] && statOf(id).features > 0)"
              :class="{ active: layerOn[id] && statOf(id).features > 0, unavailable: !statOf(id).features }"
              :disabled="!locaAvailable || !statOf(id).features"
              :title="layerHint(id)"
              @click="toggleLayer(id)"
            >
              {{ layerLabel(id) }}
              {{ statOf(id).features ? `${statOf(id).features} ${layerOn[id] ? t('map.on') : t('map.off')}${layerFrozen(statOf(id))}` : locaAvailable ? t('map.layerNoData') : t('map.layerUnavailable') }}
            </button>
          </div>
          <p class="tools-note">{{ t('map.layersNote') }}</p>
        </div>
      </div>
      <div ref="container" class="map-canvas" :class="{ hidden: status === 'disabled' || status === 'error' }" />
      <p v-if="status === 'loading'" class="map-loading">{{ t('map.loading') }}</p>
      <ol v-show="legend.length" class="map-legend" :aria-label="t('map.legendAria')">
        <li
          v-for="item in legend"
          :key="item.id"
          :data-kind="item.kind"
          :class="{ clickable: item.layerId }"
          :tabindex="item.layerId ? 0 : -1"
          :role="item.layerId ? 'button' : undefined"
          :aria-label="item.layerId ? t('map.legendToggle', { label: item.label }) : undefined"
          @click="onLegendItem(item)"
          @keydown.enter.prevent="onLegendItem(item)"
          @keydown.space.prevent="onLegendItem(item)"
        >
          <span class="legend-label">{{ item.label }}</span>
          <span class="legend-meta">{{ pick(item.source, item.sourceEn, locale) }} · {{ timeText(item.asOf) }} · {{ dataModeLabel(item.dataMode, locale) }}</span>
          <span v-if="item.reason" class="legend-reason">{{ reasonText(item.reason) }}</span>
        </li>
        <li class="legend-note">{{ t('map.legendProxyNote') }}</li>
      </ol>
      <!-- 归因常驻（GC-6 四区之一）：隐藏而不是卸载。文案与位置一律不动，H-05 未决。 -->
      <p v-show="status === 'ready'" class="map-attribution" :title="t('map.attributionHint')">{{ attribution }}</p>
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
  font-size: var(--text-meta);
}

/* 紧凑地图只有 240 px 高：弹出层内部滚动，绝不把地图挤没。 */
.map-panel.compact .tools-popover {
  max-height: 176px;
  overflow-y: auto;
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
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  /* 三个动作一行放得下，不再横向滚动：滚动条会把「图层」藏到屏幕外。 */
  max-width: calc(100% - 96px);
}

.tools-actions {
  display: flex;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgb(255 255 255 / 92%);
  box-shadow: 0 2px 10px rgb(0 0 0 / 6%);
}

/* 一级动作：主指/触控都至少 44 px 高，避免 375 px 宽下点错。 */
.tool-action {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 1px;
  min-height: var(--touch-target);
  padding: 4px 10px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--ink);
  font-family: inherit;
  font-size: var(--text-meta);
  cursor: pointer;
}

.tool-action.active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}

.tool-action:focus-visible,
.tool-btn:focus-visible,
.map-legend li.clickable:focus-visible {
  outline: none;
  box-shadow: var(--focus-ring);
}

.tool-state {
  font-size: var(--text-meta);
  color: var(--muted);
  white-space: nowrap;
}

.tools-popover {
  display: grid;
  gap: 6px;
  width: min(320px, 100%);
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgb(255 255 255 / 96%);
  box-shadow: 0 6px 18px rgb(0 0 0 / 10%);
}

.popover-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: nowrap;
}

.popover-row.wrap {
  flex-wrap: wrap;
}

.tools-label {
  color: var(--muted);
  font-size: var(--text-meta);
}

.tools-note {
  margin: 0;
  color: var(--muted);
  font-size: var(--text-meta);
  line-height: 1.4;
}

.tool-btn {
  min-height: var(--touch-target);
  padding: var(--space-1) var(--space-2);
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--color-card);
  color: var(--ink);
  font-size: var(--text-meta);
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
  margin: 0;
  color: var(--muted);
  font-size: var(--text-meta);
  white-space: normal;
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
  font-size: var(--text-meta);
  line-height: 1.45;
  /* 图例现在可点：不再 pointer-events:none，点行即显隐对应图层。 */
  pointer-events: auto;
}

.map-legend li.clickable {
  cursor: pointer;
  border-radius: 4px;
  padding: 4px 6px;
  margin: 0 -6px;
}

.map-legend li.clickable:hover {
  background: var(--accent-soft);
}

.map-legend li {
  display: grid;
  gap: 1px;
  padding: var(--space-1) 0;
  /* 图例行可点：行高撑到触控下限，避免在平板上点中相邻图层。 */
  min-height: var(--touch-target);
  align-content: center;
  border-top: 1px dashed rgb(0 0 0 / 6%);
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
  color: var(--color-accent-strong);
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
  color: var(--color-ink-deep);
  font-size: var(--text-meta);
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
