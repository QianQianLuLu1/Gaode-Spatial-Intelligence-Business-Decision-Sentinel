<script setup lang="ts">
import { computed, defineAsyncComponent, onActivated, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useTaskStore } from '@/stores/task'
import {
  categoryLabel,
  cityLabel,
  pick,
  statusLabel,
  taskStatusLabel,
  taskTypeLabel,
  verdictShort,
} from '@/domain/site/labels'
import { CITY_LABEL, SITE_BUDGET } from '@/domain/site/constants'
import { evaluateTask } from '@/domain/site/task-clock'
import { dominantMode, newestAsOf } from '@/domain/site/evidence'
import type { DataMode } from '@/domain/site/types'
import { recordGeEvent } from '@/debug'
import { recordTaskSteps } from '@/telemetry'
import { useChannelState } from '@/composables/dataMode'
import DataModeBanner from '@/components/DataModeBanner.vue'
import DataModeBadge from '@/components/DataModeBadge.vue'
import type { LocaLayerId, LocaPickResult } from '@/map/loca-evidence'
import { PITCH_PRESETS, type PitchPreset } from '@/map/view-evidence'
import { useLocale } from '@/i18n/useLocale'
import {
  dispatch,
  dropEntry,
  enterTask,
  pop,
  pushEntry,
  registerEscapeDismisser,
  useViewState,
} from '@/composables/viewMachine'
import type { StepId } from '@/domain/site/types'
import StepRail from '@/components/StepRail.vue'
import VerdictCard from '@/components/VerdictCard.vue'
import BudgetBar from '@/components/BudgetBar.vue'
import ComparePanel from '@/components/ComparePanel.vue'
import type { PoiFact } from '@/services/poi-facts'

/* 重组件按需加载：首屏只留结构骨架（固定 min-height 兜 CLS），
   地图/LOCA/图表/证据抽屉都是「点开才需要」的代码。 */
const MapPanel = defineAsyncComponent(() => import('@/components/MapPanel.vue'))
const EvidenceDrawer = defineAsyncComponent(() => import('@/components/EvidenceDrawer.vue'))
const PoiSearchPanel = defineAsyncComponent(() => import('@/components/PoiSearchPanel.vue'))
const TradeMixChart = defineAsyncComponent(() => import('@/components/TradeMixChart.vue'))
/* 报告是面板不是路由：懒加载，避免把它连同第二张地图压进工作台首屏块。 */
const ReportView = defineAsyncComponent(() => import('@/views/ReportView.vue'))

const props = defineProps<{ id: string }>()
const store = useTaskStore()
const route = useRoute()
const { locale, t } = useLocale()

store.load()
store.selectTask(props.id)
if (store.currentTaskId !== props.id) store.currentTaskId = props.id

const task = computed(() => store.currentTask)
const taskName = computed(() => (task.value ? pick(task.value.name, task.value.nameEn, locale.value) : ''))

/* ── S1：四态派生（不读 viewMachine.dataMode，见 composables/dataMode.ts 的说明）── */
const channelState = useChannelState('rest')
/** 任务级证据口径：跨全部候选的全部步骤取最弱档，避免把冻结样例说成实时。 */
const allTaskSteps = computed(() => task.value?.candidates.flatMap((item) => item.steps ?? []) ?? [])
const taskMode = computed(() => dominantMode(allTaskSteps.value))
/* 演示数据模式下，任务证据本身就是 frozen-sample；通道不可达时以通道为准。
   两者都不可用（无证据）才回落 null → 界面显示「模式未知」，不谎报实时。 */
const bannerMode = computed<DataMode | null>(() => {
  if (store.dataSourceMode === 'demo') return 'frozen-sample'
  if (taskMode.value) return taskMode.value
  if (channelState.value.mode === 'unreachable') return 'unreachable'
  return null
})
const bannerAsOf = computed(() => task.value?.asOf ?? newestAsOf(allTaskSteps.value))
/* 选中候选 / 面板 / 展开证据都是视图状态机的单一真源（GC-4）；这里只做视图侧的读取与呈现形态。 */
const view = useViewState()
dispatch({ type: 'route/enter', route: 'workbench' })
enterTask(props.id)
const activeId = computed(() => view.value.selectedCandidate ?? '')
/* 精简态（GC-6 + T-P0-04 动作②）：3d 与 god 都让 HUD 降级、右侧面板收为 48px 拉手。 */
const compact = computed(() => view.value.camera !== '2d')
const selectedStepId = ref<StepId | null>(null)
/* 抽屉呈现形态只有 float / split 两态；开合由 machine 的 panel 决定，形态不入栈。 */
const drawerLayoutMode = ref<'float' | 'split'>('split')
const drawerOpen = computed(() => view.value.panel === 'candidates')
const poiPanel = ref<{ focusKeyword: () => void } | null>(null)
/* 采集按钮四态：idle → loading（带真实请求进度）→ success / error（可重试）。 */
const collectState = ref<'idle' | 'loading' | 'success' | 'error'>('idle')
const collectProgress = ref<{ calls: number; budget: number }>({ calls: 0, budget: SITE_BUDGET })
const lastCalls = ref(0)
const collecting = computed(() => collectState.value === 'loading')
const collectLabel = computed(() => {
  if (collectState.value === 'loading') {
    return t('workbench.collectLoading', {
      calls: collectProgress.value.calls,
      budget: collectProgress.value.budget,
    })
  }
  if (collectState.value === 'success') return t('workbench.collectDoneLabel', { calls: lastCalls.value })
  if (collectState.value === 'error') return t('workbench.collectRetry')
  return t('workbench.collect')
})
const costVisible = ref(false)
const costForm = reactive({ rent: '', area: '', leaseYears: '' })
/* POI 检索：地图实例用于把 Marker 落到真实地图；focus 只移动镜头。 */
const mapInstance = ref<unknown>(null)
const focusCenter = ref<{ lngLat: [number, number]; zoom?: number } | null>(null)
/* 评分只喂给柱状层高度；图层拾取只写聚焦证据 id，两者都不回流判定。 */
const scores = computed<Record<string, number>>(() => {
  const ranked = store.batch.ranked ?? []
  return Object.fromEntries(ranked.map((item) => [item.id, item.score]))
})
const focusedEvidenceId = ref<string | null>(null)
const focusedEvidenceName = ref<string | null>(null)

