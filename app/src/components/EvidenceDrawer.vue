<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import { dataModeLabel, pick } from '@/domain/site/labels'
import { useLocale } from '@/i18n/useLocale'
import type { CandidateSite, EvidencePoi, StepResult } from '@/domain/site/types'

/**
 * 证据抽屉三态（P1-2）：收起 `closed` / 浮层 `float` / 分屏 `split`。
 *
 * 只做展示：不做判定、不重建地图；三态之间切换由父视图挪动位置（分屏进布局、浮层盖在网格上方），
 * 组件本身不持有可见性以外的状态，因此切换不会牵动域层或地图实例。
 */
const props = defineProps<{
  mode: 'float' | 'split'
  candidate: CandidateSite | null
  step: StepResult | null
  /** 面包屑：城市 › 商圈 › 候选 › 证据 › 当前点；由父视图按事实拼。 */
  breadcrumb: string[]
  /** 地图图层拾取回写的聚焦要素（P1-3）：只展示来源，不改判定。 */
  focus?: { evidenceId: string | null; name: string | null } | null
  /** ≥1280px 常驻：隐藏收起/浮层按钮，避免给出点不动的入口。 */
  pinned?: boolean
  /** 当前展开的证据条目 id（GC-4 expandedEvidence）；缺省按全收起处理。 */
  expanded?: string | null
}>()

const emit = defineEmits<{
  close: []
  float: []
  split: []
  'request-poi': []
  'open-report': [evidenceId: string]
  expand: [evidenceId: string | null]
}>()

const { locale, t } = useLocale()

/* 打开即把焦点送进标题：键盘用户不用先摸一遍切换按钮才能读到证据。
   关闭后的回焦由父视图负责（它才知道是哪个按钮打开的）。 */
const titleRef = ref<HTMLElement | null>(null)
onMounted(() => {
  void nextTick(() => titleRef.value?.focus())
})

function geometryText(geometry: unknown): string {
  if (!geometry || typeof geometry !== 'object') return '—'
  return JSON.stringify(geometry)
}

/** 行摘要：只放三个最常用的数值，完整字段进展开区。 */
function poiMeta(poi: EvidencePoi): string {
  const parts: string[] = []
  if (poi.rating !== undefined) parts.push(`★ ${poi.rating}`)
  if (poi.cost !== undefined) parts.push(`¥ ${poi.cost}`)
  if (poi.distanceM !== undefined) parts.push(`${poi.distanceM} m`)
  return parts.join(' · ')
}

/**
 * 单条 POI 的展开字段：有值才出行，**不用「—」占位**。
 * 证据区宁缺不猜 —— 空白比一个假字段更能说明「上游没给」。
 */
function poiRows(poi: EvidencePoi): Array<{ label: string; value: string }> {
  const rows: Array<{ label: string; value: string }> = []
  if (poi.type) rows.push({ label: t('evidence.poiType'), value: poi.type })
  if (poi.address) rows.push({ label: t('evidence.poiAddress'), value: poi.address })
  if (poi.typecode) rows.push({ label: t('evidence.poiTypeCode'), value: poi.typecode })
  if (poi.tag?.length) rows.push({ label: t('evidence.poiTag'), value: poi.tag.join(' · ') })
  if (poi.rating !== undefined) rows.push({ label: t('evidence.poiRating'), value: String(poi.rating) })
  if (poi.cost !== undefined) rows.push({ label: t('evidence.poiCost'), value: String(poi.cost) })
  if (poi.openTime) rows.push({ label: t('evidence.poiOpenTime'), value: poi.openTime })
  if (poi.tel) rows.push({ label: t('evidence.poiTel'), value: poi.tel })
  if (poi.adcode) rows.push({ label: t('evidence.poiAdcode'), value: poi.adcode })
  return rows
}

/* 内层 POI 明细的展开态是本组件的呈现细节：不进视图状态机、不入返回栈。 */
const openPois = ref(new Set<string>())

function poiKey(poi: EvidencePoi, index: number): string {
  return poi.uid || `${poi.name}-${index}`
}

/* 换候选 / 换步骤时收起所有内层明细：留着旧展开态只会让用户以为换了个对象。 */
watch(
  () => [props.candidate?.id, props.step?.id],
  () => {
    openPois.value = new Set()
  },
)

