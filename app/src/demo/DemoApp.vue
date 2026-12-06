<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import MapPanel from '@/components/MapPanel.vue'
import GlobeStage from './globe/GlobeStage.vue'
import { loadDemoData, type DemoData } from './data'
import { confidenceText, demoTaskView, stepText, type DemoTaskView } from './site'
import { focusFor, type DemoSelection } from './selection'
import { VERDICT_LABEL } from '@/domain/site/constants'
import type { CandidateSite, Verdict } from '@/domain/site/types'

const data = ref<DemoData | null>(null)
const view = ref<DemoTaskView | null>(null)
const loading = ref(true)
const error = ref('')
const selected = ref<DemoSelection | null>(null)
const mode = ref<'dark' | 'light'>('dark')
const isOffline = typeof location !== 'undefined' && location.protocol === 'file:'
const globe = ref<InstanceType<typeof GlobeStage> | null>(null)
let controller: AbortController | null = null

const candidates = computed<CandidateSite[]>(() => view.value?.candidates.map((item) => item.candidate) ?? [])
const verdicts = computed<Record<string, Verdict>>(() => view.value?.verdicts ?? {})
const selectedSiteId = computed(() => (selected.value?.kind === 'site' ? selected.value.id : null))
const detail = computed(() => {
  if (selected.value?.kind !== 'site' || !view.value) return null
  return view.value.candidates.find((item) => item.candidate.id === selected.value?.id) ?? null
})
const selectedCity = computed(() => {
  if (selected.value?.kind !== 'city' || !data.value) return null
  return data.value.cities.find((city) => city.id === selected.value?.id) ?? null
})