/* ── 三级信息架构：≥1280px 证据栏常驻，<1280px 才用滑出层 ── */
const canMatchMedia = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
const wideLayout = ref(canMatchMedia ? window.matchMedia('(min-width: 1280px)').matches : false)
let wideQuery: MediaQueryList | null = null

function onWideChange(event: MediaQueryListEvent): void {
  wideLayout.value = event.matches
}

if (canMatchMedia) {
  wideQuery = window.matchMedia('(min-width: 1280px)')
}

/* 视口监听统一收口：挂载/激活时挂上，卸载/停用时摘掉，避免两处各写一份。
   Esc 不在这里——全应用只有 viewMachine 一个 window 监听，视图侧不得再装第二个。 */
function attachListeners(): void {
  if (wideQuery && typeof wideQuery.addEventListener === 'function') wideQuery.addEventListener('change', onWideChange)
}

function detachListeners(): void {
  if (wideQuery && typeof wideQuery.removeEventListener === 'function') {
    wideQuery.removeEventListener('change', onWideChange)
  }
}

/* 宽屏没有「收起」这个概念：证据栏常驻，state 机只是窄屏的滑出层逻辑。 */
const drawerVisible = computed(() => wideLayout.value || drawerOpen.value)
const drawerLayout = computed<'float' | 'split'>(() => (wideLayout.value ? 'split' : drawerLayoutMode.value))

/* 任务数据变了（采集、成本回写）不该打断当前选择：只有选中项失效时才回落首候选。 */
watch(
  task,
  (value) => {
    if (!value) return
    const current = view.value.selectedCandidate
    if (current && value.candidates.some((item) => item.id === current)) return
    dispatch({ type: 'candidate/select', id: value.candidates[0]?.id ?? null })
    selectedStepId.value = value.candidates[0]?.steps[0]?.id ?? null
  },
  { immediate: true },
)

const activeCandidate = computed(() => task.value?.candidates.find((item) => item.id === activeId.value) ?? null)
const evaluation = computed(() => (activeId.value ? store.evaluations[activeId.value] : null))
const selectedStep = computed(
  () => activeCandidate.value?.steps.find((step) => step.id === selectedStepId.value) ?? null,
)
const verdicts = computed(() =>
  Object.fromEntries(
    Object.entries(store.evaluations).map(([id, ev]) => [id, ev.verdict]),
  ),
)
const batchTone = computed(() => {
  const kind = store.batch.kind
  if (kind === 'portfolio') return 'go'
  if (kind === 'batch_invalid') return 'drop'
  return 'warn'
})

/* 千舆证据卡三个槽位（辅助证据位）：问题文本与 `app/src/i18n` 的 workbench.qianyuQ1–Q3 同源；状态如实「待采集」。 */
const qianyuSlots = computed(() => [
  { id: 1, question: t('workbench.qianyuQ1') },
  { id: 2, question: t('workbench.qianyuQ2') },
  { id: 3, question: t('workbench.qianyuQ3') },
])
const statusTone = computed(() => {
  if (!task.value) return 'tag-neutral'
  if (task.value.status === 'decided') return 'tag-go'
  if (task.value.status === 'ready') return 'tag-warn'
  return 'tag-neutral'
})

function selectCandidate(id: string) {
  dispatch({ type: 'candidate/select', id })
  selectedStepId.value = task.value?.candidates.find((item) => item.id === id)?.steps[0]?.id ?? null
}

/* 打开抽屉时记住触发者：ESC 关闭后焦点回到它，键盘用户不会掉到页面顶部。 */
let lastTrigger: HTMLElement | null = null
function rememberTrigger(): void {
  if (typeof document === 'undefined') return
  const active = document.activeElement
  lastTrigger = active instanceof HTMLElement ? active : null
}

/* 开抽屉 = 压一条 candidate-detail 栈条目；Esc / 浏览器后退 / 移动端返回都从它出栈。 */
function openDrawer(layout: 'float' | 'split' = 'split'): void {
  if (drawerOpen.value) return
  rememberTrigger()
  pushEntry('candidate-detail', view.value.selectedCandidate, lastTrigger)
  dispatch({ type: 'panel/open', panel: 'candidates' })
  drawerLayoutMode.value = layout
}

