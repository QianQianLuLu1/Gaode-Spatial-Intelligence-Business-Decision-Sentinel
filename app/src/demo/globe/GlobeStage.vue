<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { DemoCity, DemoGeoJSON } from '../types'
import { demoPalette } from './palette'
import { createWorldTexture } from './texture'

const props = withDefaults(defineProps<{
  world: DemoGeoJSON
  cities: DemoCity[]
  mode?: 'dark' | 'light'
}>(), { mode: 'dark' })

const host = ref<HTMLElement | null>(null)
const status = ref<'loading' | 'ready' | 'unsupported' | 'error'>('loading')
const message = ref('地球加载中…')

const R = 5.5
const DIST_START = 22
const DIST_MIN = 15
const DIST_MAX = 50

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let controls: OrbitControls | null = null
let observer: ResizeObserver | null = null
let frame = 0
let resumeTimer = 0
let canvasEl: HTMLCanvasElement | null = null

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

function dispose(): void {
  cancelAnimationFrame(frame)
  window.clearTimeout(resumeTimer)
  observer?.disconnect()
  observer = null
  host.value?.removeEventListener('keydown', onKeydown)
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
  renderer?.dispose()
  renderer?.forceContextLoss?.()
  renderer = null
  scene = null
  camera = null
  canvasEl?.remove()
  canvasEl = null
}

function setup(): void {
  if (!host.value) return
  const palette = demoPalette(props.mode)
  try {
    canvasEl = document.createElement('canvas')
    host.value.appendChild(canvasEl)
    renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: false, powerPreference: 'high-performance' })
  } catch (err) {
    canvasEl?.remove()
    canvasEl = null
    status.value = 'unsupported'
    message.value = '当前浏览器不支持 WebGL；可切到工作模式查看地图证据'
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

    const beaconGeo = new THREE.SphereGeometry(R * 0.014, 12, 10)
    const beaconMat = new THREE.MeshBasicMaterial({ color: palette.beacon, toneMapped: false })
    for (const city of props.cities) {
      const dot = new THREE.Mesh(beaconGeo, beaconMat)
      dot.position.copy(spherePoint(city.lon, city.lat, R * 1.012))
      scene.add(dot)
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
      if (controls) controls.autoRotate = false
    })
    controls.addEventListener('end', scheduleResume)

    observer = new ResizeObserver(resize)
    observer.observe(host.value)
    host.value.addEventListener('keydown', onKeydown)
    resize()

    renderer.render(scene, camera)
    status.value = 'ready'
    message.value = `地球已加载 · ${stats.features} 个国家 · ${props.cities.length} 个城市`
    animate()
  } catch (err) {
    status.value = 'error'
    message.value = `地球加载失败：${err instanceof Error ? err.message : String(err)}`
    dispose()
  }
}

onMounted(setup)
onBeforeUnmount(dispose)

watch(
  () => props.mode,
  () => {
    /* 主题切换在 P2-B 做完整重建；P2-A 只保证 prop 变化不静默失效 */
    if (status.value === 'ready') {
      dispose()
      status.value = 'loading'
      message.value = '地球加载中…'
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
      aria-label="可旋转、可缩放的三维地球；方向键旋转，加减号缩放"
    />
    <p id="globe-status" class="globe-status" :data-status="status">{{ message }}</p>
    <p class="globe-hint">拖拽旋转 · 滚轮缩放 · 方向键 / +/- 键盘操作</p>
  </div>
</template>

<style scoped>
.globe-stage {
  position: relative;
  min-height: 420px;
  border-radius: 14px;
  overflow: hidden;
  background: #0b1118;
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
  color: #d6dde2;
  font-size: 12px;
  pointer-events: none;
}

.globe-status[data-status='error'] {
  background: rgba(185, 71, 63, 0.9);
  color: #fff;
}

.globe-status[data-status='unsupported'] {
  background: rgba(198, 134, 26, 0.92);
  color: #1c211d;
}

.globe-hint {
  position: absolute;
  left: 14px;
  bottom: 12px;
  margin: 0;
  color: rgba(214, 221, 226, 0.66);
  font-size: 11px;
  pointer-events: none;
}

.globe-stage.mode-light {
  background: #eef1ec;
}

.globe-stage.mode-light .globe-status {
  background: rgba(255, 255, 255, 0.9);
  color: var(--ink);
}

.globe-stage.mode-light .globe-hint {
  color: var(--muted);
}
</style>
