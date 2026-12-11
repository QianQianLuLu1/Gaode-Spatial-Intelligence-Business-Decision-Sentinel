<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref } from 'vue'
import MapPanel from '@/components/MapPanel.vue'
import SettingsDialog from '@/components/SettingsDialog.vue'
import ModeSwitch from '@/components/ModeSwitch.vue'
import GlobeStage from './globe/GlobeStage.vue'
import { loadDemoData, type DemoData } from './data'
import { isOfflineProtocol } from './offline'
import { confidenceText, demoTaskView, stepText, type DemoTaskView } from './site'
import { focusFor, type DemoSelection } from './selection'
import { pick, verdictLabel } from '@/domain/site/labels'
import { compareParity } from '@/domain/site/mode-parity'
import { evaluateTask } from '@/domain/site/task-clock'
import { evaluateBatch } from '@/domain/site/batch'
import { buildReport } from '@/domain/site/report'
import { createStoryboard, STORY_STEPS, type StoryStep, type StoryboardState } from './storyboard'
import { recordGeEvent } from '@/debug'
import { loadTasks } from '@/services/task-store'
import { useLocale } from '@/i18n/useLocale'
import { dispatch, pushEntry, useViewState } from '@/composables/viewMachine'
import type { CandidateSite, Verdict } from '@/domain/site/types'

const { locale, t } = useLocale()
const data = ref<DemoData | null>(null)
const settings = ref<InstanceType<typeof SettingsDialog> | null>(null)
const view = ref<DemoTaskView | null>(null)
const loading = ref(true)
/* 两模式一致性：同一任务快照在工作台存储里跑一次域层，与本页 `demoTaskView()` 的结论逐项比对。 */
const parity = ref<ReturnType<typeof compareParity> | null>(null)
const parityLabel = computed(() => {
  const state = parity.value?.state ?? 'unavailable'
  if (state === 'match') return t('report.parityMatch')
  if (state === 'drift') return t('report.parityDrift')
  if (state === 'snapshot-differs') return t('report.paritySnapshot')
  return t('report.parityUnavailable')
})
const error = ref('')
/* city / task 两级选择留在本页；site 级走视图状态机（GC-4 selectedCandidate），
   这样 Esc / 后退出栈时选中项能跟着机器一起还原，本地不会留下不一致的 kind。 */
const ui = useViewState()
const levelSelection = ref<{ kind: 'city' | 'task'; id: string } | null>(null)
const selected = computed<DemoSelection | null>(() =>
  ui.value.selectedCandidate ? { kind: 'site', id: ui.value.selectedCandidate } : levelSelection.value,
)
const mode = ref<'dark' | 'light'>('dark')
const isOffline = isOfflineProtocol(typeof location === 'undefined' ? undefined : location.protocol)
const globe = ref<InstanceType<typeof GlobeStage> | null>(null)
/* 地图是否真的就绪（MapPanel 的 ready 事件）。无 Key / 离线时永不置真，城市列表因此保持可见。 */
const mapReady = ref(false)
let controller: AbortController | null = null

const candidates = computed<CandidateSite[]>(() => view.value?.candidates.map((item) => item.candidate) ?? [])
const verdicts = computed<Record<string, Verdict>>(() => view.value?.verdicts ?? {})
const selectedSiteId = computed(() => ui.value.selectedCandidate)
/* 上帝视角占用时地图面板让位（GC-6）：隐藏 + inert，保留 DOM 与地图实例。
   纯派生，不是第二真源；地图不可交互后 reducer 的 god 守卫也就不可达。 */
const globeActive = computed(() => ui.value.camera === 'god')
const detail = computed(() => {
  if (selected.value?.kind !== 'site' || !view.value) return null
  return view.value.candidates.find((item) => item.candidate.id === selected.value?.id) ?? null
})
const selectedCity = computed(() => {
  if (selected.value?.kind !== 'city' || !data.value) return null
  return data.value.cities.find((city) => city.id === selected.value?.id) ?? null
})
const exhibitionTitle = computed(() =>
  pick(data.value?.exhibition.title, data.value?.exhibition.titleEn, locale.value) || t('demo.defaultTitle'),
)
const exhibitionSubtitle = computed(() =>
  pick(data.value?.exhibition.subtitle, data.value?.exhibition.subtitleEn, locale.value) || t('demo.defaultSubtitle'),
)
const detailConditions = computed(() => {
  if (!detail.value) return []
  const ev = detail.value.evaluation
  return locale.value === 'en' && ev.conditionsEn?.length ? ev.conditionsEn : ev.conditions
})

