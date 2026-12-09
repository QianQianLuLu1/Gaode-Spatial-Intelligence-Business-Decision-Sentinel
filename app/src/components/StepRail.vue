<script setup lang="ts">
import type { StepId, StepResult } from '@/domain/site/types'
import { pick, statusLabel } from '@/domain/site/labels'
import { useLocale } from '@/i18n/useLocale'

defineProps<{
  steps: StepResult[]
  selected: StepId | null
}>()

const emit = defineEmits<{ select: [id: StepId] }>()
const { locale } = useLocale()

const DOT: Record<string, string> = {
  pass: 'var(--color-primary)',
  warn: 'var(--color-accent)',
  fail: 'var(--color-destructive)',
  unknown: 'var(--color-muted-strong)',
  not_applicable: 'var(--color-border)',
  out_of_scope: 'var(--color-border)',
}
</script>

<template>
  <div class="rail">
    <button
      v-for="step in steps"
      :key="step.id"
      class="rail-step"
      :class="{ active: selected === step.id, [step.status]: true }"
      type="button"
      @click="emit('select', step.id)"
    >
      <span class="dot" :style="{ background: DOT[step.status] }" />
      <span class="label">{{ pick(step.label, step.labelEn, locale) }}</span>
      <span class="status">{{ statusLabel(step.status, locale) }}</span>
      <span v-if="step.evidence.length" class="count">{{ step.evidence.length }}</span>
    </button>
  </div>
</template>

<style scoped>
.rail {
  display: grid;
  gap: 4px;
}

.rail-step {
  display: grid;
  grid-template-columns: 10px 1fr auto auto;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}

.rail-step:hover {
  background: var(--color-background-subtle);
}

.rail-step.active {
  border-color: var(--line);
  background: var(--color-card);
  box-shadow: 0 1px 2px rgb(28 33 29 / 6%);
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.label {
  font-size: 13px;
}

.status {
  font-size: var(--text-meta);
  color: var(--muted);
}

.count {
  min-width: 18px;
  padding: 0 5px;
  border-radius: 9px;
  background: var(--color-primary-soft);
  font-size: var(--text-meta);
  color: var(--muted);
  text-align: center;
}
</style>