/* details 的 toggle 在「用户点击」和「:open 同步」两种情况下都会触发。
   只有 DOM 状态与受控值不一致时才是用户操作；一致就是自己刚改的，回声必须忽略——
   否则在两条证据之间切换时，后到的那次回声会把刚展开的那条又收掉。 */
function onOuterToggle(evidenceId: string, event: Event): void {
  const el = event.currentTarget as HTMLDetailsElement | null
  if (!el) return
  const current = props.expanded ?? null
  if (el.open && current !== evidenceId) emit('expand', evidenceId)
  else if (!el.open && current === evidenceId) emit('expand', null)
}

function onPoiToggle(key: string, event: Event): void {
  const el = event.currentTarget as HTMLDetailsElement | null
  if (!el) return
  if (el.open === openPois.value.has(key)) return
  const next = new Set(openPois.value)
  if (el.open) next.add(key)
  else next.delete(key)
  openPois.value = next
}
</script>

<template>
  <aside class="evidence-drawer" :class="mode" :aria-labelledby="'evidence-drawer-title'">
    <header class="drawer-head">
      <nav class="breadcrumb" :aria-label="t('evidence.breadcrumb')">
        <span v-for="(crumb, index) in breadcrumb" :key="`${crumb}-${index}`">
          {{ crumb }}<span v-if="index < breadcrumb.length - 1" class="sep">›</span>
        </span>
      </nav>
      <span v-if="focus?.name" class="focus-chip" :title="t('evidence.focusHint')">
        {{ t('evidence.focusChip') }} {{ focus.name }}
      </span>
      <div v-if="!pinned" class="drawer-modes">
        <button type="button" class="mode-btn" :class="{ active: mode === 'float' }" @click="emit('float')">
          {{ t('evidence.modeFloat') }}
        </button>
        <button type="button" class="mode-btn" :class="{ active: mode === 'split' }" @click="emit('split')">
          {{ t('evidence.modeSplit') }}
        </button>
        <button type="button" class="mode-btn" @click="emit('close')">{{ t('evidence.collapse') }}</button>
      </div>
    </header>

    <h4 id="evidence-drawer-title" ref="titleRef" class="drawer-title" tabindex="-1">
      {{
        step
          ? `${pick(candidate?.name, candidate?.nameEn, locale)} · ${pick(step.label, step.labelEn, locale)}`
          : t('evidence.title')
      }}
    </h4>

    <div v-if="!step" class="empty">{{ t('evidence.noStep') }}</div>
    <div v-else-if="step.evidence.length === 0" class="empty">
      <p>{{ t('evidence.empty') }}</p>
      <p class="hint">{{ pick(step.summary, step.summaryEn, locale) }}</p>
      <!-- L3 数据不足 → 直接拉起 L1 的 POI 检索，形成补证闭环。 -->
      <button type="button" class="supplement-btn" @click="emit('request-poi')">
        {{ t('evidence.needPoi') }}
      </button>
    </div>
    <div v-else class="evidence-list">
      <article v-for="ev in step.evidence" :key="ev.id" class="evidence">
        <header>
          <strong>{{ pick(ev.label, ev.labelEn, locale) }}</strong>
          <span
            class="tag"
            :class="ev.dataMode === 'realtime' ? 'tag-go' : ev.dataMode === 'cached' ? 'tag-neutral' : 'tag-warn'"
          >
            {{ dataModeLabel(ev.dataMode, locale) }}
          </span>
        </header>
        <dl>
          <dt>{{ t('evidence.source') }}</dt>
          <dd>{{ pick(ev.source, ev.sourceEn, locale) }}</dd>
          <dt>{{ t('evidence.tool') }}</dt>
          <dd class="mono">{{ ev.tool }}</dd>
          <dt>{{ t('evidence.time') }}</dt>
          <dd class="mono">{{ ev.asOf }}</dd>
          <dt>{{ t('evidence.proxy') }}</dt>
          <dd>{{ ev.proxy ? t('evidence.proxyYes') : t('evidence.proxyNo') }}</dd>
          <dt>{{ t('evidence.hash') }}</dt>
          <dd class="mono">{{ ev.payloadHash }}</dd>
          <dt>{{ t('evidence.geometry') }}</dt>
          <dd class="mono geometry">{{ geometryText(ev.geometry) }}</dd>
        </dl>
        <p v-if="ev.note" class="hint">{{ pick(ev.note, ev.noteEn, locale) }}</p>
        <!-- 单条 POI 下钻：证据从「条数」变成可逐条核对的事实；只读展示，不改判定。 -->
        <details
          v-if="ev.pois?.length"
          class="poi-facts"
          :open="expanded === ev.id"
          @toggle="onOuterToggle(ev.id, $event)"
        >
          <summary>{{ t('evidence.poisTitle', { count: ev.pois.length }) }}</summary>
          <ul class="poi-facts-list">
            <li v-for="(poi, index) in ev.pois" :key="poiKey(poi, index)">
              <details
                class="poi-fact"
                :open="openPois.has(poiKey(poi, index))"
                @toggle="onPoiToggle(poiKey(poi, index), $event)"
              >
                <summary>
                  <span class="poi-fact-name">{{ poi.name || t('evidence.poiUnnamed') }}</span>
                  <span v-if="poiMeta(poi)" class="poi-fact-meta">{{ poiMeta(poi) }}</span>
                </summary>
                <dl class="poi-fact-dl">
                  <template v-for="row in poiRows(poi)" :key="row.label">
                    <dt>{{ row.label }}</dt>
                    <dd>{{ row.value }}</dd>
                  </template>
                </dl>
              </details>
            </li>
          </ul>
        </details>
        <!-- 反向锚定：证据 → 报告里引用它的段落（只跳转，不改判定）。 -->
        <button type="button" class="anchor-btn" @click="emit('open-report', ev.id)">
          {{ t('evidence.openReport') }}
        </button>
      </article>
    </div>
  </aside>
