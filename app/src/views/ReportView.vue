<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useTaskStore } from '@/stores/task'
import { evaluateTask } from '@/domain/site/task-clock'
import { evaluateBatch } from '@/domain/site/batch'
import { buildReport } from '@/domain/site/report'
import { dataModeLabel } from '@/domain/site/labels'
import type { DataMode } from '@/domain/site/types'
import { useLocale } from '@/i18n/useLocale'
import { ElMessage } from 'element-plus'
import { UNVERIFIED_LICENSE, fetchLicense, type LicenseInfo } from '@/services/license'

const props = defineProps<{ id: string }>()
const store = useTaskStore()
const { locale, t } = useLocale()
const license = ref<LicenseInfo>(UNVERIFIED_LICENSE)

const task = computed(() => store.tasks.find((item) => item.id === props.id) ?? null)
const evaluations = computed(() => {
  if (!task.value) return {}
  return evaluateTask(task.value)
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
const baseReport = computed(() =>
  task.value
    ? buildReport(task.value, evaluations.value, batch.value, task.value.unroutedInputs, new Date(), locale.value)
    : null,
)

/** 许可未验时强制水印：即便报告本身全是实时数据，也不能冒充可交付件。 */
const report = computed(() => {
  if (!baseReport.value) return null
  if (!license.value.watermarkRequired) return baseReport.value
  return { ...baseReport.value, demoWatermark: true }
})

const canCommercialExport = computed(() => license.value.canCommercialExport)

/** 水印来源要分开说：许可未验 ≠ 用了冻结样例，二者混标会让客户误判数据质量。 */
const watermarkReason = computed<'none' | 'frozen' | 'license'>(() => {
  if (!report.value) return 'none'
  if (baseReport.value?.demoWatermark) return 'frozen'
  return license.value.watermarkRequired ? 'license' : 'none'
})
const watermarkLabel = computed(() => {
  if (watermarkReason.value === 'frozen') return t('report.watermarkFrozen')
  if (watermarkReason.value === 'license') return t('report.watermarkLicense')
  return t('report.watermarkNone')
})
const licenseHint = computed(() => {
  if (license.value.status === 'verified') return ''
  if (license.value.status === 'demo') return t('report.licenseDemoHint')
  return t('report.licenseUnverifiedHint')
})

onMounted(async () => {
  license.value = await fetchLicense()
})

const modes = computed(() => {
  if (!report.value) return []
  return Object.entries(report.value.dataModeSummary)
    .filter(([, count]) => count > 0)
    .map(([mode, count]) => `${dataModeLabel(mode as DataMode, locale.value)} ${count}`)
})

function print() {
  window.print()
}

const exporting = ref(false)

/** 服务端 PDF：只提交报告模型，不提交 HTML；许可由服务端二次校验，前端禁用只是体验。 */
async function exportPdf() {
  if (!report.value || exporting.value) return
  exporting.value = true
  try {
    const res = await fetch('/api/report/pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ report: report.value, commercial: true }),
    })
    if (!res.ok) {
      const detail = await res.json().catch(() => null)
      throw new Error(detail && detail.reason ? detail.reason : t('report.pdfHttp', { status: res.status }))
    }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${report.value.taskName}-${report.value.reportVersion}.pdf`
    link.click()
    URL.revokeObjectURL(url)
    ElMessage.success(t('report.pdfDone'))
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : t('report.pdfFailed'))
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <main v-if="report" class="page report-page">
    <div class="report-toolbar no-print">
      <router-link :to="`/workbench/${id}`">← {{ t('report.back') }}</router-link>
      <div class="toolbar-actions">
        <span v-if="licenseHint" class="license-hint">{{ licenseHint }}</span>
        <el-button @click="print">{{ t('report.print') }}</el-button>
        <el-tooltip :disabled="canCommercialExport" :content="t('report.exportLocked')">
          <span>
            <el-button type="primary" :disabled="!canCommercialExport" @click="exportPdf">{{ t('report.export') }}</el-button>
          </span>
        </el-tooltip>
      </div>
    </div>

    <article class="sheet">
      <div v-if="report.demoWatermark" class="watermark">{{ t('report.watermarkText') }}</div>

      <header class="report-head">
        <div>
          <p class="eyebrow">{{ t('report.eyebrow', { version: report.reportVersion }) }}</p>
          <h1>{{ report.taskName }}</h1>
          <p class="muted">
            {{ report.cityLabel }} · {{ report.categoryLabel }} · {{ report.taskTypeLabel }}
          </p>
        </div>
        <div class="meta">
          <span>{{ t('report.generatedAt') }}</span>
          <strong>{{ new Date(report.generatedAt).toLocaleString(locale === 'en' ? 'en-US' : 'zh-CN') }}</strong>
        </div>
      </header>

      <div class="mode-strip">
        <span v-for="item in modes" :key="item" class="tag tag-neutral">{{ item }}</span>
        <span class="tag" :class="watermarkReason === 'none' ? 'tag-go' : 'tag-warn'">
          {{ watermarkLabel }}
        </span>
      </div>

      <section v-for="section in report.sections" :key="section.title" class="report-section">
        <h2>{{ section.title }}</h2>
        <p v-for="(paragraph, index) in section.paragraphs" :key="index">{{ paragraph }}</p>
      </section>

      <footer class="report-foot">
        <p>{{ t('report.footer') }}</p>
      </footer>
    </article>
  </main>

  <main v-else class="page">
    <p>{{ t('report.missing') }} <router-link to="/tasks">{{ t('report.backList') }}</router-link></p>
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

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.license-hint {
  color: #a05a1f;
  font-size: 12px;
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
  /* 旋转水印的包围盒会超出纸面，裁掉避免整页横向滚动 */
  overflow: hidden;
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

/* 窄屏：工具栏换行、报告页缩小内边距，避免打印区撑出横向滚动 */
@media (max-width: 900px) {
  .report-toolbar {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }

  .toolbar-actions {
    flex-wrap: wrap;
  }

  .report-head {
    flex-direction: column;
    gap: 8px;
  }

  .sheet {
    padding: 24px 18px;
  }
}
</style>
