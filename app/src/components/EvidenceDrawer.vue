<script setup lang="ts">
import { computed } from 'vue'
import { DATA_MODE_LABEL } from '@/domain/site/constants'
import type { CandidateSite, StepResult } from '@/domain/site/types'

const props = defineProps<{
  modelValue: boolean
  candidate: CandidateSite | null
  step: StepResult | null
}>()

const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()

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
  <el-drawer v-model="visible" size="520px" :title="step ? `${candidate?.name} · ${step.label}` : '证据'">
    <div v-if="!step" class="empty">未选择步骤</div>
    <div v-else-if="step.evidence.length === 0" class="empty">
      <p>该步骤暂无有效证据。</p>
      <p class="hint">{{ step.summary }}</p>
    </div>
    <div v-else class="evidence-list">
      <article v-for="ev in step.evidence" :key="ev.id" class="evidence">
        <header>
          <strong>{{ ev.label }}</strong>
          <span class="tag" :class="ev.dataMode === 'realtime' ? 'tag-go' : ev.dataMode === 'cached' ? 'tag-neutral' : 'tag-warn'">
            {{ DATA_MODE_LABEL[ev.dataMode] }}
          </span>
        </header>
        <dl>
          <dt>来源</dt><dd>{{ ev.source }}</dd>
          <dt>工具</dt><dd class="mono">{{ ev.tool }}</dd>
          <dt>时间</dt><dd class="mono">{{ ev.asOf }}</dd>
          <dt>代理</dt><dd>{{ ev.proxy ? '是（密度/推断）' : '否（直接观测）' }}</dd>
          <dt>哈希</dt><dd class="mono">{{ ev.payloadHash }}</dd>
          <dt>几何</dt><dd class="mono geometry">{{ geometryText(ev.geometry) }}</dd>
        </dl>
        <p v-if="ev.note" class="hint">{{ ev.note }}</p>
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