/* 手动收起面板 = 主动退栈：把本面板压入的条目连同 history 一起消耗掉，
   否则会留下陈旧条目，让下一次 Esc 空转一格。 */
function closePanel(): void {
  while (view.value.panel !== null && pop()) {
    /* 逐格退到面板关闭：先退证据节点条目，再退开面板那一条。 */
  }
}

function openEvidence() {
  if (!selectedStep.value) return
  openDrawer('split')
}

/* 抽屉里展开某条证据的 POI 事实块：GC-5 的 evidence-node 入栈。
   由 :open 同步引发的回声已由 EvidenceDrawer 过滤，这里再挡一层幂等。 */
function onExpand(id: string | null): void {
  if (view.value.expandedEvidence === id) return
  if (id === null) {
    /* 手动收起 = 主动退掉刚压入的那条 evidence-node。
       不退的话下一次 Esc 会还原成「上一条证据又展开」，比多按一次 Esc 更难解释。 */
    dropEntry('evidence-node', view.value.expandedEvidence)
    dispatch({ type: 'evidence/expand', id: null })
    return
  }
  pushEntry('evidence-node', id)
  dispatch({ type: 'evidence/expand', id })
}

/* 面包屑按事实逐级拼：城市 › 候选 › 步骤 › 证据条数；城市取任务参数，不写死。 */
const evidenceBreadcrumb = computed(() => {
  /* 城市取域层已本地化的标签：英文界面不能出现中文城市名。 */
  const crumbs = [cityLabel(task.value?.city ?? 'changsha', locale.value)]
  if (activeCandidate.value) crumbs.push(pick(activeCandidate.value.name, activeCandidate.value.nameEn, locale.value))
  if (selectedStep.value) crumbs.push(pick(selectedStep.value.label, selectedStep.value.labelEn, locale.value))
  crumbs.push(t('evidence.breadcrumbCount', { count: selectedStep.value?.evidence.length ?? 0 }))
  return crumbs
})

/* 抽屉里的「补证」直接拉起 L1 的 POI 检索面板，形成 L3 → L1 闭环。 */
/* 图层拾取 → 聚焦证据：切候选 + 打开分屏证据抽屉；只记录，不改判定。 */
function onFocusEvidence(hit: LocaPickResult): void {
  if (hit.candidateId && task.value?.candidates.some((item) => item.id === hit.candidateId)) {
    dispatch({ type: 'candidate/select', id: hit.candidateId })
  }
  focusedEvidenceId.value = hit.evidenceId
  focusedEvidenceName.value = hit.name
  openDrawer('split')
  recordGeEvent('evidence-focus', {
    layer: hit.layerId,
    candidate: hit.candidateId ? 1 : 0,
    evidence: hit.evidenceId ? 1 : 0,
  })
}

/* 正向锚定：报告段落带 ?evidence=<id> 进来 → 切候选/步骤、打开证据抽屉并高亮该条证据。 */
function applyEvidenceAnchor(raw: unknown): void {
  if (!task.value) return
  const id = typeof raw === 'string' ? raw : Array.isArray(raw) ? String(raw[0] ?? '') : ''
  if (!id) return
  for (const candidate of task.value.candidates) {
    for (const step of candidate.steps) {
      const evidence = step.evidence.find((item) => item.id === id)
      if (!evidence) continue
      dispatch({ type: 'candidate/select', id: candidate.id })
      selectedStepId.value = step.id
      focusedEvidenceId.value = id
      focusedEvidenceName.value = evidence.label
      openDrawer('split')
      return
    }
  }
}

/* 反向锚定：证据 → 报告面板里引用它的段落。报告是面板，不入栈（GC-5 四类不含报告）。 */
const reportAnchor = ref<string | null>(null)

/* ── S0 基线：单次选址任务步数 ──────────────────────────────────────
 * 口径是「从进入工作台到报告生成的点击/输入次数」，用于验收文档表 4 的 ≤5 步。
 *
 * 用捕获期监听统一计数，而不是在每个动作函数里手写 +1：手写必然漏（表单输入、
 * 候选切换、图层开关、抽屉开合散落在几十处），漏了就会把步数系统性算低，
 * 基线数字反而变成自我安慰。只认用户真实交互，不认程序派发的合成事件。 */
const taskSteps = ref(0)
let stepsReported = false

function onUserInteraction(event: Event): void {
  if (stepsReported) return
  const target = event.target
  if (!(target instanceof HTMLElement)) return
  /* 步数只统计「做决策的动作」：点按钮/链接/单选、提交表单、在输入框落字。
     纯滚动与 hover 不算——它们不推进任务。 */
  if (event.type === 'click') {
    if (!target.closest('button, a, [role="button"], [role="tab"], input, select, textarea, label')) return
    taskSteps.value += 1
    return
  }
  if (event.type === 'change' || event.type === 'submit') taskSteps.value += 1
}

