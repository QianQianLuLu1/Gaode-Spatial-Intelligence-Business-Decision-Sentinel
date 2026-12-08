<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useLocale } from '@/i18n/useLocale'
import {
  POI_EVIDENCE_SIZE,
  POI_PREVIEW_SIZE,
  PoiSearchError,
  normalizePage,
  searchPoi,
} from '@/map/place-search'
import type { PoiFact } from '@/services/poi-facts'
import { readPoiSnapshot, writePoiSnapshot } from '@/services/task-snapshot'

const props = defineProps<{
  taskId: string
  city?: string
  /** 地图已就绪时传实例，让 PlaceSearch 的 Marker 落在真实地图上。 */
  mapInstance?: unknown
}>()

const emit = defineEmits<{
  promote: [fact: PoiFact]
  locate: [fact: PoiFact]
  /** 命中列表变化：供地图预览点位（只画不判定）。 */
  preview: [facts: PoiFact[]]
}>()

const { t } = useLocale()
const snapshot = readPoiSnapshot(typeof location === 'undefined' ? '' : location.search)

const keyword = ref(snapshot.keyword ?? '')
const city = ref(props.city ?? snapshot.city ?? '长沙')
const pageSize = ref<number>(
  snapshot.pageSize === POI_EVIDENCE_SIZE ? POI_EVIDENCE_SIZE : POI_PREVIEW_SIZE,
)
const pageIndex = ref<number>(snapshot.pageIndex ?? 1)
const facts = ref<PoiFact[]>([])
const count = ref(0)
const selectedUids = ref<string[]>(snapshot.selectedUid ? [snapshot.selectedUid] : [])
const loading = ref(false)
const error = ref('')
const searched = ref(false)

const selectedCount = computed(() => selectedUids.value.length)
const canPrev = computed(() => pageIndex.value > 1)
const canNext = computed(() => pageIndex.value * pageSize.value < count.value)
const disabled = computed(() => loading.value || keyword.value.trim().length === 0)

function persistSnapshot(extra: { selectedUid?: string } = {}): void {
  writePoiSnapshot({
    taskId: props.taskId,
    keyword: keyword.value,
    city: city.value,
    pageIndex: pageIndex.value,
    pageSize: pageSize.value,
    selectedUid: extra.selectedUid ?? selectedUids.value[0] ?? '',
  })
}

onMounted(() => persistSnapshot())

/* L3 证据不足时由证据抽屉调用：滚到面板并聚焦关键词，形成补证闭环。 */
const keywordInput = ref<{ focus?: () => void } | null>(null)
function focusKeyword(): void {
  const host = document.querySelector('.poi-panel')
  host?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  keywordInput.value?.focus?.()
}
defineExpose({ focusKeyword })

function toggle(uid: string): void {
  if (!uid) return
  selectedUids.value = selectedUids.value.includes(uid)
    ? selectedUids.value.filter((item) => item !== uid)
    : [...selectedUids.value, uid]
  persistSnapshot()
}

async function run(nextPage = pageIndex.value): Promise<void> {
  const page = normalizePage(nextPage, pageSize.value)
  loading.value = true
  error.value = ''
  /* 先落快照再发请求：即使上游失败，关键词与分页也可复现。 */
  pageIndex.value = page.pageIndex
  pageSize.value = page.pageSize
  persistSnapshot()
  try {
    const outcome = await searchPoi(
      { keyword: keyword.value, city: city.value, pageIndex: page.pageIndex, pageSize: page.pageSize },
      { map: props.mapInstance, autoFitView: false },
    )
    facts.value = outcome.facts
    count.value = outcome.count
    pageIndex.value = outcome.pageIndex
    pageSize.value = outcome.pageSize
    searched.value = true
    emit('preview', outcome.facts)
    persistSnapshot()
    if (outcome.facts.length === 0) ElMessage.info(t('domain.poi.empty'))
  } catch (err) {
    facts.value = []
    count.value = 0
    emit('preview', [])
    error.value =
      err instanceof PoiSearchError ? err.message : err instanceof Error ? err.message : t('domain.poi.upstreamFailed')
  } finally {
    loading.value = false
  }
}

function turn(delta: number): void {
  const next = pageIndex.value + delta
  if (next < 1) return
  void run(next)
}

function promote(fact: PoiFact): void {
  emit('promote', fact)
}

function locate(fact: PoiFact): void {
  emit('locate', fact)
}
</script>

