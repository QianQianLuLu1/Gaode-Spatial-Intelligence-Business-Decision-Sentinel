<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useTaskStore } from '@/stores/task'
import { useViewState } from '@/composables/viewMachine'
import { evaluateTask } from '@/domain/site/task-clock'
import { evaluateBatch } from '@/domain/site/batch'
import { buildReport, findSectionByEvidence } from '@/domain/site/report'
import { dataModeLabel } from '@/domain/site/labels'
import type { DataMode, ReportSection, Verdict } from '@/domain/site/types'
import { useLocale } from '@/i18n/useLocale'
import { formatShortTime } from '@/lib/time'
import { ElMessage } from 'element-plus'
import { UNVERIFIED_LICENSE, fetchLicense, type LicenseInfo } from '@/services/license'
import MapPanel from '@/components/MapPanel.vue'
import { attributionLine } from '@/map/compliance'
import { recordReportBuild } from '@/telemetry'

const props = defineProps<{
  id: string
  /** 反向锚定：证据抽屉带过来的证据 id；报告展开引用它的段落并滚到位。 */
  anchor?: string | null
  /** 作为工作台面板内嵌：根节点用 section，避免与工作台的 main 嵌套。 */
  embedded?: boolean
}>()
const emit = defineEmits<{
  close: []
  'go-evidence': [evidenceId: string]
}>()
const store = useTaskStore()
const { locale, t } = useLocale()
const license = ref<LicenseInfo>(UNVERIFIED_LICENSE)
/* 报告尾部与导出件共用同一条归因串，避免页面/PDF 两处口径漂移；按当前语言输出。 */
const compliance = computed(() => attributionLine(locale.value))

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
const baseReport = computed(() => {
  if (!task.value) return null
  /* S0 基线：报告生成耗时。buildReport 是纯计算，量的是本地规则规划器路径；
     含 LLM 的路径需单独记上游耗时，不混进这个数字。 */
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const built = buildReport(
    task.value,
    evaluations.value,
    batch.value,
    task.value.unroutedInputs,
    new Date(),
    locale.value,
  )
  const ended = typeof performance !== 'undefined' ? performance.now() : Date.now()
  recordReportBuild(ended - started, built.sections.length)
  return built
})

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

/**
 * 导出硬门禁（S1）。
 *
 * 冻结样例**必须**禁用导出，而不是只靠水印：报告一旦被导出成 PDF，水印可能被
 * 裁掉、压缩掉或在二次转述中丢失，而文件本身继续流通。文档第九章把这条列为
 * 「唯一可能造成错误商业决策的体验缺陷」，不接受「为了演示好看先隐藏」的例外。
 *
 * 许可未验同样拦：这类导出件不可冒充交付件。
 */
const exportBlocked = computed(() => watermarkReason.value !== 'none' || !canCommercialExport.value)
const exportBlockedReason = computed(() => {
  if (watermarkReason.value === 'frozen') return t('report.exportBlockedFrozen')
  if (watermarkReason.value === 'license') return t('report.exportLocked')
  return ''
})