function reportStepsOnce(): void {
  if (stepsReported) return
  stepsReported = true
  const verdict = task.value
    ? Object.values(evaluateTask(task.value))
        .map((item) => item.verdict)
        .sort()
        .join(',')
    : ''
  recordTaskSteps(props.id, taskSteps.value, verdict)
}

function openReport(evidenceId: string | null): void {
  reportAnchor.value = evidenceId
  dispatch({ type: 'panel/open', panel: 'report' })
  /* 报告打开即任务终点：结算步数，同一任务只结算一次。 */
  reportStepsOnce()
}

/** 报告里的证据 chip → 回到工作台同一证据：关掉报告面板，再走正向锚定。 */
function onReportGoEvidence(evidenceId: string): void {
  closePanel()
  applyEvidenceAnchor(evidenceId)
}

watch([() => route.query.evidence, task], () => applyEvidenceAnchor(route.query.evidence), { immediate: true })

/* ── 深链：?candidate=&layer=&pitch= 把工作台直接摆到某个候选/图层/俯仰 ── */
const DEEP_LAYERS: readonly LocaLayerId[] = ['poi', 'heat', 'prism', 'path']
const deepLayers = ref<Partial<Record<LocaLayerId, boolean>> | null>(null)
const deepPitch = ref<PitchPreset | null>(null)

function queryText(raw: unknown): string {
  if (typeof raw === 'string') return raw.trim()
  if (Array.isArray(raw)) return String(raw[0] ?? '').trim()
  return ''
}

/**
 * 深链参数只接受**已存在的取值**：非法值一律忽略（不报错、不弹窗），
 * 因为链接多半是别人转发的，报错只会打断查看；忽略时保持默认视图即可。
 */
function applyDeepLink(): void {
  if (!task.value) return
  const candidateId = queryText(route.query.candidate)
  if (candidateId && task.value.candidates.some((item) => item.id === candidateId)) {
    selectCandidate(candidateId)
  }
  const layer = queryText(route.query.layer) as LocaLayerId
  if (DEEP_LAYERS.includes(layer)) {
    /* 只点亮链接指定的那一层：其余层关掉，才能一眼看到被引用的是哪层证据。 */
    deepLayers.value = Object.fromEntries(DEEP_LAYERS.map((id) => [id, id === layer])) as Partial<
      Record<LocaLayerId, boolean>
    >
  }
  const pitch = Number(queryText(route.query.pitch))
  if (PITCH_PRESETS.includes(pitch as PitchPreset)) deepPitch.value = pitch as PitchPreset
}

watch([() => route.query.candidate, () => route.query.layer, () => route.query.pitch, task], applyDeepLink, {
  immediate: true,
})

/* 旧书签 /report/:id 重定向过来带 ?panel=report 与 #evidence-<id>：直接摆到报告面板。 */
function applyPanelDeepLink(): void {
  if (queryText(route.query.panel) !== 'report') return
  const hash = typeof route.hash === 'string' ? route.hash.replace(/^#/, '') : ''
  reportAnchor.value = hash.startsWith('evidence-') ? hash.slice('evidence-'.length) : null
  if (view.value.panel !== 'report') dispatch({ type: 'panel/open', panel: 'report' })
}

watch([() => route.query.panel, () => route.hash, task], applyPanelDeepLink, { immediate: true })

function requestPoiFromDrawer(): void {
  poiPanel.value?.focusKeyword()
}

/* ── S1 横幅动作 ────────────────────────────────────────────────
 * 设置对话框由 AppShell 持有（ref + open()），工作台是它的子视图。
 * 用 DOM 自定义事件上抛而不是层层传 props：视图层已经通过 router-view 嵌套，
 * 再穿一层 ref 会让 AppShell 变成所有子视图动作的中转站。
 * 事件名带 sentinel 前缀，与业务数据事件区分。 */
function openSettings(): void {
  window.dispatchEvent(new CustomEvent('sentinel:open-settings'))
}

/** 「改用演示数据」：演示模式不发任何高德请求，证据全部标 frozen-sample。 */
function switchToDemo(): void {
  store.dataSourceMode = 'demo'
}

onMounted(attachListeners)
onBeforeUnmount(detachListeners)

/* 步数监听装在捕获期（true）：el-button 等组件会把原生 click 包装后冒泡，
   捕获期才能稳定拿到真实 target。挂在 document 上而非组件根节点，
   是因为抽屉、对话框、Popper 都 teleport 到 body 之外，组件根节点收不到。 */
onMounted(() => {
  document.addEventListener('click', onUserInteraction, true)
  document.addEventListener('change', onUserInteraction, true)
  document.addEventListener('submit', onUserInteraction, true)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onUserInteraction, true)
  document.removeEventListener('change', onUserInteraction, true)
  document.removeEventListener('submit', onUserInteraction, true)
})

/* 成本对话框自己关掉 Esc（:close-on-press-escape="false"），改由机器的 dismisser 消化。 */
let offCostDismisser: (() => void) | null = null
onMounted(() => {
  offCostDismisser = registerEscapeDismisser(
    () => costVisible.value,
    () => {
      costVisible.value = false
    },
  )
})
onBeforeUnmount(() => {
  offCostDismisser?.()
  offCostDismisser = null
})

