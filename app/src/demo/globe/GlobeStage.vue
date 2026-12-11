<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { CandidateSite, Verdict } from '@/domain/site/types'
import type { DemoCity, DemoGeoJSON } from '../types'
import { demoPalette } from './palette'
import { createWorldTexture } from './texture'
import { clusterCenter, verdictColor } from './markers'
import { useLocale } from '@/i18n/useLocale'
import { recordLayerContext } from '@/telemetry'

const props = withDefaults(defineProps<{
  world: DemoGeoJSON
  cities: DemoCity[]
  candidates?: CandidateSite[]
  verdicts?: Record<string, Verdict>
  taskId?: string
  selectedId?: string | null
  selectedKind?: 'city' | 'task' | 'site' | null
  mode?: 'dark' | 'light'
}>(), {
  candidates: () => [],
  verdicts: () => ({}),
  taskId: '',
  selectedId: null,
  selectedKind: null,
  mode: 'dark',
})

const emit = defineEmits<{
  pick: [payload: { kind: 'city' | 'task'; id: string }]
}>()

const host = ref<HTMLElement | null>(null)
const { locale, t } = useLocale()
const status = ref<'loading' | 'ready' | 'unsupported' | 'error'>('loading')
const message = ref(t('globe.loading'))
const featureCount = ref(0)

const R = 5.5
const DIST_START = 22
const DIST_MIN = 15
const DIST_MAX = 50
const CLICK_SLOP = 6

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let controls: OrbitControls | null = null
let observer: ResizeObserver | null = null
let frame = 0
let resumeTimer = 0
let canvasEl: HTMLCanvasElement | null = null

const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
const pickables: THREE.Object3D[] = []
const cityMeshes = new Map<string, THREE.Object3D>()
let clusterGroup: THREE.Group | null = null
let focusTarget: THREE.Vector3 | null = null
let downPoint: { x: number; y: number } | null = null

/* 与 SphereGeometry 的 UV 约定对齐：u=0 在 x=-r，u 沿 +z 增长。
   不能直接套旧页 latLonToVec3（那套是给自建球面网格用的，差 90°）。 */
function spherePoint(lon: number, lat: number, radius: number): THREE.Vector3 {
  const phi = ((lon + 180) / 360) * Math.PI * 2
  const la = (lat * Math.PI) / 180
  const c = Math.cos(la)
  return new THREE.Vector3(
    -radius * Math.cos(phi) * c,
    radius * Math.sin(la),
    radius * Math.sin(phi) * c,
  )
}

function resize(): void {
  if (!host.value || !renderer || !camera) return
  const width = host.value.clientWidth || 1
  const height = host.value.clientHeight || 1
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setSize(width, height, false)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
}

function animate(): void {
  if (!renderer || !scene || !camera) return
  if (focusTarget) {
    camera.position.lerp(focusTarget, 0.12)
    if (camera.position.distanceTo(focusTarget) < 0.05) {
      camera.position.copy(focusTarget)
      focusTarget = null
    }
    camera.lookAt(0, 0, 0)
  }
  controls?.update()
  renderer.render(scene, camera)
  frame = requestAnimationFrame(animate)
}

function scheduleResume(): void {
  window.clearTimeout(resumeTimer)
  resumeTimer = window.setTimeout(() => {
    if (controls) controls.autoRotate = !prefersReducedMotion()
  }, 30_000)
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function onKeydown(event: KeyboardEvent): void {
  if (!camera || !controls) return
  const cam = camera
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    const angle = (event.key === 'ArrowLeft' ? 1 : -1) * 0.18
    cam.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle)
    cam.lookAt(0, 0, 0)
    controls.update()
    event.preventDefault()
    return
  }
  if (event.key === '+' || event.key === '=' || event.key === '-' || event.key === '_') {
    const scale = event.key === '+' || event.key === '=' ? 0.9 : 1.1
    const next = THREE.MathUtils.clamp(cam.position.length() * scale, DIST_MIN, DIST_MAX)
    cam.position.setLength(next)
    controls.update()
    event.preventDefault()
  }
}

/* 拾取只认信标本体：拖拽超过 6 px 视为转球，不触发选择。 */
function pickAt(clientX: number, clientY: number): { kind: 'city' | 'task'; id: string } | null {
  if (!camera || !canvasEl) return null
  const rect = canvasEl.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) return null
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
  raycaster.setFromCamera(pointer, camera)
  const hit = raycaster.intersectObjects(pickables, false)[0]
  const data = hit?.object.userData as { kind?: 'city' | 'task'; id?: string } | undefined
  if (!data?.kind || typeof data.id !== 'string') return null
  return { kind: data.kind, id: data.id }
}

function onPointerDown(event: PointerEvent): void {
  downPoint = { x: event.clientX, y: event.clientY }
}

