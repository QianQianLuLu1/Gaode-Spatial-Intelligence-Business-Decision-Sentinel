<script setup lang="ts">
import { computed } from 'vue'
import { use } from 'echarts/core'
import { BarChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import VChart from 'vue-echarts'
import type { CandidateSite, SiteEvaluation, StepStatus } from '@/domain/site/types'
import { buildCompareRows } from '@/domain/site/compare'
import { confidenceLabel, pick, statusLabel, verdictShort } from '@/domain/site/labels'
import { useLocale } from '@/i18n/useLocale'

use([BarChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer])

const props = defineProps<{
  candidates: CandidateSite[]
  evaluations: Record<string, SiteEvaluation>
}>()

const { locale, t } = useLocale()

const rows = computed(() => buildCompareRows(props.candidates, props.evaluations))

const DOT: Record<StepStatus, string> = {
  pass: 'var(--color-primary)',
  warn: 'var(--color-accent)',
  fail: 'var(--color-destructive)',
  unknown: 'var(--color-muted-strong)',
  not_applicable: 'var(--color-border)',
  out_of_scope: 'var(--color-border)',
}

function verdictTone(verdict: string): string {
  return verdict === 'go' ? 'tag-go' : verdict === 'drop' ? 'tag-drop' : 'tag-warn'
}

function num(value: number | null): string {
  return value === null ? '—' : String(value)
}

/* 分组柱状图：同量纲客观计数（同类门店数 / 周边商场数），不合成总分。 */
const option = computed(() => ({
  grid: { left: 8, right: 8, top: 30, bottom: 4, containLabel: true },
  tooltip: { trigger: 'axis' },
  legend: { top: 0, itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 11, color: 'var(--color-muted)' } },
  xAxis: {
    type: 'category',
    data: rows.value.map((row) => pick(row.name, row.nameEn, locale.value)),
    axisLabel: { fontSize: 11, color: 'var(--color-ink-soft)' },
    axisLine: { lineStyle: { color: 'var(--color-border-strong)' } },
    axisTick: { show: false },
  },
  yAxis: {
    type: 'value',
    minInterval: 1,
    axisLabel: { fontSize: 10, color: 'var(--color-muted)' },
    splitLine: { lineStyle: { color: 'var(--color-primary-soft)' } },
  },
  series: [
    {
      name: t('compare.competitors'),
      type: 'bar',
      data: rows.value.map((row) => row.competitorCount),
      barMaxWidth: 22,
      itemStyle: { color: 'var(--color-destructive)', borderRadius: [3, 3, 0, 0] },
    },
    {
      name: t('compare.malls'),
      type: 'bar',
      data: rows.value.map((row) => row.mallCount),
      barMaxWidth: 22,
      itemStyle: { color: 'var(--color-primary-deep)', borderRadius: [3, 3, 0, 0] },
    },
  ],
}))
</script>

<template>
  <article v-if="rows.length > 1" class="compare card">
    <header>
      <h4>{{ t('compare.title') }}</h4>
      <span class="hint">{{ t('compare.note') }}</span>
    </header>

    <div class="cards" :data-count="rows.length">
      <div v-for="row in rows" :key="row.id" class="compare-card">
        <div class="card-head">
          <strong>{{ pick(row.name, row.nameEn, locale) }}</strong>
          <span class="tag" :class="verdictTone(row.verdict)">{{ verdictShort(row.verdict, locale) }}</span>
        </div>
        <dl>
          <div>
            <dt>{{ t('compare.confidence') }}</dt>
            <dd>{{ confidenceLabel(row.confidence, locale) }}</dd>
          </div>
          <div>
            <dt>{{ t('compare.coverage') }}</dt>
            <dd>{{ Math.round(row.coverage * 100) }}%</dd>
          </div>
          <div>
            <dt>{{ t('compare.proxyRatio') }}</dt>
            <dd>{{ Math.round(row.proxyRatio * 100) }}%</dd>
          </div>
          <div>
            <dt>{{ t('compare.competitors') }}</dt>
            <dd>{{ num(row.competitorCount) }}</dd>
          </div>
          <div>
            <dt>{{ t('compare.malls') }}</dt>
            <dd>{{ num(row.mallCount) }}</dd>
          </div>
          <div>
            <dt>{{ t('compare.cost') }}</dt>
            <dd class="mono">
              {{ t('compare.costValue', { rent: num(row.rent), area: num(row.area), years: num(row.leaseYears) }) }}
            </dd>
          </div>
        </dl>
        <div class="gates" :aria-label="t('compare.gatesAria')">
          <span
            v-for="step in row.hardSteps"
            :key="step.id"
            class="gate-dot"
            :title="`${pick(step.label, step.labelEn, locale)} · ${statusLabel(step.status, locale)}`"
          >
            <span class="dot" :style="{ background: DOT[step.status] }" />
            {{ pick(step.label, step.labelEn, locale) }}
          </span>
        </div>
      </div>
    </div>

    <VChart class="chart" :option="option" autoresize />
  </article>
</template>

<style scoped>
.compare {
  padding: 12px 14px;
}

header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

h4 {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}

.hint {
  font-size: var(--text-meta);
  color: var(--muted);
}

.cards {
  display: grid;
  gap: 10px;
  margin-top: 10px;
}

.cards[data-count='2'] {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.cards[data-count='3'] {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.compare-card {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--color-card);
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.card-head strong {
  font-size: 13px;
}

dl {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 12px;
  margin: 0;
}

dl div {
  display: grid;
  gap: 1px;
}

dt {
  font-size: var(--text-meta);
  color: var(--muted);
}

dd {
  margin: 0;
  font-size: 13px;
  color: var(--ink);
}

dd.mono {
  font-size: var(--text-meta);
}

.gates {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  padding-top: 6px;
  border-top: 1px dashed var(--line);
}

.gate-dot {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--text-meta);
  color: var(--muted);
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.chart {
  width: 100%;
  height: 200px;
  margin-top: 10px;
}

@media (max-width: 760px) {
  .cards {
    grid-template-columns: 1fr;
  }
}
</style>