/* 统一入口用 KeepAlive 缓存工作台：切到演示模式只触发 onDeactivated，不会卸载，
   所以监听器必须在这里自己摘掉；切回时再挂上，并重读一次视口宽度。 */
onActivated(() => {
  /* 从演示模式切回：路由态必须重新声明，否则机器会以为还在 demo。 */
  dispatch({ type: 'route/enter', route: 'workbench' })
  if (wideQuery) wideLayout.value = wideQuery.matches
  attachListeners()
  /* 步数监听同理会跨模式残留：切到演示后点地球也算进工作台步数。
     但已结算的任务不再重挂——步数是「一次任务」的量，重挂会重复计数。 */
  if (!stepsReported) {
    document.addEventListener('click', onUserInteraction, true)
    document.addEventListener('change', onUserInteraction, true)
    document.addEventListener('submit', onUserInteraction, true)
  }
})
onDeactivated(() => {
  detachListeners()
  document.removeEventListener('click', onUserInteraction, true)
  document.removeEventListener('change', onUserInteraction, true)
  document.removeEventListener('submit', onUserInteraction, true)
})

async function runCollect() {
  if (!task.value || !activeCandidate.value) return
  if (store.dataSourceMode === 'demo') {
    ElMessage.warning(t('workbench.demoNoRequest'))
    return
  }
  collectState.value = 'loading'
  collectProgress.value = { calls: 0, budget: SITE_BUDGET }
  try {
    const result = await store.collect(task.value.id, activeCandidate.value.id, (info) => {
      collectProgress.value = info
    })
    lastCalls.value = result.calls
    collectState.value = 'success'
    const gaps = result.steps
      .filter((step) => step.status === 'unknown')
      .map((step) => pick(step.label, step.labelEn, locale.value))
    if (result.notes.length > 0 || result.budgetExceeded || gaps.length > 0) {
      const notes = locale.value === 'en' && result.notesEn ? result.notesEn : result.notes
      const detail = notes.join(t('domain.semicolon')) || t('workbench.pendingEvidence', {
        steps: gaps.join(locale.value === 'en' ? ', ' : '、'),
      })
      ElMessage.warning(t('workbench.collectDoneWith', { calls: result.calls, detail }))
    } else {
      ElMessage.success(t('workbench.collectDone', { calls: result.calls }))
    }
  } catch (err) {
    collectState.value = 'error'
    ElMessage.error(err instanceof Error ? err.message : t('workbench.collectFailed'))
  }
}

function openCost() {
  if (!activeCandidate.value) return
  costForm.rent = activeCandidate.value.rent === null ? '' : String(activeCandidate.value.rent)
  costForm.area = activeCandidate.value.area === null ? '' : String(activeCandidate.value.area)
  costForm.leaseYears =
    activeCandidate.value.leaseYears === null ? '' : String(activeCandidate.value.leaseYears)
  costVisible.value = true
}

function saveCost() {
  if (!task.value || !activeCandidate.value) return
  const num = (value: string) => (value.trim() === '' ? null : Number(value))
  try {
    store.updateCandidateCost(task.value.id, activeCandidate.value.id, {
      rent: num(costForm.rent),
      area: num(costForm.area),
      leaseYears: num(costForm.leaseYears),
    })
    costVisible.value = false
    ElMessage.success(t('workbench.costUpdated'))
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : t('workbench.costFailed'))
  }
}

function markDecided() {
  if (!task.value) return
  try {
    store.markDecided(task.value.id)
    ElMessage.success(t('workbench.decided'))
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : t('workbench.stateFailed'))
  }
}

function archive() {
  if (!task.value) return
  try {
    store.archiveTask(task.value.id)
    ElMessage.success(t('workbench.archived'))
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : t('workbench.stateFailed'))
  }
}

/* POI 回灌：提升为候选走 store 的既有建候选 + 路由口径，前端只做提示与选中。 */
function promotePoi(fact: PoiFact): void {
  if (!task.value) return
  try {
    const id = store.promotePoiToCandidate(task.value.id, {
      name: fact.name,
      address: fact.address,
      lngLat: fact.lngLat,
      uid: fact.uid,
    })
    dispatch({ type: 'candidate/select', id })
    selectedStepId.value = task.value.candidates.find((item) => item.id === id)?.steps[0]?.id ?? null
    ElMessage.success(t('domain.poi.promoted'))
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : t('workbench.stateFailed'))
  }
}

function locatePoi(fact: PoiFact): void {
  focusCenter.value = { lngLat: fact.lngLat, zoom: 16 }
}
</script>