function onPointerUp(event: PointerEvent): void {
  if (!downPoint) return
  const moved = Math.hypot(event.clientX - downPoint.x, event.clientY - downPoint.y)
  downPoint = null
  if (moved > CLICK_SLOP) return
  const hit = pickAt(event.clientX, event.clientY)
  if (hit) emit('pick', hit)
}

function onPointerMove(event: PointerEvent): void {
  if (!canvasEl || !renderer) return
  canvasEl.style.cursor = pickAt(event.clientX, event.clientY) ? 'pointer' : 'grab'
}

function applySelection(): void {
  for (const [id, mesh] of cityMeshes) {
    mesh.scale.setScalar(props.selectedKind === 'city' && props.selectedId === id ? 1.6 : 1)
  }
  if (clusterGroup) {
    clusterGroup.scale.setScalar(props.selectedKind === 'task' || props.selectedKind === 'site' ? 1.18 : 1)
  }
}

/** 相机飞到指定经纬度；非法输入直接忽略，不产生 NaN 位置。 */
function focus(lon: number, lat: number, distance = 18): void {
  if (!camera || !controls) return
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return
  const target = THREE.MathUtils.clamp(distance, DIST_MIN, DIST_MAX)
  focusTarget = spherePoint(lon, lat, target)
  controls.autoRotate = false
}

function dispose(): void {
  cancelAnimationFrame(frame)
  window.clearTimeout(resumeTimer)
  observer?.disconnect()
  observer = null
  host.value?.removeEventListener('keydown', onKeydown)
  canvasEl?.removeEventListener('pointerdown', onPointerDown)
  canvasEl?.removeEventListener('pointerup', onPointerUp)
  canvasEl?.removeEventListener('pointermove', onPointerMove)
  controls?.dispose()
  controls = null
  if (scene) {
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (mesh.geometry) mesh.geometry.dispose()
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined
      if (!material) return
      for (const item of Array.isArray(material) ? material : [material]) {
        const map = (item as THREE.MeshBasicMaterial).map
        map?.dispose()
        item.dispose()
      }
    })
  }
  if (renderer) recordLayerContext('webgl-renderer', 'dispose')
  renderer?.dispose()
  renderer?.forceContextLoss?.()
  renderer = null
  scene = null
  camera = null
  canvasEl?.remove()
  canvasEl = null
  pickables.length = 0
  cityMeshes.clear()
  clusterGroup = null
  focusTarget = null
  downPoint = null
}

function setup(): void {
  if (!host.value) return
  const palette = demoPalette(props.mode)
  try {
    canvasEl = document.createElement('canvas')
    host.value.appendChild(canvasEl)
    renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: false, powerPreference: 'high-performance' })
    recordLayerContext('webgl-renderer', 'create')
  } catch (err) {
    canvasEl?.remove()
    canvasEl = null
    status.value = 'unsupported'
    message.value = t('globe.unsupported')
    return
  }

  scene = new THREE.Scene()
  scene.background = new THREE.Color(palette.space)

  camera = new THREE.PerspectiveCamera(35, 1, 1, 60000)
  camera.position.copy(spherePoint(105, 25, DIST_START))
  camera.lookAt(0, 0, 0)

  try {
    const { canvas, stats } = createWorldTexture(props.world, 2048, palette)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())

    const globe = new THREE.Mesh(
      new THREE.SphereGeometry(R, 64, 48),
      new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
    )
    scene.add(globe)

    const beaconGeo = new THREE.SphereGeometry(R * 0.024, 12, 10)
    const beaconMat = new THREE.MeshBasicMaterial({ color: palette.beacon, toneMapped: false })
    /* 视觉信标只有 5 px 半径，另加一个不可见的命中球，避免“看得见却点不中”。 */
    const hitGeo = new THREE.SphereGeometry(R * 0.06, 8, 6)
    const hitMat = new THREE.MeshBasicMaterial({ visible: false })
    for (const city of props.cities) {
      const position = spherePoint(city.lon, city.lat, R * 1.012)
      const dot = new THREE.Mesh(beaconGeo, beaconMat)
      dot.position.copy(position)
      dot.userData = { kind: 'city', id: city.id }
      scene.add(dot)
      pickables.push(dot)
      cityMeshes.set(city.id, dot)

      const hit = new THREE.Mesh(hitGeo, hitMat)
      hit.position.copy(position)
      hit.userData = { kind: 'city', id: city.id }
      scene.add(hit)
      pickables.push(hit)
    }

    /* 三候选在球面尺度上不足 0.002 单位，合并为一个聚合信标：
       核心球 + 三段判定色环（go / supplement / drop 各 120°），不伪装成三个可分辨点。 */
    if (props.candidates.length > 0) {
      const [lon, lat] = clusterCenter(props.candidates)
      clusterGroup = new THREE.Group()
      clusterGroup.position.copy(spherePoint(lon, lat, R * 1.014))
      const normal = clusterGroup.position.clone().normalize()

      const core = new THREE.Mesh(
        new THREE.SphereGeometry(R * 0.022, 14, 12),
        new THREE.MeshBasicMaterial({ color: palette.beacon, toneMapped: false }),
      )
      core.userData = { kind: 'task', id: props.taskId }
      clusterGroup.add(core)
      pickables.push(core)

      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(R * 0.08, 8, 6),
        new THREE.MeshBasicMaterial({ visible: false }),
      )
      hit.userData = { kind: 'task', id: props.taskId }
      clusterGroup.add(hit)
      pickables.push(hit)

      const count = props.candidates.length
      for (let index = 0; index < count; index += 1) {
        const arc = new THREE.Mesh(
          new THREE.RingGeometry(R * 0.036, R * 0.046, 32, 1, (index * Math.PI * 2) / count, (Math.PI * 2) / count),
          new THREE.MeshBasicMaterial({ color: verdictColor(props.verdicts[props.candidates[index].id]), toneMapped: false, side: THREE.DoubleSide }),
        )
        arc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal)
        arc.userData = { kind: 'task', id: props.taskId }
        clusterGroup.add(arc)
        pickables.push(arc)
      }

      scene.add(clusterGroup)
    }

    controls = new OrbitControls(camera, canvas)
    controls.enablePan = false
    controls.enableDamping = true
    controls.dampingFactor = 0.06
    controls.minDistance = DIST_MIN
    controls.maxDistance = DIST_MAX
    controls.rotateSpeed = 0.5
    controls.zoomSpeed = 0.6
    controls.autoRotate = !prefersReducedMotion()
    controls.autoRotateSpeed = 0.5
    controls.addEventListener('start', () => {
      focusTarget = null
      if (controls) controls.autoRotate = false
    })
    controls.addEventListener('end', scheduleResume)

    observer = new ResizeObserver(resize)
    observer.observe(host.value)
    host.value.addEventListener('keydown', onKeydown)
    canvasEl.addEventListener('pointerdown', onPointerDown)
    canvasEl.addEventListener('pointerup', onPointerUp)
    canvasEl.addEventListener('pointermove', onPointerMove)
    resize()
    applySelection()

    renderer.render(scene, camera)
    status.value = 'ready'
    message.value = t('globe.loaded', { features: stats.features, cities: props.cities.length })
    featureCount.value = stats.features
    animate()
  } catch (err) {
    status.value = 'error'
    message.value = t('globe.failed', { message: err instanceof Error ? err.message : String(err) })
    dispose()
  }
}