/* ── P2-1 叙事分镜 ────────────────────────────────────────────────────────────
   分镜只改"看哪儿/看哪层/看到第几段"，报告文字一律走同一个 buildReport，
   所以结束停在结论卡时，文字必然与工作台逐字一致（不一致由 parity-badge 自测兜底）。 */
const storyState = ref<StoryboardState>({ index: -1, playing: false, done: false })
const storyStep = computed<StoryStep | null>(() => STORY_STEPS[storyState.value.index] ?? null)
const storyLayers = ref<Partial<Record<'poi' | 'heat' | 'prism' | 'path', boolean>> | null>(null)
const storyFocus = ref<{ lngLat: [number, number] } | null>(null)
const storyReportOn = ref(false)

const report = computed(() => {
  const task = view.value?.task
  if (!task) return null
  const evaluations = evaluateTask(task)
  const batch = evaluateBatch(task.candidates.map((candidate) => ({ candidate, evaluation: evaluations[candidate.id] })))
  return buildReport(task, evaluations, batch, task.unroutedInputs, new Date(), locale.value)
})

const storyReport = computed(() =>
  storyState.value.index >= STORY_STEPS.findIndex((step) => step.id === 'report') ? report.value : null,
)

function changshaCityId(): string | null {
  const city = data.value?.cities.find((item) => item.zh.includes('长沙') || item.en.toLowerCase() === 'changsha')
  return city?.id ?? null
}

function applyStoryStep(step: StoryStep, index: number): void {
  recordGeEvent('story-step', { index, step: step.id })
  if (!view.value || !data.value) return
  if (step.id === 'city') {
    storyReportOn.value = false
    /* 证据图层此时全关：只有分镜走到「证据」才渐显，避免一开场就把四层堆在地图上。 */
    storyLayers.value = { poi: false, heat: false, prism: false, path: false }
    storyFocus.value = null
    const cityId = changshaCityId()
    if (cityId) select({ kind: 'city', id: cityId })
    else clearSelection()
    setStageCamera('god', 'story-city')
    return
  }
  if (step.id === 'district') {
    select({ kind: 'task', id: view.value.task.id })
    setStageCamera('god', 'story-district')
    return
  }
  if (step.id === 'candidate') {
    const first = view.value.candidates[0]
    if (first) pickCandidate(first)
    setStageCamera('god', 'story-candidate')
    return
  }
  if (step.id === 'evidence') {
    /* 柱体默认关：演示快照没有评分，打开只会显示「无数据」，不如如实不给假柱。 */
    storyLayers.value = { poi: true, heat: true, prism: false, path: true }
    const anchor = (selected.value?.kind === 'site' && view.value.candidates.find((item) => item.candidate.id === selected.value?.id))
      || view.value.candidates[0]
    if (anchor) {
      storyFocus.value = { lngLat: anchor.candidate.lngLat }
      select({ kind: 'site', id: anchor.candidate.id })
    }
    return
  }
  if (step.id === 'report') {
    storyReportOn.value = true
    return
  }
  if (step.id === 'verdict') {
    storyReportOn.value = true
  }
}

const story = createStoryboard({
  onStep: (step, index) => applyStoryStep(step, index),
  onState: (state) => {
    storyState.value = state
  },
})

function toggleStory(): void {
  if (storyState.value.playing) {
    story.pause()
    return
  }
  story.start()
}

function nextStoryStep(): void {
  story.next()
}

function stopStory(): void {
  story.stop()
  storyLayers.value = null
  storyFocus.value = null
  storyReportOn.value = false
  /* 分镜复位后舞台交回地图，相机不得停在 god。 */
  setStageCamera('3d', 'story-stop')
}

