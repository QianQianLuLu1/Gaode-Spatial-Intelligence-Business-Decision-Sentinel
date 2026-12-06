<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import GlobeStage from './globe/GlobeStage.vue'
import { loadDemoData, type DemoData } from './data'

const data = ref<DemoData | null>(null)
const loading = ref(true)
const error = ref('')
let controller: AbortController | null = null

async function load(): Promise<void> {
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  error.value = ''
  try {
    data.value = await loadDemoData(controller.signal)
  } catch (err) {
    if (controller.signal.aborted) return
    error.value = err instanceof Error ? err.message : String(err)
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

onMounted(load)
onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <div class="demo-shell">
    <header class="demo-topbar">
      <div class="demo-brand">
        <span class="mark">Q</span>
        <div>
          <strong>城市气候风险哨兵</strong>
          <small>演示模式 · 三维地球</small>
        </div>
        <span class="mode-tag">演示</span>
      </div>
      <a class="work-link" href="/">← 工作模式</a>
    </header>

    <main class="demo-main">
      <section class="stage-pane" aria-label="三维地球">
        <GlobeStage v-if="data" :world="data.world" :cities="data.cities" />
        <div v-else-if="loading" class="stage-placeholder">正在加载地球数据…</div>
        <div v-else class="stage-placeholder error">
          <p>{{ error }}</p>
          <button type="button" @click="load">重试</button>
        </div>
      </section>

      <aside class="side-pane" aria-label="演示说明">
        <p class="eyebrow">DEMO MODE</p>
        <h1>{{ data?.exhibition.title || '高德空间智能商业决策哨兵' }}</h1>
        <p class="subtitle">{{ data?.exhibition.subtitle || '同一份空间数据，三种经营判断' }}</p>

        <ul v-if="data" class="city-list">
          <li v-for="city in data.cities" :key="city.id">
            <span class="city-name">{{ city.zh }}</span>
            <span class="city-en">{{ city.en }}</span>
            <span class="city-region">{{ city.region }}</span>
          </li>
        </ul>

        <p class="note">
          当前为 P2-A：地球与 8 城信标已接入。长沙三选点、判定结论与地图证据视图将在 P2-B 接到同一套
          <code>demoTask()</code> / <code>evaluateSite</code>，不在这里写死第二份数字。
        </p>
        <p class="note">拖拽旋转、滚轮缩放；方向键与 +/- 也可操作。切换深色/浅色在 P2-B 开放。</p>
      </aside>
    </main>
  </div>
</template>
