<script setup lang="ts">
import { computed } from 'vue'
import { useLocale } from '@/i18n/useLocale'

const props = defineProps<{
  calls: number
  budget: number
}>()

const { t } = useLocale()

const percent = computed(() => Math.min(100, Math.round((props.calls / Math.max(1, props.budget)) * 100)))
</script>

<template>
  <div class="budget">
    <div class="budget-line">
      <span>{{ t('workbench.budget') }}</span>
      <span class="mono">{{ calls }} / {{ budget }}</span>
    </div>
    <el-progress :percentage="percent" :show-text="false" :status="calls >= budget ? 'warning' : undefined" />
  </div>
</template>

<style scoped>
.budget {
  display: grid;
  gap: 4px;
  min-width: 160px;
}

.budget-line {
  display: flex;
  justify-content: space-between;
  font-size: var(--text-meta);
  color: var(--muted);
}
</style>
