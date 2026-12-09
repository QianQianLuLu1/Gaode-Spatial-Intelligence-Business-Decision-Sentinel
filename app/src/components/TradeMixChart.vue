<script setup lang="ts">
import { computed } from 'vue'
import { use } from 'echarts/core'
import { BarChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import VChart from 'vue-echarts'
import type { CandidateSite } from '@/domain/site/types'
import { buildTradeMix, tradeCategoryLabel } from '@/domain/site/trade-mix'
import { dataModeLabel } from '@/domain/site/labels'
import { useLocale } from '@/i18n/useLocale'

use([BarChart, GridComponent, TooltipComponent, CanvasRenderer])

const props = defineProps<{
  candidate: CandidateSite
}>()

const { locale, t } = useLocale()

const mix = computed(() => buildTradeMix(props.candidate))

/* 横向条形图：业态数量对比 + 占比标注；纯展示统计，不参与判定。 */
const option = computed(() => {
  const entries = [...mix.value.entries].reverse()
  const total = mix.value.total
  return {
    grid: { left: 8, right: 44, top: 8, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis',
      formatter: (params: Array<{ name: string; value: number }>) => {
        const percent = total > 0 ? Math.round((params[0].value / total) * 100) : 0
        return `${params[0].name}：${params[0].value}（${percent}%）`
      },
    },
    xAxis: { type: 'value', minInterval: 1, axisLabel: { fontSize: 10, color: 'var(--color-muted)' }, splitLine: { lineStyle: { color: 'var(--color-primary-soft)' } } },
    yAxis: {
      type: 'category',
      data: entries.map((entry) => tradeCategoryLabel(entry.category, locale.value)),
      axisLabel: { fontSize: 11, color: 'var(--color-ink-soft)' },
      axisLine: { lineStyle: { color: 'var(--color-border-strong)' } },
      axisTick: { show: false },
    },
    series: [
      {
        type: 'bar',
        data: entries.map((entry) => entry.count),
        barMaxWidth: 18,
        itemStyle: { color: 'var(--color-primary-deep)', borderRadius: [0, 3, 3, 0] },
        label: {
          show: true,
          position: 'right',
          fontSize: 10,
          color: 'var(--color-muted)',
          formatter: (params: { value: number }) =>
            total > 0 ? `${params.value} · ${Math.round((params.value / total) * 100)}%` : '',
        },
      },
    ],
  }
})
</script>

<template>
  <article class="trade-mix card">
    <header>
      <h4>{{ t('workbench.tradeMixTitle') }}</h4>
      <span v-if="mix.dataMode" class="mode-chip">
        {{ dataModeLabel(mix.dataMode, locale) }}
      </span>
    </header>
    <p v-if="mix.entries.length === 0" class="empty">
      {{ t('workbench.tradeMixEmpty') }}
    </p>
    <template v-else>
      <VChart class="chart" :option="option" autoresize />
      <p class="hint">
        {{ t('workbench.tradeMixNote', { count: mix.total }) }}
      </p>
    </template>
  </article>
</template>

<style scoped>
.trade-mix {
  padding: 12px 14px;
}

header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

h4 {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}

.mode-chip {
  padding: 1px 8px;
  border: 1px solid var(--line);
  border-radius: 4px;
  font-size: var(--text-meta);
  color: var(--muted);
}

.chart {
  width: 100%;
  height: 180px;
  margin-top: 6px;
}

.empty {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--muted);
}

.hint {
  margin: 4px 0 0;
  font-size: var(--text-meta);
  color: var(--muted);
}
</style>
