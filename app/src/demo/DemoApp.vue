<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import MapPanel from '@/components/MapPanel.vue'
import SettingsDialog from '@/components/SettingsDialog.vue'
import GlobeStage from './globe/GlobeStage.vue'
import { loadDemoData, type DemoData } from './data'
import { confidenceText, demoTaskView, stepText, type DemoTaskView } from './site'
import { focusFor, type DemoSelection } from './selection'
import { pick, verdictLabel } from '@/domain/site/labels'
import { useLocale } from '@/i18n/useLocale'
import type { CandidateSite, Verdict } from '@/domain/site/types'

const { locale, t } = useLocale()
const data = ref<DemoData | null>(null)
const settings = ref<InstanceType<typeof SettingsDialog> | null>(null)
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
          <strong>{{ t('demo.brand') }}</strong>
          <small>{{ t('demo.subtitle') }}</small>
        </div>
        <span class="mode-tag">{{ t('demo.tag') }}</span>
      </div>
      <div class="topbar-actions">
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
        <a class="work-link" href="index.html">{{ t('demo.backWork') }}</a>
      </div>
    </header>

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

        <section v-if="data && view" class="map-pane" :class="{ 'map-pane--offline': isOffline }" :aria-label="t('demo.mapAria')">
          <MapPanel
            compact
            :candidates="candidates"
            :selected-id="selectedSiteId"
            :verdicts="verdicts"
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
                @click="pickCandidate(item)"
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
                @click="select({ kind: 'city', id: city.id })"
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