<template>
  <main v-if="task" class="page workbench">
    <div class="crumb no-print">
      <router-link to="/tasks">← {{ t('workbench.backTasks') }}</router-link>
      <span>/</span>
      <span>{{ taskName }}</span>
    </div>

    <!-- S1：四态全程可见。横幅给文案与动作，徽标给一眼可辨的形状编码。
         数据来自 capabilities 五槽 + 任务证据的 dominantMode()，
         不读 viewMachine.dataMode（生产代码从未写入，恒为 unreachable）。 -->
    <DataModeBanner
      :mode="bannerMode"
      :as-of="bannerAsOf"
      :reason="channelState.reason"
      @open-settings="openSettings"
      @show-platform-hint="openSettings"
      @use-demo="switchToDemo"
      @retry="runCollect"
    />

    <div class="page-head">
      <div>
        <h2>
          {{ taskName }}
          <span class="tag" :class="statusTone">{{ taskStatusLabel(task.status, locale) }}</span>
          <DataModeBadge :mode="bannerMode" :as-of="bannerAsOf" :reason="channelState.reason" compact />
        </h2>
        <p>
          {{ categoryLabel(task.category, locale) }} · {{ taskTypeLabel(task.taskType, locale) }} ·
          {{ t('workbench.candidates', { count: task.candidates.length }) }}
          <span v-if="store.dataSourceMode === 'demo'" class="tag tag-warn">{{ t('workbench.demoData') }}</span>
          <span v-if="task.asOf" class="tag tag-warn">{{ t('workbench.frozen', { date: task.asOf.slice(5, 10) }) }}</span>
        </p>
      </div>
      <div class="head-actions">
        <BudgetBar :calls="lastCalls" :budget="SITE_BUDGET" />
        <!-- 抽屉三态入口常驻顶栏：任一态下判定条与顶栏都可见。 -->
        <!-- 必须是一枚稳定按钮：v-if/v-else 会换掉 DOM 节点，
             退栈时拿到的触发元素已脱离文档，焦点回不去。 -->
        <el-button @click="drawerOpen ? closePanel() : openDrawer('split')">
          {{ drawerOpen ? t('workbench.drawerClose') : t('workbench.drawerOpen') }}
        </el-button>
        <el-button
          v-if="task.status === 'ready'"
          type="success"
          @click="markDecided"
        >
          {{ t('workbench.confirm') }}
        </el-button>
        <el-button v-if="task.status === 'decided'" @click="archive">{{ t('workbench.archive') }}</el-button>
        <el-button
          :loading="collecting"
          :disabled="task.status === 'archived'"
          :type="collectState === 'error' ? 'danger' : collectState === 'success' ? 'success' : undefined"
          :class="{ 'collect-success': collectState === 'success' }"
          @click="runCollect"
        >
          {{ collectLabel }}
        </el-button>
        <el-button type="primary" @click="openReport(null)">{{ t('workbench.report') }}</el-button>
      </div>
    </div>

    <section class="batch" :class="`batch-${batchTone}`">
      <div>
        <span class="tag" :class="batchTone === 'go' ? 'tag-go' : batchTone === 'drop' ? 'tag-drop' : 'tag-warn'">
          {{ t('workbench.batch') }}
        </span>
        <strong>{{ pick(store.batch.headline, store.batch.headlineEn, locale) }}</strong>
      </div>
      <p>{{ pick(store.batch.detail, store.batch.detailEn, locale) }}</p>
      <ul v-if="store.batch.ranked">
        <li v-for="item in store.batch.ranked" :key="item.id">{{ pick(item.name, item.nameEn, locale) }} · {{ item.score }}</li>
      </ul>
    </section>

    <!-- 报告面板接管整块工作区：候选页签与工作网格让位（GC-6：隐藏 + inert，不是卸载）。 -->
    <ReportView
      v-show="view.panel === 'report'"
      :inert="view.panel !== 'report' || undefined"
      embedded
      :id="task.id"
      :anchor="reportAnchor"
      @close="closePanel"
      @go-evidence="onReportGoEvidence"
    />

    <div
      v-show="view.panel !== 'report'"
      :inert="view.panel === 'report' || undefined"
      class="candidate-tabs"
    >
      <button
        v-for="candidate in task.candidates"
        :key="candidate.id"
        type="button"
        class="candidate-tab"
        :class="{ active: candidate.id === activeId }"
        @click="selectCandidate(candidate.id)"
        @mouseenter="focusCenter = { lngLat: candidate.lngLat }"
      >
        <span>{{ pick(candidate.name, candidate.nameEn, locale) }}</span>
        <span
          class="tag"
          :class="
            verdicts[candidate.id] === 'go'
              ? 'tag-go'
              : verdicts[candidate.id] === 'drop'
                ? 'tag-drop'
                : 'tag-warn'
          "
        >
          {{ verdictShort(verdicts[candidate.id] ?? 'supplement', locale) }}
        </span>
      </button>
    </div>

    <div
      v-show="view.panel !== 'report'"
      :inert="view.panel === 'report' || undefined"
      class="work-grid"
      :class="{ 'has-drawer': drawerVisible && drawerLayout === 'split', 'is-compact': compact }"
    >
      <aside v-if="activeCandidate && evaluation" class="rail-col card">
        <h4>{{ t('workbench.steps') }}</h4>
        <StepRail :steps="activeCandidate.steps" :selected="selectedStepId" @select="selectedStepId = $event" />
        <div class="cost-box">
          <button type="button" class="cost-head" @click="openCost">
            <span>{{ t('workbench.cost') }}</span>
            <span class="hint">{{ t('workbench.edit') }}</span>
          </button>
          <p class="mono">
            {{ t('workbench.costSummary', {
              rent: activeCandidate.rent ?? '—',
              area: activeCandidate.area ?? '—',
              years: activeCandidate.leaseYears ?? '—',
            }) }}
          </p>
        </div>
      </aside>

      <section v-if="activeCandidate && evaluation" class="main-col">
        <PoiSearchPanel
          ref="poiPanel"
          :task-id="task.id"
          :city="CITY_LABEL[task.city]"
          :data-mode="store.dataSourceMode"
          :map-instance="mapInstance"
          @promote="promotePoi"
          @locate="locatePoi"
        />

        <VerdictCard :candidate="activeCandidate" :evaluation="evaluation" />

        <ComparePanel :candidates="task.candidates" :evaluations="store.evaluations" />

        <article v-if="selectedStep" class="step-card card">
          <header>
            <h4>
              {{ pick(selectedStep.label, selectedStep.labelEn, locale) }} ·
              {{ statusLabel(selectedStep.status, locale) }}
            </h4>
            <el-button size="small" :disabled="selectedStep.evidence.length === 0" @click="openEvidence">
              {{ t('workbench.viewEvidence', { count: selectedStep.evidence.length }) }}
            </el-button>
          </header>
          <p>{{ pick(selectedStep.summary, selectedStep.summaryEn, locale) }}</p>
          <p v-if="selectedStep.blocker" class="blocker">
            {{ t('workbench.blocker', { blocker: pick(selectedStep.blocker, selectedStep.blockerEn, locale) }) }}
          </p>
        </article>

        <TradeMixChart :candidate="activeCandidate" />

        <article class="notes card">
          <h4>{{ t('workbench.collectionNotes') }}</h4>
          <p class="hint">
            {{ t('workbench.collectionBudget', {
              budget: SITE_BUDGET,
              sites: task.candidates.length,
              total: task.candidates.length * SITE_BUDGET,
            }) }}
          </p>
        </article>

        <!-- 千舆证据卡（辅助证据位）：人工分析、非 API 集成；素材未采集前如实显示「待采集」，不用示例占位。 -->
        <article class="qianyu card no-print">
          <h4>{{ t('workbench.qianyuTitle') }}</h4>
          <p class="hint">{{ t('workbench.qianyuDisclaimer') }}</p>
          <ul>
            <li v-for="slot in qianyuSlots" :key="slot.id">
              <span class="tag tag-neutral">{{ t('workbench.qianyuSlot', { n: slot.id }) }}</span>
              <span class="qianyu-question">{{ slot.question }}</span>
              <span class="tag tag-warn">{{ t('workbench.qianyuPending') }}</span>
            </li>
          </ul>
        </article>
      </section>

      <section class="map-col">
        <MapPanel
          compact
          :candidates="task.candidates"
          :selected-id="activeId"
          :verdicts="verdicts"
          :scores="scores"
          :focus="focusCenter"
          :layers="deepLayers"
          :pitch="deepPitch"
          @ready="mapInstance = $event"
          @focus-evidence="onFocusEvidence"
        />
      </section>

      <!-- 证据抽屉只有一个实例（GC-6）：float ↔ split 只换 class，不卸载。
           合并后 overflow:auto 的 scrollTop、<details :open> 与内层 POI 明细在形态切换中全部保住。 -->
      <EvidenceDrawer
        v-show="drawerVisible && !compact"
        :inert="!drawerVisible || compact || undefined"
        :mode="drawerLayout"
        :class="{ 'drawer-split': drawerLayout === 'split' }"
        :pinned="wideLayout"
        :candidate="activeCandidate"
        :step="selectedStep"
        :breadcrumb="evidenceBreadcrumb"
        @open-report="openReport"
        :focus="{ evidenceId: focusedEvidenceId, name: focusedEvidenceName }"
        :expanded="view.expandedEvidence"
        @expand="onExpand"
        @close="closePanel"
        @float="drawerLayoutMode = 'float'"
        @split="drawerLayoutMode = 'split'"
        @request-poi="requestPoiFromDrawer"
      />

      <!-- 精简态：右侧面板收为 48px 拉手，退栈统一走 pop()（GC-5）。 -->
      <button
        v-show="drawerVisible && compact"
        type="button"
        class="hud-handle"
        :aria-label="t('workbench.drawerClose')"
        :title="t('workbench.drawerClose')"
        @click="pop()"
      >
        ‹
      </button>
    </div>

    <el-dialog v-model="costVisible" :title="t('workbench.editCost')" width="420px" :close-on-press-escape="false">
      <div class="cost-form">
        <label>{{ t('workbench.costRent') }}<el-input v-model="costForm.rent" /></label>
        <label>{{ t('workbench.costArea') }}<el-input v-model="costForm.area" /></label>
        <label>{{ t('workbench.costYears') }}<el-input v-model="costForm.leaseYears" /></label>
      </div>
      <template #footer>
        <el-button @click="costVisible = false">{{ t('workbench.cancel') }}</el-button>
        <el-button type="primary" @click="saveCost">{{ t('workbench.save') }}</el-button>
      </template>
    </el-dialog>
  </main>

  <main v-else class="page">
    <p>{{ t('workbench.missingTask') }} <router-link to="/tasks">{{ t('workbench.backList') }}</router-link></p>
  </main>