/** 导出文件名前缀：即便将来放开导出，文件名本身也带着口径，不会被误当成实时结论。 */
const exportFilename = computed(() => {
  const prefix = watermarkReason.value === 'frozen' ? 'frozen-sample-' : watermarkReason.value === 'license' ? 'unverified-' : ''
  return `${prefix}${report.value?.taskName ?? 'report'}-${report.value?.reportVersion ?? 'v0'}.pdf`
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

/* 反向锚定：从证据抽屉带 anchor 进来 → 展开引用它的段落并滚到位。 */
function applyAnchor(evidenceId: string | null): void {
  if (!evidenceId || !report.value) return
  const index = findSectionByEvidence(report.value, evidenceId)
  if (index < 0) return
  openSection.value = index
  void nextTick(() => {
    document.getElementById(`report-section-${index}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
}

/* 面板内再点一次同一锚点也要生效，所以监听 prop 而非只读首屏。 */
watch(
  () => props.anchor,
  (next) => applyAnchor(next ?? null),
)

onMounted(async () => {
  license.value = await fetchLicense()
  applyAnchor(props.anchor ?? null)
})

/* 空间证据默认不拉起 WebGL：只有用户点开某一段时才挂载一张紧凑地图（同一时间最多一张）。 */
const openSection = ref<number | null>(null)
const verdicts = computed<Record<string, Verdict>>(() => {
  const out: Record<string, Verdict> = {}
  for (const [id, evaluation] of Object.entries(evaluations.value)) out[id] = evaluation.verdict
  return out
})
const scores = computed<Record<string, number>>(() =>
  Object.fromEntries((batch.value.ranked ?? []).map((item) => [item.id, item.score])),
)
/* 空间证据锚定的候选：优先用工作台当前选中项，独立挂载时回落首候选。 */
const view = useViewState()
const anchorCandidateId = computed(() => view.value.selectedCandidate ?? task.value?.candidates[0]?.id ?? null)

function toggleSection(index: number): void {
  openSection.value = openSection.value === index ? null : index
}

/** 正向锚定：段落里的证据 chip → 工作台同一证据（由父视图切候选/步骤并打开证据抽屉）。 */
function goEvidence(evidenceId: string): void {
  emit('go-evidence', evidenceId)
}

const modes = computed(() => {
  if (!report.value) return []
  return Object.entries(report.value.dataModeSummary)
    .filter(([, count]) => count > 0)
    .map(([mode, count]) => `${dataModeLabel(mode as DataMode, locale.value)} ${count}`)
})

/** 单段数据口径：最弱模式 + 最新取数时刻；无证据的段落不摆徽标，避免让人以为整段都是实时。 */
function sectionModeText(section: ReportSection): string {
  if (!section.dataMode) return ''
  const mode = dataModeLabel(section.dataMode, locale.value)
  const time = section.asOf ? formatShortTime(section.asOf) : null
  return time ? `${mode} · ${time}` : mode
}

function print() {
  window.print()
}

/* 仅供测试验证「函数入口门禁」：按钮 disabled 可能因 DOM 变动失效，
   入口这一道必须在。生产代码不调用它。 */
defineExpose({ exportPdf })

const exporting = ref(false)
const sheetRef = ref<HTMLElement | null>(null)

/**
 * 客户端 PDF（html2pdf.js，动态 import 避免主包膨胀）：
 * 无后端架构下不再有服务端 403 门禁，许可边界改由水印承载——
 * 许可未验时报告强制演示水印（watermarkRequired），导出件不可冒充交付件。
 */
async function exportPdf() {
  if (!report.value || exporting.value) return
  /* 冻结样例与许可未验一律不导出：门禁在函数入口再挡一次，
     不依赖按钮的 disabled（按钮可能因 DOM 变动失效，函数入口不会）。 */
  if (exportBlocked.value) return
  const element = sheetRef.value
  if (!element) return
  exporting.value = true
  try {
    const { default: html2pdf } = await import('html2pdf.js')
    await html2pdf()
      .set({
        margin: [12, 12, 12, 12],
        filename: exportFilename.value,
        image: { type: 'jpeg', quality: 0.95 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      })
      .from(element)
      .save()
    ElMessage.success(t('report.pdfDone'))
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : t('report.pdfFailed'))
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <component :is="embedded ? 'section' : 'main'" v-if="report" class="page report-page">
    <div class="report-toolbar no-print">
      <button type="button" class="back-btn" @click="emit('close')">← {{ t('report.back') }}</button>
      <div class="toolbar-actions">
        <span v-if="licenseHint" class="license-hint">{{ licenseHint }}</span>
        <el-button @click="print">{{ t('report.print') }}</el-button>
        <!-- 禁用时必须同时不可聚焦（aria-disabled + tabindex="-1"）：
             只加 disabled 仍可被 Tab 聚焦，键盘用户会拿到一个点了没反应的按钮。
             work/check-controls.mjs 的断言 (2) 就是查这一条。 -->
        <el-tooltip :disabled="!exportBlocked" :content="exportBlockedReason">
          <span>
            <el-button
              type="primary"
              :loading="exporting"
              :disabled="exportBlocked"
              :aria-disabled="exportBlocked ? 'true' : undefined"
              :tabindex="exportBlocked ? -1 : undefined"
              @click="exportPdf"
            >
              {{ t('report.export') }}
            </el-button>
          </span>
        </el-tooltip>
      </div>
    </div>

    <article ref="sheetRef" class="sheet">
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

      <section
        v-for="(section, index) in report.sections"
        :id="`report-section-${index}`"
        :key="section.title"
        class="report-section"
        :class="{ anchored: anchorCandidateId && (section.evidenceIds ?? []).length > 0 }"
      >
        <h2>{{ section.title }}</h2>
        <!-- 导出件也保留口径：数据模式与取数时刻不进 no-print，PDF 里同样能看到这段数据新不新。 -->
        <p v-if="sectionModeText(section)" class="section-mode">{{ sectionModeText(section) }}</p>
        <p v-for="(paragraph, paragraphIndex) in section.paragraphs" :key="paragraphIndex">{{ paragraph }}</p>

        <!-- 双向锚定：chip 显示 POI 名（用户认店名不认编号），点击回工作台同一证据；空间证据按需展开。 -->
        <div v-if="(section.chips ?? []).length || (section.evidenceIds ?? []).length" class="anchor-row no-print">
          <span class="anchor-label">{{ t('report.anchorChips') }}</span>
          <button
            v-for="chip in section.chips ?? []"
            :key="chip.evidenceId"
            type="button"
            class="evidence-chip"
            :title="`${chip.label} · ${chip.evidenceId}`"
            @click="goEvidence(chip.evidenceId)"
          >
            {{ chip.poi ?? chip.label }}
          </button>
          <button type="button" class="space-btn" @click="toggleSection(index)">
            {{ openSection === index ? t('report.spaceHide') : t('report.spaceShow') }}
          </button>
        </div>

        <div v-if="openSection === index" class="space-evidence">
          <p class="muted">{{ t('report.spaceHint') }}</p>
          <MapPanel
            compact
            :candidates="task?.candidates ?? []"
            :selected-id="anchorCandidateId"
            :verdicts="verdicts"
            :scores="scores"
          />
        </div>
      </section>

      <footer class="report-foot">
        <p>{{ t('report.footer') }}</p>
        <!-- 导出件（PDF/打印）必须自带归因与审图号状态，导出后也不能丢来源。 -->
        <p class="report-compliance">{{ compliance }}</p>
      </footer>
    </article>
  </component>

  <component :is="embedded ? 'section' : 'main'" v-else class="page">
    <p>{{ t('report.missing') }} <button type="button" class="back-btn" @click="emit('close')">{{ t('report.backList') }}</button></p>
  </component>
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

.back-btn {
  padding: 2px 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--color-card);
  color: var(--muted);
  font-size: var(--text-meta);
  font-family: inherit;
  cursor: pointer;
}

.license-hint {
  color: var(--color-accent-strong);
  font-size: 12px;
}

.sheet {
  position: relative;
  max-width: 900px;
  margin: 0 auto;
  background: var(--color-card);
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

.section-mode {
  font-size: var(--text-meta);
  color: var(--muted);
  letter-spacing: 0.02em;
}

.anchor-row {
  display: flex;  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed var(--line);
}

.anchor-label {
  font-size: var(--text-meta);
  color: var(--muted);
}

.evidence-chip,
.space-btn {
  padding: 2px 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--color-card);
  color: var(--ink);
  font-size: var(--text-meta);
  font-family: inherit;
  cursor: pointer;
}

.evidence-chip {
  font-family: var(--mono, monospace);
}

.space-btn {
  border-color: var(--color-primary-line);
  color: var(--color-primary);
  background: var(--color-primary-mute);
}

.space-evidence {
  margin-top: 10px;
}

.space-evidence .muted {
  font-size: var(--text-meta);
  margin-bottom: 6px;
}

.report-foot {
  margin-top: 26px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  color: var(--muted);
  font-size: var(--text-meta);
}

.report-compliance {
  margin-top: 4px;
  color: var(--ink);
  font-size: var(--text-meta);
  letter-spacing: 0.02em;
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