async function load(): Promise<void> {
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  error.value = ''
  selected.value = null
  try {
    view.value = demoTaskView()
    data.value = await loadDemoData(controller.signal)
  } catch (err) {
    if (controller.signal.aborted) return
    view.value = null
    data.value = null
    error.value = err instanceof Error ? err.message : String(err)
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

function select(next: DemoSelection): void {
  selected.value = next
  if (!view.value || !data.value) return
  const target = focusFor(next, view.value.task, data.value.cities)
  if (target) globe.value?.focus?.(target[0], target[1], next.kind === 'city' ? 16 : 15)
}

function pickCandidate(item: { candidate: CandidateSite }): void {
  select({ kind: 'site', id: item.candidate.id })
}

function onPick(payload: { kind: 'city' | 'task'; id: string }): void {
  select(payload)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') selected.value = null
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  load()
})

onBeforeUnmount(() => {
  controller?.abort()
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div class="demo-shell" :data-selection="selected ? `${selected.kind}:${selected.id}` : ''">
    <header class="demo-topbar">
      <div class="demo-brand">
        <span class="mark">Q</span>
        <div>
          <strong>城市气候风险哨兵</strong>
          <small>演示模式 · 三维地球</small>
        </div>
        <span class="mode-tag">演示</span>
      </div>
      <div class="topbar-actions">
        <button
          type="button"
          class="theme-toggle"
          :aria-pressed="mode === 'light'"
          @click="mode = mode === 'dark' ? 'light' : 'dark'"
        >
          {{ mode === 'dark' ? '地球底色：深' : '地球底色：浅' }}
        </button>
        <a class="work-link" href="/">← 工作模式</a>
      </div>
    </header>

    <main class="demo-main">
      <div class="stage-stack">
        <section class="stage-pane" aria-label="三维地球">
          <GlobeStage
            v-if="data && view"
            ref="globe"
            :world="data.world"
            :cities="data.cities"
            :candidates="candidates"
            :verdicts="verdicts"
            :task-id="view.task.id"
            :selected-id="selected?.id ?? null"
            :selected-kind="selected?.kind ?? null"
            :mode="mode"
            @pick="onPick"
          />
          <div v-else-if="loading" class="stage-placeholder">正在加载地球数据…</div>
          <div v-else class="stage-placeholder error">
            <p>{{ error }}</p>
            <button type="button" @click="load">重试</button>
          </div>
        </section>

        <section v-if="data && view" class="map-pane" :class="{ 'map-pane--offline': isOffline }" aria-label="长沙地图证据">
          <MapPanel
            compact
            :candidates="candidates"
            :selected-id="selectedSiteId"
            :verdicts="verdicts"
          />
        </section>
      </div>

      <aside class="side-pane" aria-label="演示结论">
        <p class="eyebrow">DEMO MODE</p>
        <h1>{{ data?.exhibition.title || '高德空间智能商业决策哨兵' }}</h1>
        <p class="subtitle">{{ data?.exhibition.subtitle || '同一份空间数据，三种经营判断' }}</p>

        <div v-if="view" class="task-block">
          <h2>{{ view.task.name }}</h2>
          <p class="task-meta">
            冻结样例 · 截至 12-03 · {{ view.task.candidates.length }} 个候选
          </p>

          <ul class="candidate-list">
            <li v-for="item in view.candidates" :key="item.candidate.id">
              <button
                type="button"
                class="candidate-card"
                :class="{ 'is-selected': selectedSiteId === item.candidate.id }"
                :data-site="item.candidate.id"
                :data-verdict="item.evaluation.verdict"
                @click="pickCandidate(item)"
              >
                <span class="card-top">
                  <strong>{{ item.candidate.name }}</strong>
                  <span class="verdict-chip" :data-verdict="item.evaluation.verdict">
                    {{ VERDICT_LABEL[item.evaluation.verdict] }}
                  </span>
                </span>
                <span class="candidate-headline">{{ item.evaluation.headline }}</span>
                <span class="candidate-meta">
                  置信度 {{ confidenceText(item.evaluation.confidence) }} · 证据覆盖 {{ Math.round(item.evaluation.coverage * 100) }}%
                </span>
              </button>
            </li>
          </ul>

          <section v-if="detail" class="verdict-detail" :data-site="detail.candidate.id">
            <h3>{{ detail.candidate.name }} · {{ VERDICT_LABEL[detail.evaluation.verdict] }}</h3>
            <p class="detail-headline">{{ detail.evaluation.headline }}</p>
            <dl>
              <dt>硬门槛</dt>
              <dd>{{ stepText(detail.evaluation.blockers) }}</dd>
              <dt>缺口</dt>
              <dd>{{ stepText(detail.evaluation.missing) }}</dd>
              <dt>附条件</dt>
              <dd>{{ detail.evaluation.conditions.length ? detail.evaluation.conditions.join('；') : '无' }}</dd>
              <dt>置信度</dt>
              <dd>{{ confidenceText(detail.evaluation.confidence) }} · 代理占比 {{ Math.round(detail.evaluation.proxyRatio * 100) }}%</dd>
            </dl>
            <p class="detail-source">数字来自同一套 <code>demoTask()</code> / <code>evaluateSite</code>，不在这里另写一份。</p>
          </section>
          <p v-else class="detail-empty">点候选卡查看判定依据；地球上的长沙聚合信标用于定位三选点。</p>
        </div>

        <div class="city-block">
          <p class="block-title">8 城演示信标<span v-if="selectedCity"> · 已选 {{ selectedCity.zh }}</span></p>
          <ul v-if="data" class="city-list">
            <li v-for="city in data.cities" :key="city.id">
              <button
                type="button"
                class="city-row"
                :class="{ 'is-selected': selectedCity?.id === city.id }"
                :data-city="city.id"
                @click="select({ kind: 'city', id: city.id })"
              >
                <span>
                  <span class="city-name">{{ city.zh }}</span>
                  <span class="city-en">{{ city.en }}</span>
                </span>
                <span class="city-region">{{ city.region }}</span>
              </button>
            </li>
          </ul>
        </div>

        <p class="note">
          地图为 1 km 代理圆口径（<code>TRADE_AREA.proxy</code>），不是商圈多边形；演示数据为冻结样例，不是实时结论。
        </p>
        <p class="note">拖拽旋转、滚轮缩放、点信标查看结论；Esc 取消选中。</p>
      </aside>
    </main>
  </div>
</template>