</template>

<style scoped>
.workbench {
  padding-top: 16px;
}

.crumb {
  display: flex;
  gap: 8px;
  font-size: 12px;
  color: var(--muted);
  margin-bottom: 10px;
}

.head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.batch {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 12px 14px;
  margin-bottom: 14px;
  background: var(--color-card);
}

.batch-go {
  border-left: 4px solid var(--accent);
}

.batch-warn {
  border-left: 4px solid var(--warn);
}

.batch-drop {
  border-left: 4px solid var(--danger);
}

.batch > div {
  display: flex;
  align-items: center;
  gap: 8px;
}

.batch p {
  font-size: 12px;
  color: var(--muted);
  margin-top: 4px;
}

.batch ul {
  margin: 6px 0 0;
  padding-left: 18px;
  font-size: 12px;
}

.candidate-tabs {
  display: flex;
  gap: 6px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}

.candidate-tab {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--color-card);
  cursor: pointer;
}

.candidate-tab.active {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
}

.work-grid {
  position: relative;
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr) 420px;
  gap: 14px;
  align-items: start;
}

/* 分屏态多一列：抽屉进布局，地图列不再被压缩到不可用宽度。
   用 class 而不是 :has(.drawer-split)——抽屉隐藏（visibility）时不该再占一列。 */
