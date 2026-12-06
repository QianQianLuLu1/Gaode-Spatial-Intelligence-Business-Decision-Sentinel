<script setup lang="ts">
import { computed } from 'vue'
import { dataModeLabel, pick } from '@/domain/site/labels'
import { useLocale } from '@/i18n/useLocale'
import type { CandidateSite, StepResult } from '@/domain/site/types'

const props = defineProps<{
  modelValue: boolean
  candidate: CandidateSite | null
  step: StepResult | null
}>()

const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
const { locale, t } = useLocale()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

function geometryText(geometry: unknown): string {
  if (!geometry || typeof geometry !== 'object') return '—'
  return JSON.stringify(geometry)
}
</script>

<template>
  <el-drawer
    v-model="visible"
    size="520px"
    :title="step ? `${pick(candidate?.name, candidate?.nameEn, locale)} · ${pick(step.label, step.labelEn, locale)}` : t('evidence.title')"
  >
    <div v-if="!step" class="empty">{{ t('evidence.noStep') }}</div>
    <div v-else-if="step.evidence.length === 0" class="empty">
      <p>{{ t('evidence.empty') }}</p>
      <p class="hint">{{ pick(step.summary, step.summaryEn, locale) }}</p>
    </div>
    <div v-else class="evidence-list">
      <article v-for="ev in step.evidence" :key="ev.id" class="evidence">
        <header>
          <strong>{{ pick(ev.label, ev.labelEn, locale) }}</strong>
          <span class="tag" :class="ev.dataMode === 'realtime' ? 'tag-go' : ev.dataMode === 'cached' ? 'tag-neutral' : 'tag-warn'">
            {{ dataModeLabel(ev.dataMode, locale) }}
          </span>
        </header>
        <dl>
          <dt>{{ t('evidence.source') }}</dt><dd>{{ pick(ev.source, ev.sourceEn, locale) }}</dd>
          <dt>{{ t('evidence.tool') }}</dt><dd class="mono">{{ ev.tool }}</dd>
          <dt>{{ t('evidence.time') }}</dt><dd class="mono">{{ ev.asOf }}</dd>
          <dt>{{ t('evidence.proxy') }}</dt><dd>{{ ev.proxy ? t('evidence.proxyYes') : t('evidence.proxyNo') }}</dd>
          <dt>{{ t('evidence.hash') }}</dt><dd class="mono">{{ ev.payloadHash }}</dd>
          <dt>{{ t('evidence.geometry') }}</dt><dd class="mono geometry">{{ geometryText(ev.geometry) }}</dd>
        </dl>
        <p v-if="ev.note" class="hint">{{ pick(ev.note, ev.noteEn, locale) }}</p>
      </article>
    </div>
  </el-drawer>
</template>

<style scoped>
.empty {
  padding: 24px 4px;
  color: var(--muted);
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