async function load(): Promise<void> {
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  error.value = ''
  clearSelection()
  try {
    view.value = demoTaskView()
    /* 同一任务快照在工作台存储里跑一次域层，与「本页结论」逐项比对；无同 id 快照则如实报「无可比对」。 */
    const sameTask = loadTasks().find((item) => item.id === view.value?.task.id) ?? null
    parity.value = compareParity(sameTask, view.value.task)
    if (parity.value.state === 'drift') {
      recordGeEvent('parity-drift', { diffs: parity.value.diffs.length, ranked: parity.value.demo?.ranked.length ?? 0 })
    }
    data.value = await loadDemoData(controller.signal)
  } catch (err) {
    if (controller.signal.aborted) return
    view.value = null
    data.value = null
    mapReady.value = false
    error.value = err instanceof Error ? err.message : String(err)
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

function select(next: DemoSelection): void {
  if (next.kind === 'site') {
    /* 先入栈再改状态：快照必须是「进入详情之前」的状态。
       顺序反了的话出栈会还原成详情本身，Esc 就退不回上一级。 */
    pushEntry('candidate-detail', next.id)
    dispatch({ type: 'candidate/select', id: next.id })
  } else {
    levelSelection.value = next
    dispatch({ type: 'candidate/select', id: null })
  }
  if (!view.value || !data.value) return
  const target = focusFor(next, view.value.task, data.value.cities)
  if (target) globe.value?.focus?.(target[0], target[1], next.kind === 'city' ? 16 : 15)
}

function clearSelection(): void {
  levelSelection.value = null
  dispatch({ type: 'candidate/select', id: null })
}

/* 相机态归属（GC-4）：地球舞台的拾取与分镜的镜头步进归 god；列表点击归地图相机。
   `source:'stage'` 让 reducer 认得出这是舞台迁移而不是地图侧的相机写入。 */
function setStageCamera(camera: 'god' | '3d', reason: string): void {
  dispatch({ type: 'camera/set', camera, source: 'stage', reason })
}

function pickCandidate(item: { candidate: CandidateSite }): void {
  select({ kind: 'site', id: item.candidate.id })
}

/** 列表点击：舞台回到地图相机。分镜也走 pickCandidate，但它自己在步骤里声明 god。 */
function selectSite(item: { candidate: CandidateSite }): void {
  setStageCamera('3d', 'list-site')
  pickCandidate(item)
}

function selectCity(city: { id: string }): void {
  setStageCamera('3d', 'list-city')
  select({ kind: 'city', id: city.id })
}

function onPick(payload: { kind: 'city' | 'task'; id: string }): void {
  setStageCamera('god', 'globe-pick')
  select(payload)
}

/* Esc 不在这里：机器装了唯一的 window 监听，选中项由返回栈还原。 */
onMounted(() => {
  dispatch({ type: 'route/enter', route: 'demo' })
  load()
})

onBeforeUnmount(() => {
  controller?.abort()
  story.stop()
})

/* 统一入口用 KeepAlive 缓存本组件：切走只触发 onDeactivated，不会触发 onBeforeUnmount，
   所以定时器、监听与进行中的请求都得在这里自己收掉。分镜只暂停不重置，切回时进度还在。 */
let interrupted = false

onDeactivated(() => {
  interrupted = true
  controller?.abort()
  story.pause()
})

onActivated(() => {
  /* 切回演示模式：路由态必须重新声明，否则 god 会被判成非法迁移。 */
  dispatch({ type: 'route/enter', route: 'demo' })
  /* 停用时中断过的加载不会自己恢复：仍停在加载态且没有数据就重跑一次。 */
  if (interrupted && loading.value && !data.value && !error.value) {
    interrupted = false
    void load()
  }
})
</script>

<template>
  <div class="demo-shell" :data-selection="selected ? `${selected.kind}:${selected.id}` : ''">
    <header class="demo-topbar">
      <div class="demo-brand">
        <span class="mark">Q</span>
        <div>
          <strong>{{ t('demo.brand') }}</strong>
          <small>{{ t('demo.subtitle') }}</small>
        </div>
        <span class="mode-tag">{{ t('demo.tag') }}</span>
      </div>
      <div class="topbar-actions">
        <span class="parity-badge" :data-state="parity?.state ?? 'unavailable'" :title="t('report.parityHint')">
          {{ parityLabel }}
        </span>
        <button
          type="button"
          class="theme-toggle"
          :aria-pressed="mode === 'light'"
          @click="mode = mode === 'dark' ? 'light' : 'dark'"
        >
          {{ mode === 'dark' ? t('demo.themeDark') : t('demo.themeLight') }}
        </button>
        <button type="button" class="theme-toggle" :aria-label="t('settings.open')" @click="settings?.open()">
          {{ t('app.settings') }}
        </button>
        <!-- 离线单文件包不含工作台，切过去只会白屏，所以 file:// 下不给模式切换。 -->
        <ModeSwitch v-if="!isOffline" />
      </div>
    </header>

    <div v-if="view" class="story-bar">
      <span class="story-title">{{ t('demo.story.title') }}</span>
      <ol class="story-steps">
        <li
          v-for="(step, index) in STORY_STEPS"
          :key="step.id"
          :class="{ 'is-done': index < storyState.index, 'is-active': index === storyState.index }"
          :data-step="step.id"
        >
          {{ t(step.labelKey) }}
        </li>
      </ol>
      <div class="story-actions">
        <button type="button" class="story-btn primary" @click="toggleStory">
          {{ storyState.playing ? t('demo.story.pause') : storyState.done ? t('demo.story.replay') : t('demo.story.play') }}
        </button>
        <button type="button" class="story-btn" @click="nextStoryStep">{{ t('demo.story.next') }}</button>
        <button type="button" class="story-btn" @click="stopStory">{{ t('demo.story.stop') }}</button>
        <span class="story-state" :data-playing="storyState.playing">
          {{ storyState.done ? t('demo.story.ended') : storyStep ? t(storyStep.labelKey) : t('demo.story.idle') }}
        </span>
      </div>
    </div>

    <main class="demo-main">
      <div class="stage-stack">
        <section class="stage-pane" :aria-label="t('demo.globeAria')">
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
          <div v-else-if="loading" class="stage-placeholder">{{ t('demo.loading') }}</div>
          <div v-else class="stage-placeholder error">
            <p>{{ error }}</p>
            <button type="button" @click="load">{{ t('demo.retry') }}</button>
          </div>
        </section>

        <section
          v-show="data && view"
          class="map-pane"
          :class="{ 'map-pane--offline': isOffline, 'is-yielded': globeActive }"
          :inert="globeActive || !data || !view || undefined"
          :aria-hidden="globeActive || undefined"
          :aria-label="t('demo.mapAria')"
        >
          <MapPanel
            compact
            :candidates="candidates"
            :selected-id="selectedSiteId"
            :verdicts="verdicts"
            :layers="storyLayers"
            :focus="storyFocus"
            :suspended="globeActive"
            @ready="mapReady = true"
          />
        </section>
      </div>

      <aside class="side-pane" :aria-label="t('demo.conclusionAria')">
        <p class="eyebrow">DEMO MODE</p>
        <h1>{{ exhibitionTitle }}</h1>
        <p class="subtitle">{{ exhibitionSubtitle }}</p>

        <div v-if="view" class="task-block">
          <h2>{{ pick(view.task.name, view.task.nameEn, locale) }}</h2>
          <p class="task-meta">
            {{ t('demo.frozen', { count: view.task.candidates.length }) }}
          </p>

          <ul class="candidate-list">
            <li v-for="item in view.candidates" :key="item.candidate.id">
              <button
                type="button"
                class="candidate-card"
                :class="{ 'is-selected': selectedSiteId === item.candidate.id }"
                :data-site="item.candidate.id"
                :data-verdict="item.evaluation.verdict"
                @click="selectSite(item)"
              >
                <span class="card-top">
                  <strong>{{ pick(item.candidate.name, item.candidate.nameEn, locale) }}</strong>
                  <span class="verdict-chip" :data-verdict="item.evaluation.verdict">
                    {{ verdictLabel(item.evaluation.verdict, locale) }}
                  </span>
                </span>
                <span class="candidate-headline">{{ pick(item.evaluation.headline, item.evaluation.headlineEn, locale) }}</span>
                <span class="candidate-meta">
                  {{ t('demo.confidence', { level: confidenceText(item.evaluation.confidence, locale) }) }} ·
                  {{ t('demo.coverage', { percent: Math.round(item.evaluation.coverage * 100) }) }}
                </span>
              </button>
            </li>
          </ul>

          <section v-if="detail" class="verdict-detail" :data-site="detail.candidate.id">
            <h3>
              {{ pick(detail.candidate.name, detail.candidate.nameEn, locale) }} ·
              {{ verdictLabel(detail.evaluation.verdict, locale) }}
            </h3>
            <p class="detail-headline">{{ pick(detail.evaluation.headline, detail.evaluation.headlineEn, locale) }}</p>
            <dl>
              <dt>{{ t('demo.hardGate') }}</dt>
              <dd>{{ stepText(detail.evaluation.blockers, locale) }}</dd>
              <dt>{{ t('demo.gaps') }}</dt>
              <dd>{{ stepText(detail.evaluation.missing, locale) }}</dd>
              <dt>{{ t('demo.conditions') }}</dt>
              <dd>{{ detailConditions.length ? detailConditions.join(t('domain.semicolon')) : t('demo.none') }}</dd>
              <dt>{{ t('verdict.confidence') }}</dt>
              <dd>
                {{ t('demo.proxy', {
                  level: confidenceText(detail.evaluation.confidence, locale),
                  percent: Math.round(detail.evaluation.proxyRatio * 100),
                }) }}
              </dd>
            </dl>
            <p class="detail-source">{{ t('demo.detailSource') }}</p>
          </section>
          <p v-else class="detail-empty">{{ t('demo.detailEmpty') }}</p>

          <section v-if="storyReport" class="story-report" :data-step="storyStep?.id ?? ''">
            <h2>{{ t('demo.story.reportTitle') }}</h2>
            <p class="story-report-hint">{{ t('demo.story.reportHint') }}</p>
            <article v-for="(section, index) in storyReport.sections" :key="index" class="story-section">
              <h3>{{ section.title }}</h3>
              <p v-for="(paragraph, pi) in section.paragraphs" :key="pi">{{ paragraph }}</p>
            </article>
            <p v-if="storyReport.demoWatermark" class="story-watermark">{{ t('report.watermarkFrozen') }}</p>

            <div v-if="storyState.index >= STORY_STEPS.length - 1" class="story-verdict-card">
              <p class="story-verdict-title">{{ t('demo.story.verdictTitle') }}</p>
              <ul>
                <li v-for="item in view.candidates" :key="item.candidate.id" :data-verdict="item.evaluation.verdict">
                  <strong>{{ pick(item.candidate.name, item.candidate.nameEn, locale) }}</strong>
                  <span class="verdict-chip" :data-verdict="item.evaluation.verdict">
                    {{ verdictLabel(item.evaluation.verdict, locale) }}
                  </span>
                  <span class="story-verdict-headline">
                    {{ pick(item.evaluation.headline, item.evaluation.headlineEn, locale) }}
                  </span>
                </li>
              </ul>
            </div>
          </section>
        </div>

        <div class="city-block">
          <p class="block-title">
            {{ t('demo.cities') }}<span v-if="selectedCity">{{ t('demo.selectedCity', {
              city: pick(selectedCity.zh, selectedCity.en, locale),
            }) }}</span>
          </p>
          <ul v-if="data" class="city-list">
            <li v-for="city in data.cities" :key="city.id">
              <button
                type="button"
                class="city-row"
                :class="{ 'is-selected': selectedCity?.id === city.id }"
                :data-city="city.id"
                @click="selectCity(city)"
              >
                <span>
                  <span class="city-name">{{ pick(city.zh, city.en, locale) }}</span>
                  <span class="city-en">{{ locale === 'zh' ? city.en : '' }}</span>
                </span>
                <span class="city-region">{{ pick(city.region, city.regionEn, locale) }}</span>
              </button>
            </li>
          </ul>
        </div>

        <p class="note">{{ t('demo.noteProxy') }}</p>
        <p class="note">{{ t('demo.noteControls') }}</p>
      </aside>
    </main>
    <SettingsDialog ref="settings" />
  </div>
</template>