<template>
  <section class="poi-panel card">
    <header>
      <h4>{{ t('workbench.poiTitle') }}</h4>
      <span class="poi-count" :data-count="count">
        {{ searched ? t('domain.poi.count', { count }) : t('workbench.poiHint') }}
      </span>
    </header>

    <div class="poi-controls">
      <el-input
        ref="keywordInput"
        v-model="keyword"
        class="poi-keyword"
        :maxlength="40"
        clearable
        :placeholder="t('workbench.poiPlaceholder')"
        @keyup.enter="run()"
      />
      <el-select v-model="pageSize" class="poi-size" @change="run(1)">
        <el-option :value="POI_PREVIEW_SIZE" :label="t('workbench.poiSizePreview', { size: POI_PREVIEW_SIZE })" />
        <el-option :value="POI_EVIDENCE_SIZE" :label="t('workbench.poiSizeEvidence', { size: POI_EVIDENCE_SIZE })" />
      </el-select>
      <el-button type="primary" :loading="loading" :disabled="disabled" @click="run()">
        {{ t('workbench.poiSearch') }}
      </el-button>
    </div>

    <p v-if="error" class="poi-error" role="status">{{ error }}</p>

    <ul v-if="facts.length" class="poi-list">
      <li v-for="fact in facts" :key="fact.uid || `${fact.name}-${fact.lngLat[0]}-${fact.lngLat[1]}`" class="poi-row">
        <input
          type="checkbox"
          :checked="selectedUids.includes(fact.uid)"
          :disabled="!fact.uid"
          @change="toggle(fact.uid)"
        />
        <div class="poi-body">
          <p class="poi-name">{{ fact.name || t('workbench.poiUnnamed') }}</p>
          <p class="poi-meta">{{ fact.type || t('workbench.poiNoType') }} · {{ fact.lngLat[0] }}, {{ fact.lngLat[1] }}</p>
          <p v-if="fact.address" class="poi-meta">{{ fact.address }}</p>
        </div>
        <div class="poi-actions">
          <button type="button" class="poi-link" @click="locate(fact)">{{ t('domain.poi.locate') }}</button>
          <el-button size="small" @click="promote(fact)">{{ t('domain.poi.promote') }}</el-button>
        </div>
      </li>
    </ul>

    <p v-else-if="searched && !loading && !error" class="poi-empty">{{ t('domain.poi.empty') }}</p>

    <footer v-if="searched" class="poi-foot">
      <span>{{ t('domain.poi.page', { page: pageIndex, size: pageSize }) }}</span>
      <span v-if="selectedCount">{{ t('domain.poi.selected', { count: selectedCount }) }}</span>
      <span class="poi-foot-actions">
        <el-button size="small" :disabled="!canPrev || loading" @click="turn(-1)">
          {{ t('workbench.poiPrev') }}
        </el-button>
        <el-button size="small" :disabled="!canNext || loading" @click="turn(1)">
          {{ t('workbench.poiNext') }}
        </el-button>
      </span>
    </footer>
  </section>
</template>

<style scoped>
.poi-panel {
  padding: 12px 14px;
}

header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

h4 {
  margin: 0;
  font-size: 13px;
}

.poi-count {
  color: var(--muted);
  font-size: 11px;
}

.poi-controls {
  display: flex;
  gap: 8px;
  align-items: center;
}

.poi-keyword {
  flex: 1;
  min-width: 0;
}

.poi-size {
  width: 132px;
}

.poi-list {
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 6px;
  max-height: 260px;
  overflow-y: auto;
}

.poi-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 7px 8px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fff;
}

.poi-body {
  flex: 1;
  min-width: 0;
}

.poi-name {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
}

.poi-meta {
  margin: 2px 0 0;
  color: var(--muted);
  font-size: 11px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.poi-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}

.poi-link {
  border: 0;
  background: none;
  color: var(--accent);
  font-size: 11px;
  cursor: pointer;
  padding: 0;
}

.poi-link:hover {
  text-decoration: underline;
}

.poi-error {
  margin: 10px 0 0;
  color: var(--warn);
  font-size: 12px;
}

.poi-empty {
  margin: 10px 0 0;
  color: var(--muted);
  font-size: 12px;
}

.poi-foot {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px dashed var(--line);
  color: var(--muted);
  font-size: 11px;
}

.poi-foot-actions {
  margin-left: auto;
  display: flex;
  gap: 6px;
}
</style>
