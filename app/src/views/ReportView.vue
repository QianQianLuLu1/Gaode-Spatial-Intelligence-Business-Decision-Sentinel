<script setup lang="ts">
import { computed } from 'vue'
import { useTaskStore } from '@/stores/task'
import { evaluateSite } from '@/domain/site/evaluate-site'
import { evaluateBatch } from '@/domain/site/batch'
import { buildReport } from '@/domain/site/report'
import { DATA_MODE_LABEL } from '@/domain/site/constants'

const props = defineProps<{ id: string }>()
const store = useTaskStore()

const task = computed(() => store.tasks.find((item) => item.id === props.id) ?? null)
const evaluations = computed(() => {
  if (!task.value) return {}
  const now = new Date()
  return Object.fromEntries(task.value.candidates.map((candidate) => [candidate.id, evaluateSite(candidate, now)]))
})
const batch = computed(() => {
  if (!task.value) return evaluateBatch([])
  return evaluateBatch(
    task.value.candidates.map((candidate) => ({
      candidate,
      evaluation: evaluations.value[candidate.id],
    })),
  )
})
const report = computed(() =>
  task.value ? buildReport(task.value, evaluations.value, batch.value, task.value.unroutedInputs) : null,
)

const modes = computed(() => {
  if (!report.value) return []
  return Object.entries(report.value.dataModeSummary)
    .filter(([, count]) => count > 0)
    .map(([mode, count]) => `${DATA_MODE_LABEL[mode as keyof typeof DATA_MODE_LABEL]} ${count}`)
})

function print() {
  window.print()
}
</script>

<template>
  <main v-if="report" class="page report-page">
    <div class="report-toolbar no-print">
      <router-link :to="`/workbench/${id}`">← 返回工作台</router-link>
      <el-button type="primary" @click="print">打印 / 导出 PDF</el-button>
    </div>

    <article class="sheet">
      <div v-if="report.demoWatermark" class="watermark">演示数据 · 不得用于付费交付</div>

      <header class="report-head">
        <div>
          <p class="eyebrow">选址尽调报告 · {{ report.reportVersion }}</p>
          <h1>{{ report.taskName }}</h1>
          <p class="muted">
            {{ report.cityLabel }} · {{ report.categoryLabel }} · {{ report.taskTypeLabel }}
          </p>
        </div>
        <div class="meta">
          <span>生成时间</span>
          <strong>{{ new Date(report.generatedAt).toLocaleString('zh-CN') }}</strong>
        </div>
      </header>

      <div class="mode-strip">
        <span v-for="item in modes" :key="item" class="tag tag-neutral">{{ item }}</span>
        <span class="tag" :class="report.demoWatermark ? 'tag-warn' : 'tag-go'">
          {{ report.demoWatermark ? '含冻结样例' : '无冻结样例' }}
        </span>
      </div>

      <section v-for="section in report.sections" :key="section.title" class="report-section">
        <h2>{{ section.title }}</h2>
        <p v-for="(paragraph, index) in section.paragraphs" :key="index">{{ paragraph }}</p>
      </section>

      <footer class="report-foot">
        <p>
          本报告由选址工作台生成；空间事实来自高德地图，气候数据来自 Open-Meteo/气候工具箱，成本由客户提供。
          报告不构成营收保证或投资建议。
        </p>
      </footer>
    </article>
  </main>

  <main v-else class="page">
    <p>报告不存在。 <router-link to="/tasks">返回列表</router-link></p>
  </main>
</template>

<style scoped>
.report-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 14px;
  font-size: 13px;
}

.sheet {
  position: relative;
  max-width: 900px;
  margin: 0 auto;
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 34px 40px;
  box-shadow: 0 10px 40px rgb(28 33 29 / 6%);
}

.watermark {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: rgb(198 134 26 / 16%);
  font-size: 44px;
  font-weight: 700;
  letter-spacing: 0.2em;
  transform: rotate(-18deg);
  pointer-events: none;
}

.report-head {
  display: flex;
  justify-content: space-between;
  gap: 18px;
  padding-bottom: 16px;
  border-bottom: 2px solid var(--ink);
}

.eyebrow {
  font-size: 12px;
  color: var(--muted);
  letter-spacing: 0.08em;
}

h1 {
  font-size: 26px;
  letter-spacing: -0.02em;
  margin: 6px 0 4px;
}

.meta {
  display: grid;
  justify-items: end;
  font-size: 12px;
  color: var(--muted);
  flex-shrink: 0;
}

.meta strong {
  color: var(--ink);
}

.mode-strip {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin: 14px 0 20px;
}

.report-section {
  margin-bottom: 18px;
  break-inside: avoid;
}

.report-section h2 {
  font-size: 15px;
  padding-bottom: 4px;
  border-bottom: 1px solid var(--line);
  margin-bottom: 8px;
}

.report-section p {
  font-size: 13px;
  margin-bottom: 5px;
  text-align: justify;
}

.report-foot {
  margin-top: 26px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  color: var(--muted);
  font-size: 11px;
}
</style>
