<script setup lang="ts">
import { dataModeLabel, pick } from '@/domain/site/labels'
import { useLocale } from '@/i18n/useLocale'
import type { CandidateSite, StepResult } from '@/domain/site/types'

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
}>()

const emit = defineEmits<{
  close: []
  float: []
  split: []
  'request-poi': []
  'open-report': [evidenceId: string]
}>()

const { locale, t } = useLocale()

function geometryText(geometry: unknown): string {
  if (!geometry || typeof geometry !== 'object') return '—'
  return JSON.stringify(geometry)
}
</script>

<template>
  <aside class="evidence-drawer" :class="mode" :aria-label="t('evidence.title')">
    <header class="drawer-head">
      <nav class="breadcrumb" :aria-label="t('evidence.breadcrumb')">
        <span v-for="(crumb, index) in breadcrumb" :key="`${crumb}-${index}`">
          {{ crumb }}<span v-if="index < breadcrumb.length - 1" class="sep">›</span>
        </span>
      </nav>
      <span v-if="focus?.name" class="focus-chip" :title="t('evidence.focusHint')">
        {{ t('evidence.focusChip') }} {{ focus.name }}
      </span>
      <div class="drawer-modes">
        <button type="button" class="mode-btn" :class="{ active: mode === 'float' }" @click="emit('float')">
          {{ t('evidence.modeFloat') }}
        </button>
        <button type="button" class="mode-btn" :class="{ active: mode === 'split' }" @click="emit('split')">
          {{ t('evidence.modeSplit') }}
        </button>
        <button type="button" class="mode-btn" @click="emit('close')">{{ t('evidence.collapse') }}</button>
      </div>
    </header>

    <h4 class="drawer-title">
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
  background: #f1f6f4;
  color: #1f8f5f;
  border: 1px solid #cfe6da;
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
  font-size: 11px;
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
  background: #fff;
  color: var(--ink);
  font-size: 11px;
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
  background: #f6f7f4;
  padding: 4px 6px;
  border-radius: 4px;
}
</style>