onMounted(setup)
onBeforeUnmount(dispose)

defineExpose({ focus })

watch(
  () => [props.selectedId, props.selectedKind],
  () => applySelection(),
)

watch(locale, () => {
  if (status.value === 'ready') {
    message.value = t('globe.loaded', { features: featureCount.value, cities: props.cities.length })
  } else if (status.value === 'loading') {
    message.value = t('globe.loading')
  } else if (status.value === 'unsupported') {
    message.value = t('globe.unsupported')
  }
})

watch(
  () => props.mode,
  () => {
    if (status.value === 'ready') {
      dispose()
      status.value = 'loading'
      message.value = t('globe.loading')
      setup()
    }
  },
)
</script>

<template>
  <div class="globe-stage" :class="`mode-${mode}`">
    <div
      ref="host"
      class="globe-host"
      tabindex="0"
      role="img"
      :aria-label="t('globe.aria')"
    />
    <p id="globe-status" class="globe-status" :data-status="status">{{ message }}</p>
    <p class="globe-hint">{{ t('globe.hint') }}</p>
  </div>
</template>

<style scoped>
.globe-stage {
  position: relative;
  min-height: 420px;
  border-radius: 14px;
  overflow: hidden;
  background: var(--color-stage-dark);
}

.globe-host {
  position: absolute;
  inset: 0;
  outline: none;
}

.globe-host :deep(canvas) {
  display: block;
  width: 100%;
  height: 100%;
}

.globe-host:focus-visible {
  box-shadow: inset 0 0 0 2px var(--accent);
}

.globe-status {
  position: absolute;
  left: 14px;
  top: 12px;
  margin: 0;
  padding: 4px 10px;
  border-radius: 999px;
  background: rgba(11, 17, 24, 0.72);
  color: var(--color-stage-ink);
  font-size: 12px;
  pointer-events: none;
}

.globe-status[data-status='error'] {
  background: rgba(185, 71, 63, 0.9);
  color: var(--color-card);
}

.globe-status[data-status='unsupported'] {
  background: rgba(198, 134, 26, 0.92);
  color: var(--color-ink);
}

.globe-hint {
  position: absolute;
  left: 14px;
  bottom: 12px;
  margin: 0;
  color: rgba(214, 221, 226, 0.66);
  font-size: var(--text-meta);
  pointer-events: none;
}

.globe-stage.mode-light {
  background: var(--color-primary-soft);
}

.globe-stage.mode-light .globe-status {
  background: rgba(255, 255, 255, 0.9);
  color: var(--ink);
}

.globe-stage.mode-light .globe-hint {
  color: var(--muted);
}
</style>
