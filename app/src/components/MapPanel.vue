<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { CandidateSite, Verdict } from '@/domain/site/types'
import { readMapConfig, type AmapJsapiConfig } from '@/map/config'
import { createMap, type MapHandle } from '@/map/map'
import { renderOverlays } from '@/map/overlays'

const props = defineProps<{
  candidates: CandidateSite[]
  selectedId: string | null
  verdicts: Record<string, Verdict>
}>()

const container = ref<HTMLElement | null>(null)
const config = ref<AmapJsapiConfig>(readMapConfig())
const status = ref<'loading' | 'ready' | 'disabled' | 'error'>('loading')
const message = ref('')
let handle: MapHandle | null = null

function redraw() {
  if (!handle) return
  renderOverlays(
    handle,
    props.candidates.map((candidate) => ({
      candidate,
      verdict: props.verdicts[candidate.id] ?? 'supplement',
    })),
    props.selectedId,
  )
}

async function setup() {
  if (!config.value.enabled) {
    status.value = 'disabled'
    message.value = '未注入 JSAPI 配置，当前为坐标列表模式'
    return
  }
  await nextTick()
  if (!container.value) return
  try {
    const center = props.candidates[0]?.lngLat ?? [112.987363, 28.194129]
    handle = await createMap(container.value, config.value, center)
    status.value = 'ready'
    redraw()
  } catch (err) {
    status.value = 'error'
    message.value = err instanceof Error ? err.message : '地图加载失败'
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

onBeforeUnmount(() => {
  handle?.destroy()
  handle = null
})
</script>

<template>
  <section class="map-panel">
    <header>
      <h3>地图证据视图</h3>
      <el-tag size="small" :type="status === 'ready' ? 'success' : status === 'error' ? 'danger' : 'warning'">
        {{ status === 'ready' ? '3D 已加载' : status === 'disabled' ? '未启用' : status === 'error' ? '加载失败' : '加载中' }}
      </el-tag>
    </header>

    <div v-if="status === 'disabled' || status === 'error'" class="map-placeholder">
      <p>{{ message }}</p>
      <ul>
        <li v-for="candidate in candidates" :key="candidate.id">
          <span class="dot" :style="{ background: verdicts[candidate.id] === 'go' ? '#1f8f5f' : verdicts[candidate.id] === 'drop' ? '#b9473f' : '#c6861a' }" />
          {{ candidate.name }} · {{ candidate.lngLat[0] }}, {{ candidate.lngLat[1] }}
        </li>
      </ul>
    </div>

    <div ref="container" class="map-canvas" :class="{ hidden: status === 'disabled' || status === 'error' }" />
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
  background: #f7f8f7;
}

header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 1px solid var(--line);
  background: #fff;
}

h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.map-canvas {
  flex: 1;
  min-height: 360px;
}

.map-canvas.hidden {
  display: none;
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