.work-grid.has-drawer {
  grid-template-columns: 220px minmax(0, 1fr) 380px minmax(300px, 0.75fr);
}

/* 抽屉与拉手共用第四列：精简态下抽屉隐藏、拉手露出，列宽由 is-compact 决定。 */
.work-grid.has-drawer > .evidence-drawer,
.work-grid.has-drawer > .hud-handle {
  grid-column: 4;
  grid-row: 1;
}

/* 精简态（动作②）：右侧面板收为 48px 拉手。 */
.work-grid.is-compact.has-drawer {
  grid-template-columns: 220px minmax(0, 1fr) 380px 48px;
}

.hud-handle {
  align-self: stretch;
  min-height: 96px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--card);
  color: var(--muted);
  font-size: 18px;
  cursor: pointer;
}

.hud-handle:hover {
  color: var(--ink);
  border-color: var(--color-muted-line);
  background: var(--accent-soft);
}

.drawer-split {
  max-height: calc(100vh - 220px);
}

.rail-col h4,
.step-card h4,
.notes h4,
.qianyu h4 {
  font-size: 13px;
  margin-bottom: 8px;
}

/* 千舆证据卡（辅助证据位）：槽位逐条列出，状态如实；不进打印（人工素材不在报告内） */
.qianyu ul {
  display: grid;
  gap: 8px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.qianyu li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12px;
  line-height: 1.5;
}

.qianyu-question {
  flex: 1;
  color: var(--ink);
}

.main-col {
  display: grid;
  gap: 12px;
}

.step-card header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.step-card p {
  margin-top: 6px;
  font-size: 13px;
}

.blocker {
  color: var(--danger);
}

.cost-box {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed var(--line);
}

.cost-head {
  display: flex;
  justify-content: space-between;
  width: 100%;
  border: 0;
  background: transparent;
  padding: 0;
  cursor: pointer;
  font-size: 12px;
}

.cost-head span:first-child {
  font-weight: 600;
}

.cost-box p {
  margin-top: 4px;
  color: var(--muted);
  font-size: var(--text-meta);
}

.cost-form {
  display: grid;
  gap: 10px;
}

.cost-form label {
  display: grid;
  gap: 4px;
  font-size: 12px;
  color: var(--muted);
}

/* 窄屏按单列排：先任务头与操作，再步骤、证据、地图，避免三列硬挤 */
@media (max-width: 1000px) {
  .page-head {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }

  .head-actions {
    flex-wrap: wrap;
  }

  /* 分屏/精简态的四列模板在窄屏必须让位：`.work-grid.has-drawer` 的优先级高于
     `.work-grid`，不显式覆盖的话，一开抽屉文档就被撑出横向滚动（实测 390px 下溢出 568px），
     sticky 顶栏会被整页横滚推出视口。窄屏一律单列，列宽用 minmax(0,1fr) 防止 min-content 反撑。 */
  .work-grid,
  .work-grid.has-drawer,
  .work-grid.is-compact.has-drawer {
    grid-template-columns: minmax(0, 1fr);
  }

  .rail-col {
    order: 2;
  }

  .main-col {
    order: 1;
  }

  .map-col {
    order: 3;
  }

  /* 抽屉与拉手不再占第四列：各占一整行，排在地图之后；拉手保持 48px，不被拉成整行按钮。 */
  .work-grid.has-drawer > .evidence-drawer,
  .work-grid.has-drawer > .hud-handle {
    grid-column: auto;
    grid-row: auto;
    order: 4;
  }

  .work-grid.has-drawer > .hud-handle {
    justify-self: end;
    width: 48px;
  }
}

/* 移动端（≤640）：地图先给空间上下文，再候选卡，最后步骤/证据折叠。
   顺序与宽屏的「步骤 → 候选 → 地图」相反，是有意的：手机上一屏只能看一件事。 */
@media (max-width: 640px) {
  .work-grid {
    gap: 10px;
  }

  .map-col {
    order: -1;
  }

  .main-col {
    order: 1;
  }

  .drawer-split {
    max-height: none;
  }
}
</style>