</template>

<style scoped>
.focus-chip {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--color-primary-mute);
  color: var(--color-primary);
  border: 1px solid var(--color-primary-line);
  margin-right: auto;
}
.evidence-drawer {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--card);
  overflow: auto;
}

.evidence-drawer.split {
  max-height: none;
}

.evidence-drawer.float {
  position: absolute;
  z-index: 12;
  top: 8px;
  right: 8px;
  bottom: 8px;
  width: min(520px, 46vw);
  box-shadow: 0 18px 48px rgb(28 33 29 / 18%);
}

.drawer-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.breadcrumb {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  color: var(--muted);
  font-size: var(--text-meta);
}

.sep {
  margin: 0 4px;
}

.drawer-modes {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}

.mode-btn {
  padding: 3px 7px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--color-card);
  color: var(--ink);
  font-size: var(--text-meta);
  font-family: inherit;
  cursor: pointer;
}

.mode-btn.active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}

.drawer-title {
  margin: 0;
  font-size: 13px;
}

.empty {
  padding: 16px 4px;
  color: var(--muted);
}

.supplement-btn {
  margin-top: 10px;
  padding: 6px 12px;
  border: 1px solid var(--accent);
  border-radius: 7px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
}

.evidence-list {
  display: grid;
  gap: 12px;
}

.evidence {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 12px;
}

.evidence header {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  align-items: center;
  margin-bottom: 8px;
}

dl {
  display: grid;
  grid-template-columns: 56px 1fr;
  gap: 4px 10px;
  margin: 0;
  font-size: 12px;
}

dt {
  color: var(--muted);
}

dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.geometry {
  max-height: 90px;
  overflow: auto;
  background: var(--color-background-faint);
  padding: 4px 6px;
  border-radius: 4px;
}

.poi-facts {
  margin-top: 6px;
  border-top: 1px dashed var(--line);
  padding-top: 6px;
  font-size: var(--text-meta);
}

.poi-facts summary {
  cursor: pointer;
  color: var(--accent);
  min-height: 24px;
}

.poi-facts-list {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 4px;
  max-height: 220px;
  overflow: auto;
}

.poi-fact summary {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-height: 24px;
  cursor: pointer;
}

.poi-fact-name {
  font-weight: 600;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.poi-fact-meta {
  margin-left: auto;
  color: var(--muted);
  white-space: nowrap;
}

.poi-fact-dl {
  grid-template-columns: 72px 1fr;
  margin: 2px 0 4px;
}
</style>
