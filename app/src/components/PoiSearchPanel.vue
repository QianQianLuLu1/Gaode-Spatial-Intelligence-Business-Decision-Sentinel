<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import PlaceSuggest from '@/components/PlaceSuggest.vue'
import { COMPETITION } from '@/domain/site/constants'
import { useLocale } from '@/i18n/useLocale'
import {
  POI_DEFAULT_CITY,
  POI_EVIDENCE_SIZE,
  POI_PREVIEW_SIZE,
  PoiSearchError,
  normalizePage,
  searchPoi,
} from '@/map/place-search'
import { callAmapTool } from '@/services/amap'
import { normalizeRestPoi, type PoiFact } from '@/services/poi-facts'
import type { DiscoverTip } from '@/services/discover'
import { readPoiSnapshot, writePoiSnapshot } from '@/services/task-snapshot'

const props = defineProps<{
  taskId: string
  city?: string
  /**
   * 数据源模式（与全局 `store.dataSourceMode` 同名同值）。demo 下不发起实时检索：
   * 同一屏里既有冻结结论又有实时 POI，会让用户分不清当前看到的到底是哪套口径。
   */
  dataSourceMode?: 'live' | 'demo'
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
/* 分类码随 Tab 切换；手改关键词时清空，避免「咖啡」配着茶饮码去查。 */
const typecode = ref('')
const city = ref(props.city?.trim() || snapshot.city?.trim() || POI_DEFAULT_CITY)
const tabs = computed(() => [
  { id: 'coffee', label: t('workbench.poiTabCoffee'), keyword: '咖啡', typecode: COMPETITION.types.coffee },
  { id: 'tea', label: t('workbench.poiTabTea'), keyword: '茶饮', typecode: COMPETITION.types.tea },
  { id: 'mall', label: t('workbench.poiTabMall'), keyword: '商场', typecode: '' },
  { id: 'metro', label: t('workbench.poiTabMetro'), keyword: '地铁站', typecode: '' },
])
const pageSize = ref<number>(
  snapshot.pageSize === POI_EVIDENCE_SIZE ? POI_EVIDENCE_SIZE : POI_PREVIEW_SIZE,
)
const pageIndex = ref<number>(snapshot.pageIndex ?? 1)
const facts = ref<PoiFact[]>([])
const detailFact = ref<PoiFact | null>(null)
const count = ref(0)
const selectedUids = ref<string[]>(snapshot.selectedUid ? [snapshot.selectedUid] : [])
const loading = ref(false)
const error = ref('')
const searched = ref(false)

const selectedCount = computed(() => selectedUids.value.length)
const canPrev = computed(() => pageIndex.value > 1)
const canNext = computed(() => pageIndex.value * pageSize.value < count.value)
const gated = computed(() => props.dataSourceMode === 'demo')
const disabled = computed(() => gated.value || loading.value || keyword.value.trim().length === 0)

/* 选中提示后取回的详情点位置顶；与列表同 uid 时只留一份，避免同一家店出现两次。 */
const displayFacts = computed(() => {
  const detail = detailFact.value
  if (!detail) return facts.value
  return [detail, ...facts.value.filter((fact) => (detail.uid ? fact.uid !== detail.uid : true))]
})

watch(keyword, (next) => {
  const matched = tabs.value.find((tab) => tab.typecode && tab.keyword === next.trim())
  typecode.value = matched ? matched.typecode : ''
})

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
  /* 演示模式是硬闸：不请求、不清空已填关键词与分页快照。 */
  if (gated.value) return
  const page = normalizePage(nextPage, pageSize.value)
  loading.value = true
  error.value = ''
  /* 先落快照再发请求：即使上游失败，关键词与分页也可复现。 */
  pageIndex.value = page.pageIndex
  pageSize.value = page.pageSize
  persistSnapshot()
  try {
    const outcome = await searchPoi(
      {
        keyword: keyword.value,
        city: city.value,
        pageIndex: page.pageIndex,
        pageSize: page.pageSize,
        ...(typecode.value ? { typecode: typecode.value } : {}),
      },
      { map: props.mapInstance, autoFitView: false },
    )
    facts.value = outcome.facts
    detailFact.value = null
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

/** 列表行摘要：评分/人均/距离/分类码/营业时间，有值才出，不做占位。 */
function factSummary(fact: PoiFact): string {
  const parts: string[] = []
  if (fact.rating !== undefined) parts.push(`★ ${fact.rating}`)
  if (fact.cost !== undefined) parts.push(`¥ ${fact.cost}`)
  if (fact.distanceM !== undefined) parts.push(`${fact.distanceM} m`)
  if (fact.typecode) parts.push(`#${fact.typecode}`)
  if (fact.openTime) parts.push(fact.openTime)
  return parts.join(' · ')
}

function locate(fact: PoiFact): void {
  emit('locate', fact)
}

/** 切分类 Tab：关键词与分类码一起换，检索页归 1。 */
function onTab(tab: { keyword: string; typecode: string }): void {
  keyword.value = tab.keyword
  typecode.value = tab.typecode
  if (!gated.value) void run(1)
}

/** 选中输入提示：有关键 id 就取详情点位置顶；没有 id 只回填名称，交给用户自己检索。 */
async function selectTip(tip: DiscoverTip): Promise<void> {
  keyword.value = tip.name
  if (!tip.id || gated.value) return
  loading.value = true
  error.value = ''
  try {
    const detail = await callAmapTool<{ pois: unknown[] }>('maps_place_detail', { id: tip.id })
    const fact = normalizeRestPoi(detail.data.pois[0], detail.fetchedAt)
    detailFact.value = fact
    if (!fact) error.value = t('workbench.poiDetailEmpty')
    else {
      searched.value = true
      emit('preview', displayFacts.value)
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : t('domain.poi.upstreamFailed')
  } finally {
    loading.value = false
  }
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

    <p v-if="gated" class="poi-gate" role="status">{{ t('workbench.poiDemoGate') }}</p>

    <div class="poi-tabs" role="tablist" :aria-label="t('workbench.poiTabsAria')">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        class="poi-tab"
        role="tab"
        :aria-selected="keyword === tab.keyword"
        :class="{ active: keyword === tab.keyword }"
        :disabled="gated"
        @click="onTab(tab)"
      >
        {{ tab.label }}
      </button>
    </div>

    <div class="poi-controls">
      <PlaceSuggest
        ref="keywordInput"
        v-model="keyword"
        class="poi-keyword"
        :city="city"
        :disabled="gated"
        :placeholder="t('workbench.poiPlaceholder')"
        @select="selectTip"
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

    <ul v-if="displayFacts.length" class="poi-list">
      <li v-for="fact in displayFacts" :key="fact.uid || `${fact.name}-${fact.lngLat[0]}-${fact.lngLat[1]}`" class="poi-row">
        <input
          type="checkbox"
          :checked="selectedUids.includes(fact.uid)"
          :disabled="!fact.uid"
          @change="toggle(fact.uid)"
        />
        <div class="poi-body">
          <p class="poi-name">{{ fact.name || t('workbench.poiUnnamed') }}</p>
          <p class="poi-meta">{{ fact.type || t('workbench.poiNoType') }} · {{ fact.lngLat[0] }}, {{ fact.lngLat[1] }}</p>
          <p v-if="factSummary(fact)" class="poi-meta poi-facts">{{ factSummary(fact) }}</p>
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
  font-size: var(--text-meta);
}

.poi-controls {
  display: flex;
  gap: 8px;
  align-items: center;
}

.poi-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}

.poi-tab {
  min-height: 32px;
  padding: 4px 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--card);
  color: var(--ink);
  font-family: inherit;
  font-size: var(--text-meta);
  cursor: pointer;
}

.poi-tab.active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}

.poi-tab:disabled {
  color: var(--muted);
  border-style: dashed;
  cursor: not-allowed;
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
  background: var(--color-card);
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
  font-size: var(--text-meta);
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
  font-size: var(--text-meta);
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

.poi-gate {
  margin: 0 0 8px;
  padding: 6px 8px;
  border: 1px dashed var(--status-frozen);
  border-radius: 6px;
  background: var(--status-frozen-soft);
  color: var(--status-frozen);
  font-size: var(--text-meta);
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
  font-size: var(--text-meta);
}

.poi-foot-actions {
  margin-left: auto;
  display: flex;
  gap: 6px;
}
</style>
